import { useValue, type Editor } from '@lifeboard/canvas'
import { agentAsker, getAssetBridge, getBoardBridge, ImageLightbox, openAppLink, useAssetUrl, type ExtensionWindowProps } from '@lifeboard/node-kit'
import { allModules, getTreeDef, RANK_COLOURS, RANKS, setTicked, skillParts, type Exercise } from '@lifeboard/skill-tree'
import { Check, ImagePlus, Map as MapIcon, Pencil, Play, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import { dayOf, daysBetween, sayAgo, sayDay, sayIn, sayOn } from './days'
import { longAway, toAssess } from './assess'
import { exercisesOf, stepOf, stepsFor } from './exercises'
import { Gem } from './Gem'
import { BRONZE, GRADES, GRADE_NAMES, rankOf, saySet, sayXp, towardsNext } from './rules'
import { startAssessment, startSession } from './session'
import { Show } from './Show'
import { theoryPart } from './theory'
import { lockedBefore, setBefore } from './before'
import { AreaBar, Choice, IconButton, SetBefore, SkillMark, SkillRow } from './parts'
import { areaOf, around, awayFrom, branchOf, conditionsOf, freshOf, missingFor, nodeName, practisedSkills, rankedIn, recordOf, skillInfo, skillLabel, skillState, testOf, testWriter, today, treesToPractise, xpOf, type SkillInfo } from './skills'
import { editSkill, newRecordId, notesOf, practiceFields, practiceNotes, putInList, settings, skillNotes, type NoteFile, type PracticeNote, type SkillType, type WrittenBy } from './store'
import './practice.css'

export default function SkillWindow({ params }: ExtensionWindowProps) {
	return <SkillPanel key={params.nodeId} nodeId={params.nodeId ?? ''} />
}

/** Everything about one skill: where it stands, its exercises and test, your notes and recordings, and what is around it. */
export function SkillPanel({ nodeId }: { nodeId: string }) {
	const skill = useValue('lifeboard:practice-skill', () => skillInfo(nodeId), [nodeId])
	const practised = useValue('lifeboard:practice-is-field', () => practisedSkills().has(nodeId), [nodeId])
	if (!skill) return <p className="lb-prac-empty">This skill isn’t in your trees any more. What you logged for it is still in the practice log.</p>
	return (
		<div className="lb-prac lb-prac-skill">
			<Head nodeId={nodeId} />
			<About nodeId={nodeId} />
			{skill.type === 'branch' && <Branch nodeId={nodeId} />}
			{!practised && <NotPractised nodeId={nodeId} branch={skill.type === 'branch'} />}
			{practised && skill.type === 'physical' && <Progress nodeId={nodeId} />}
			{skill.type === 'physical' && <Exercises nodeId={nodeId} practised={practised} />}
			{practised && skill.type === 'theory' && <Theory nodeId={nodeId} />}
			{practised && skill.type === 'performance' && <ByHand nodeId={nodeId} type="performance" />}
			{practised && <Before nodeId={nodeId} />}
			{skill.type !== 'branch' && <Test nodeId={nodeId} type={skill.type} />}
			<Parts nodeId={nodeId} />
			{skill.type === 'physical' && <DrillPart nodeId={nodeId} />}
			{practised && skill.type !== 'branch' && <Options nodeId={nodeId} type={skill.type} />}
			<Notes nodeId={nodeId} />
			<InTree nodeId={nodeId} />
		</div>
	)
}

/** What other extensions know of this skill: where to learn it, its flashcards. */
function Parts({ nodeId }: { nodeId: string }) {
	const parts = useValue('lifeboard:skill-parts', skillParts, [])
	return parts.map(({ id, Component }) => <Component key={id} nodeId={nodeId} />)
}

function Head({ nodeId }: { nodeId: string }) {
	const { label, area, last } = useValue(
		'lifeboard:practice-head',
		() => {
			const day = recordOf(nodeId)?.lastDay
			return { label: skillInfo(nodeId)?.type === 'branch' && branchOf(nodeId).skills.length ? '' : skillLabel(nodeId), area: areaOf(nodeId) && areaOf(nodeId) !== nodeId ? nodeName(areaOf(nodeId)) : '', last: day ? `Last practised ${sayAgo(daysBetween(day, today()))}` : '' }
		},
		[nodeId]
	)
	const board = useBoardShowing(nodeId)
	return (
		<header className="lb-prac-head">
			<SkillMark nodeId={nodeId} size={52} />
			<div>
				<h3>{nodeName(nodeId)}</h3>
				<p>
					{label && <b>{label}</b>}
					{area && <span>{area}</span>}
					{last && <span>{last}</span>}
				</p>
			</div>
			{board && (
				<IconButton label="Show on its board" onClick={board}>
					<MapIcon size={17} aria-hidden="true" />
				</IconButton>
			)}
		</header>
	)
}

const nodeOn = (editor: Editor, nodeId: string) => editor.getCurrentPageShapes().find((s) => s.type === 'node.skill' && (s.props as { nodeId?: string }).nodeId === nodeId)

/** Goes to the skill's node on a board that is open in a tab, if one shows it. */
function useBoardShowing(nodeId: string): (() => void) | null {
	const [boardId, setBoardId] = useState<string | null>(null)
	useEffect(() => {
		const boards = getBoardBridge()
		let gone = false
		void boards?.list().then((all) => {
			const found = all.find((b) => {
				const editor = boards.editorFor(b.id)
				return editor && nodeOn(editor, nodeId)
			})
			if (!gone) setBoardId(found?.id ?? null)
		})
		return () => {
			gone = true
		}
	}, [nodeId])
	if (!boardId) return null
	return () =>
		void getBoardBridge()
			?.open(boardId)
			.then((editor) => {
				const node = editor && nodeOn(editor, nodeId)
				if (!node) return
				editor.select(node.id)
				editor.zoomToSelection({ animation: { duration: 300 } })
			})
}

/** What grows from a node with nothing to tick by hand, or what its tree counts to open it. */
function Branch({ nodeId }: { nodeId: string }) {
	const { skills, unlocked, inReach, conditions, missing, ranked } = useValue('lifeboard:practice-branch', () => ({ ...branchOf(nodeId), conditions: conditionsOf(nodeId), missing: missingFor(nodeId), ranked: rankedIn(nodeId) }), [nodeId])
	return (
		<section className="lb-prac-branch">
			{ranked.length > 0 && <Area area={nodeId} />}
			{missing.length > 0 && (
				<>
					<h4>{missing.length === 1 ? 'One skill comes first' : `${missing.length} skills come first`}</h4>
					<Some ids={missing} />
				</>
			)}
			{conditions.length > 0 && (
				<>
					<h4>What it asks for</h4>
					<ul>
						{conditions.map((c, i) => (
							<li key={i}>
								<span>{c.label}</span>
								<span>
									{c.have} of {c.need}
								</span>
							</li>
						))}
					</ul>
				</>
			)}
			{skills.length > 0 && (
				<>
					<h4>
						{unlocked} of {skills.length} {skills.length === 1 ? 'skill' : 'skills'} unlocked
					</h4>
					<progress max={skills.length} value={unlocked} aria-label="Skills unlocked" />
					{inReach.length > 0 && <h4>In reach now</h4>}
					<Some ids={inReach} />
				</>
			)}
		</section>
	)
}

/** How an area stands, with the assessment that finds out what is left of it. */
function Area({ area }: { area: string }) {
	const { open, away, recovery } = useValue('lifeboard:practice-area-now', () => ({ open: toAssess(area).length, away: longAway(area), recovery: settings().rules.recovery }), [area])
	return (
		<>
			<AreaBar nodeIds={rankedIn(area)} />
			{open > 0 && (
				<div className="lb-prac-now__line">
					<p>{away ? `You left all of it ${sayAgo(away)}. ` : ''}An assessment tests your highest skills first and suggests which ones to move down. Those earn {recovery} times the XP until they are back.</p>
					<button type="button" className={`lb-btn${away ? ' lb-btn--primary' : ''}`} onClick={() => startAssessment(area)}>
						Assess
					</button>
				</div>
			)}
		</>
	)
}

function NotPractised({ nodeId, branch }: { nodeId: string; branch: boolean }) {
	const tree = useValue(
		'lifeboard:practice-could',
		() => {
			if (branch && branchOf(nodeId).skills.some((id) => practisedSkills().has(id))) return undefined
			const own = skillInfo(nodeId)?.treeId
			return treesToPractise().find((t) => t.id === own)
		},
		[nodeId, branch]
	)
	if (branch && !tree) return null
	return (
		<section className="lb-prac-now">
			<h4>You don’t practise this tree yet</h4>
			<p>{tree ? 'Practise it to keep a log, earn XP and see what fades. Its nodes and ticks stay as they are.' : 'It is still a draft. Confirm it on its board first.'}</p>
			{tree && (
				<button type="button" className="lb-btn lb-btn--primary" onClick={() => practiceFields.put({ id: tree.id, at: Date.now() })}>
					Practise {tree.name}
				</button>
			)}
		</section>
	)
}

/* -------------------------------------------------------------------------------------- XP and ranks */

function Progress({ nodeId }: { nodeId: string }) {
	const { xp, state, missing, rules, sets, fading, best } = useValue(
		'lifeboard:practice-progress',
		() => ({
			xp: xpOf(nodeId),
			state: skillState(nodeId),
			missing: missingFor(nodeId),
			rules: settings().rules,
			sets: recordOf(nodeId)?.sets ?? [],
			fading: sayFading(nodeId),
			best: recordOf(nodeId)?.best ?? 0,
		}),
		[nodeId]
	)
	const [all, setAll] = useState(false)
	const rank = rankOf(xp, rules)
	const { fraction, next } = towardsNext(xp, rules)
	const above = RANKS[rank + 1]
	const lost = Math.round(best) - Math.round(xp)
	return (
		<>
			<section className="lb-prac-now" style={{ '--rank': RANK_COLOURS[rank] } as React.CSSProperties}>
				<div className="lb-prac-dock__top">
					<b className="lb-prac-dock__xp">{sayXp(xp)}</b>
					<span>{above ? `${sayXp(Math.ceil(next - xp))} to ${above}` : 'The highest rank'}</span>
				</div>
				<div className="lb-prac-dock__bar">
					<Gem rank={rank} size={30} label />
					<div className="lb-prac-bar" role="progressbar" aria-label="XP in this rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
						<i style={{ width: `${fraction * 100}%` }} />
					</div>
					{above && <Gem rank={rank + 1} size={30} label />}
				</div>
				{lost > 0 && <p>It was at {sayXp(best)} once. Sets earn {rules.recovery} times the XP until it is back there.</p>}
				{fading && <p>{fading}</p>}
				{state === 'locked' && (
					<>
						<h4>{missing.length === 1 ? 'One skill comes first' : `${missing.length} skills come first`}</h4>
						<Some ids={missing} />
						<p>You can practise it already. Reaching {RANKS[BRONZE]} opens it.</p>
					</>
				)}
			</section>
			<details className="lb-prac-rules">
				<summary>How XP works</summary>
				<ul>
					<li>Each set earns XP by how it went. The higher the rank, the better a set has to be to earn any: {rules.xp.map((row, r) => ({ r, least: GRADES[row.findIndex((n) => n > 0)] })).filter(({ r, least }, i, rows) => r > 0 && least && least !== rows[i - 1]?.least).map(({ r, least }) => `${GRADE_NAMES[least!]} from ${RANKS[r]}`).join(', ')}.</li>
					<li>The first set of a day counts most. A skill you left for some days pays more, and so does practising day after day.</li>
					<li>Nothing fades for {rules.freeDays} days. After {rules.fadeDays} days without practice the XP is back at the start of its rank, and it never falls below {RANKS[BRONZE]}.</li>
					<li>
						<a href="#/settings/extensions/lifeboard.practice">Change the numbers in Settings</a>
					</li>
				</ul>
			</details>
			{sets.length > 0 && (
				<section>
					<h4>Last sets</h4>
					<table className="lb-prac-results">
						<tbody>
							{sets.slice(0, all ? 30 : 5).map((set, i) => (
								<tr key={`${set.entryId}-${i}`}>
									<td>{sayDay(set.day, today())}</td>
									<td>{saySet(set, rules)}</td>
									<td>+{Math.round(set.to) - Math.round(set.from)} XP</td>
								</tr>
							))}
						</tbody>
					</table>
					{sets.length > 5 && (
						<button type="button" className="lb-prac-link" onClick={() => setAll(!all)}>
							{all ? 'Show fewer' : 'Show more'}
						</button>
					)}
				</section>
			)}
		</>
	)
}

/** Whether a skill has begun to fade, in a sentence, or ''. */
function sayFading(nodeId: string): string {
	const record = recordOf(nodeId)
	const away = awayFrom(nodeId)
	if (!record?.open || away === null || freshOf(nodeId) > 0.995) return ''
	const { rules } = settings()
	const floor = rankOf(xpOf(nodeId), rules) === BRONZE && Math.round(xpOf(nodeId)) === rules.floors[BRONZE]
	return `Last practised ${sayAgo(away)}, and ${sayXp(record.xp - xpOf(nodeId))} has faded.${floor ? ' It stops here.' : ''}`
}

/* ----------------------------------------------------------------------------------------- exercises */

/** What to do to get better at it, from the syllabus: each with what it shows and what the four answers mean. */
function Exercises({ nodeId, practised }: { nodeId: string; practised: boolean }) {
	const { exercises, modules } = useValue('lifeboard:practice-skill-exercises', () => ({ exercises: exercisesOf(nodeId), modules: allModules().filter((m) => m.skills.includes(nodeId)) }), [nodeId])
	if (!practised && !exercises.length) return null
	return (
		<section>
			<div className="lb-prac-title">
				<h4>{exercises.length ? 'Exercises' : 'Practise it'}</h4>
				{practised && (
					<button type="button" className="lb-btn lb-btn--primary lb-btn--icon" onClick={() => startSession(stepsFor(nodeId), nodeName(nodeId))}>
						<Play size={14} aria-hidden="true" /> Start practice
					</button>
				)}
			</div>
			{exercises.map((e) => (
				<ExerciseCard key={e.id} exercise={e} practised={practised} />
			))}
			{modules.length > 0 && <p className="lb-prac-dim">Part of {modules.map((m) => m.title).join(', ')}</p>}
		</section>
	)
}

function ExerciseCard({ exercise, practised }: { exercise: Exercise; practised: boolean }) {
	return (
		<details className="lb-prac-exercise">
			<summary>
				<b>{exercise.name}</b> <span className="lb-prac-dim">{Math.round(exercise.minutes * 10) / 10} min a set</span>
			</summary>
			{exercise.show && <Show show={exercise.show} />}
			<p>{exercise.do}</p>
			<dl className="lb-prac-variants">
				{GRADES.filter((g) => exercise.results[g]).map((g) => (
					<div key={g}>
						<dt>{GRADE_NAMES[g]}</dt>
						<dd>{exercise.results[g]}</dd>
					</div>
				))}
			</dl>
			{exercise.uses.length > 0 && <p className="lb-prac-dim">Also uses {exercise.uses.map(nodeName).join(', ')}</p>}
			{practised && (
				<button type="button" className="lb-btn" onClick={() => startSession([stepOf(exercise.skill, exercise)], exercise.name)}>
					Only this one
				</button>
			)}
		</details>
	)
}

/** A list of skills, short until you ask for the rest. */
function Some({ ids }: { ids: readonly string[] }) {
	const [all, setAll] = useState(false)
	return (
		<>
			{(all ? ids : ids.slice(0, 5)).map((id) => (
				<SkillRow key={id} nodeId={id} />
			))}
			{ids.length > 5 && (
				<button type="button" className="lb-prac-link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `All ${ids.length}`}
				</button>
			)}
		</>
	)
}

/** How far it was before the log, for a skill learnt somewhere else. */
function Before({ nodeId }: { nodeId: string }) {
	const { day, others } = useValue('lifeboard:practice-learnt', () => ({ day: recordOf(nodeId)?.before?.day, others: lockedBefore([nodeId]) }), [nodeId])
	return (
		<section className="lb-prac-before">
			<div className="lb-prac-kind">
				<span className="lb-prac-label">Learnt before you logged it</span>
				<SetBefore nodeId={nodeId} />
			</div>
			{day && (
				<p className="lb-prac-under">
					<span className="lb-prac-dim">Set as of {sayDay(day, today()).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}. The log can change the day.</span>
					{others.length > 0 && (
						<button type="button" className="lb-prac-link" onClick={() => setBefore(new Map(others.map((id) => [id, 'unlocked'])), { day })}>
							{others.length === 1 ? 'Unlock the skill it builds on' : `Unlock the ${others.length} skills it builds on`}
						</button>
					)}
				</p>
			)}
		</section>
	)
}

/* --------------------------------------------------------------- theory and performance, ticked by hand */

/** Something to know: read it, then answer questions on it, if there is anything to ask them. */
function Theory({ nodeId }: { nodeId: string }) {
	const { part, ticked, missing } = useValue(
		'lifeboard:practice-theory-now',
		() => ({ part: theoryPart(), ticked: !!getTreeDef(skillInfo(nodeId)?.treeId ?? '')?.ticked[nodeId], missing: skillState(nodeId) === 'locked' ? missingFor(nodeId) : [] }),
		[nodeId]
	)
	if (!part || ticked) return <ByHand nodeId={nodeId} type="theory" />
	return (
		<>
			{missing.length > 0 && (
				<section className="lb-prac-now">
					<h4>{missing.length === 1 ? 'One skill comes first' : `${missing.length} skills come first`}</h4>
					<Some ids={missing} />
				</section>
			)}
			<part.Steps nodeId={nodeId} />
		</>
	)
}

function ByHand({ nodeId, type }: { nodeId: string; type: SkillInfo['type'] }) {
	const { state, ticked, before, missing, treeId } = useValue(
		'lifeboard:practice-by-hand',
		() => {
			const id = skillInfo(nodeId)?.treeId ?? ''
			return { state: skillState(nodeId), treeId: id, ticked: getTreeDef(id)?.ticked[nodeId] ?? '', before: recordOf(nodeId)?.before, missing: missingFor(nodeId) }
		},
		[nodeId]
	)
	// Said below to be done before the log, there is nothing left to tick.
	if (before && !ticked) return null
	return (
		<section className="lb-prac-now">
			<div className="lb-prac-now__line">
				<div>
					<h4>{ticked ? `Done ${sayOn(ticked, today())}` : type === 'theory' ? 'Something to know' : 'Something to show people'}</h4>
					<p>{ticked ? 'You marked this one yourself.' : 'It earns no XP. Mark it done when you have done what its test asks.'}</p>
				</div>
				<button type="button" className={`lb-btn${ticked ? '' : ' lb-btn--primary'}`} onClick={() => setTicked(treeId, nodeId, ticked ? '' : dayOf())}>
					{ticked ? 'Mark as not done' : 'Mark as done'}
				</button>
			</div>
			{state === 'locked' && <Some ids={missing} />}
		</section>
	)
}

/* -------------------------------------------------------------------------------------- test and drill */

/** Marks words Claude made up: everything it wrote that no source backs. */
export const Source = ({ by, from }: { by: WrittenBy; from?: string }) =>
	from ? <span className="lb-prac-dim">From {from}</span> : by === 'claude' ? <span className="lb-prac-made">Not from a source</span> : null

/** What it is, in a few words: yours, or the agent's once you accept them. */
function About({ nodeId }: { nodeId: string }) {
	const { about, aboutBy, aboutFrom } = useValue('lifeboard:practice-about', () => skillNotes(nodeId), [nodeId])
	const ask = useValue('lifeboard:practice-asker', agentAsker, [])
	return (
		<Words label="What it is" text={about} by={aboutBy} from={aboutFrom} write="Describe it" onSave={(text) => editSkill(nodeId, { about: text, aboutBy: 'you', aboutFrom: '' })}>
			{!about && ask && (
				<button type="button" className="lb-prac-link" onClick={() => ask(`Describe "${nodeName(nodeId)}" (${nodeId}) in one to three sentences: what it is and what it is for. Read the pages that teach it first, if there are any.`)}>
					Ask the agent to
				</button>
			)}
		</Words>
	)
}

function Test({ nodeId, type }: { nodeId: string; type: SkillInfo['type'] }) {
	const { test, own, by, from } = useValue('lifeboard:practice-test', () => ({ test: testOf(nodeId), own: !!skillNotes(nodeId).test, ...testWriter(nodeId) }), [nodeId])
	return (
		<Words label="Test" heading={type === 'physical' ? 'What it asks for' : 'The test'} text={test} by={by} from={from} onSave={(text) => editSkill(nodeId, { test: text, testBy: 'you', testFrom: '' })}>
			{own && (
				<button type="button" className="lb-prac-link" onClick={() => editSkill(nodeId, { test: '', testBy: 'you', testFrom: '' })}>
					Use the tree’s
				</button>
			)}
		</Words>
	)
}

/** Words about a skill, with who wrote them, edited in place. `write` is what the button says while there are none. */
function Words({ label, heading, text, by, from, write, onSave, children }: { label: string; heading?: string; text: string; by: WrittenBy; from: string; write?: string; onSave: (text: string) => void; children?: ReactNode }) {
	const [draft, setDraft] = useState<string | null>(null)
	return (
		<section>
			{heading && <h4>{heading}</h4>}
			{draft === null ? (
				<>
					{(text || !write) && <p className="lb-prac-says">{text || 'Nothing written yet.'}</p>}
					<p className="lb-prac-under">
						{text && <Source by={by} from={from} />}
						<button type="button" className="lb-prac-link" onClick={() => setDraft(text)}>
							{text || !write ? 'Edit' : write}
						</button>
						{children}
					</p>
				</>
			) : (
				<>
					<textarea rows={3} aria-label={label} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
					<div className="lb-prac-actions">
						<button
							type="button"
							className="lb-btn lb-btn--primary"
							onClick={() => {
								if (draft.trim() !== text) onSave(draft.trim())
								setDraft(null)
							}}
						>
							Save
						</button>
						<button type="button" className="lb-btn lb-btn--ghost" onClick={() => setDraft(null)}>
							Cancel
						</button>
					</div>
				</>
			)}
		</section>
	)
}

/** Your own drill, or the agent's: for a skill the syllabus has no exercise for, or beside those it has. */
function DrillPart({ nodeId }: { nodeId: string }) {
	const { drill, shorter, harder, ripe } = useValue(
		'lifeboard:practice-drill',
		() => {
			const notes = skillNotes(nodeId)
			return { drill: notes.drill, shorter: notes.shorter, harder: notes.harder, ripe: rankOf(xpOf(nodeId), settings().rules) > BRONZE }
		},
		[nodeId]
	)
	const [form, setForm] = useState<{ steps: string; from: string; shorter: string; harder: string } | null>(null)
	const [full, setFull] = useState(false)
	if (form) {
		const field = (key: 'from' | 'shorter' | 'harder', label: string, placeholder: string) => (
			<label>
				{label}
				<input value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
			</label>
		)
		return (
			<section className="lb-prac-form">
				<label>
					Drill, one step on each line
					<textarea rows={5} autoFocus value={form.steps} onChange={(e) => setForm({ ...form, steps: e.target.value })} />
				</label>
				{field('from', 'Where it comes from', 'Card College 1, p. 28')}
				{field('harder', 'Harder', 'What to do when it gets easy')}
				{field('shorter', `From ${RANKS[BRONZE + 1]} on`, 'A shorter drill to keep it')}
				<div className="lb-prac-actions">
					<button
						type="button"
						className="lb-btn lb-btn--primary"
						onClick={() => {
							const steps = form.steps.split('\n').map((s) => s.trim()).filter(Boolean)
							editSkill(nodeId, { drill: steps.length ? { steps, from: form.from.trim(), by: 'you' } : null, shorter: form.shorter.trim(), harder: form.harder.trim() })
							setForm(null)
						}}
					>
						Save
					</button>
					<button type="button" className="lb-btn lb-btn--ghost" onClick={() => setForm(null)}>
						Cancel
					</button>
				</div>
			</section>
		)
	}
	if (!drill && !shorter && !harder) {
		return (
			<p className="lb-prac-under">
				<button type="button" className="lb-prac-link" onClick={() => setForm({ steps: '', from: '', shorter: '', harder: '' })}>
					Write your own drill
				</button>
			</p>
		)
	}
	const short = ripe && !!shorter && !full
	return (
		<section>
			<h4>Drill</h4>
			{short ? (
				<p className="lb-prac-says">{shorter}</p>
			) : (
				<ol className="lb-prac-drill">
					{drill?.steps.map((step, i) => (
						<li key={i}>{step}</li>
					))}
				</ol>
			)}
			<p className="lb-prac-under">
				{!short && drill && <Source by={drill.by} from={drill.from} />}
				<button type="button" className="lb-prac-link" onClick={() => setForm({ steps: drill?.steps.join('\n') ?? '', from: drill?.from ?? '', shorter, harder })}>
					Edit
				</button>
				{ripe && shorter && (
					<button type="button" className="lb-prac-link" onClick={() => setFull(!full)}>
						{full ? 'Shorter drill' : 'Full drill'}
					</button>
				)}
			</p>
			{(harder || (shorter && !ripe)) && (
				<dl className="lb-prac-variants">
					{harder && (
						<>
							<dt>Harder</dt>
							<dd>{harder}</dd>
						</>
					)}
					{shorter && !ripe && (
						<>
							<dt>From {RANKS[BRONZE + 1]} on</dt>
							<dd>{shorter}</dd>
						</>
					)}
				</dl>
			)}
		</section>
	)
}

const TYPES: readonly (readonly [SkillType, string])[] = [
	['physical', 'Done'],
	['theory', 'Known'],
	['performance', 'Performed'],
]

function Options({ nodeId, type }: { nodeId: string; type: SkillType }) {
	const notes = useValue('lifeboard:practice-options', () => skillNotes(nodeId), [nodeId])
	const toggle = (which: 'working' | 'queue', name: string) => (
		<button type="button" className="lb-btn lb-btn--icon" aria-pressed={notes.list === which} onClick={() => putInList(nodeId, notes.list === which ? '' : which)}>
			{notes.list === which && <Check size={14} aria-hidden="true" />} {name}
		</button>
	)
	return (
		<section className="lb-prac-options">
			<div className="lb-prac-actions">
				{toggle('working', 'Working on')}
				{toggle('queue', 'In the queue')}
			</div>
			<label className="lb-prac-switch">
				<input type="checkbox" className="lb-switch" role="switch" checked={notes.more} onChange={(e) => editSkill(nodeId, { more: e.target.checked })} />
				Show me this more often
			</label>
			<div className="lb-prac-kind">
				<span className="lb-prac-label">This skill is</span>
				<Choice label="This skill is" value={type} options={TYPES} onChange={(next) => editSkill(nodeId, { type: next })} />
			</div>
		</section>
	)
}

/* --------------------------------------------------------------------------- notes, photos and videos */

function Notes({ nodeId }: { nodeId: string }) {
	const notes = useValue('lifeboard:practice-notes', () => notesOf(nodeId), [nodeId])
	const [text, setText] = useState('')
	const [problem, setProblem] = useState('')
	const [busy, setBusy] = useState(false)
	const input = useRef<HTMLInputElement>(null)

	const add = (files: NoteFile[] = []) => {
		if (!text.trim() && !files.length) return
		practiceNotes.put({ id: newRecordId(), nodeId, day: dayOf(), at: Date.now(), text: text.trim(), files })
		setText('')
	}
	const addFiles = async (files: readonly File[]) => {
		// An SVG can run script, and these open in the app's own origin.
		const fine = files.filter((f) => /^(image|video)\//.test(f.type) && f.type !== 'image/svg+xml')
		const small = fine.filter((f) => f.size <= MAX_FILE)
		setProblem(fine.length < files.length ? 'Only photos and videos can be added.' : small.length < fine.length ? 'A file can be 200 MB at most.' : '')
		if (!small.length) return
		setBusy(true)
		try {
			add(await Promise.all(small.map(async (f) => ({ src: await getAssetBridge().store(f), type: f.type, name: f.name }))))
		} catch (error) {
			setProblem(`The file couldn’t be kept: ${error instanceof Error ? error.message : String(error)}`)
		} finally {
			setBusy(false)
		}
	}

	return (
		<section>
			<h4>Notes, photos and videos</h4>
			<div className="lb-prac-jot">
				<textarea rows={2} aria-label="New note" placeholder="What did you notice?" value={text} onChange={(e) => setText(e.target.value)} />
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn" onClick={() => add()} disabled={!text.trim()}>
						Add note
					</button>
					<button type="button" className="lb-btn lb-btn--icon" onClick={() => input.current?.click()} disabled={busy}>
						<ImagePlus size={14} aria-hidden="true" /> {busy ? 'Adding…' : 'Add photo or video'}
					</button>
					<input
						ref={input}
						type="file"
						accept="image/*,video/*"
						multiple
						hidden
						onChange={(e) => {
							const files = [...(e.target.files ?? [])]
							e.target.value = ''
							void addFiles(files)
						}}
					/>
				</div>
				{problem && (
					<p className="lb-prac-problem" role="alert">
						{problem}
					</p>
				)}
			</div>
			<ol className="lb-prac-journal">
				{notes.map((note) => (
					<Note key={note.id} note={note} />
				))}
			</ol>
		</section>
	)
}

/** The server's own limit for a file. */
const MAX_FILE = 200 * 1024 * 1024

/** A note as written, with what an answer of Claude's brings: its lists, and links to the pages it cites. */
function NoteText({ text }: { text: string }) {
	return (
		<div className="lb-prac-note">
			<Markdown
				disallowedElements={['img']}
				components={{
					a: ({ href = '', children }) => (
						<a
							href={href}
							{...(href.startsWith('#/') ? {} : { target: '_blank', rel: 'noreferrer' })}
							onClick={(e) => {
								if (!e.metaKey && !e.ctrlKey && openAppLink(href)) e.preventDefault()
							}}
						>
							{children}
						</a>
					),
				}}
			>
				{text}
			</Markdown>
		</div>
	)
}

function Note({ note }: { note: PracticeNote }) {
	const [text, setText] = useState<string | null>(null)
	return (
		<li>
			<div className="lb-prac-title">
				<time dateTime={note.day}>{sayDay(note.day)}</time>
				<IconButton label="Edit note" onClick={() => setText(text === null ? note.text : null)}>
					<Pencil size={14} aria-hidden="true" />
				</IconButton>
				<IconButton label="Delete note" onClick={() => practiceNotes.remove(note.id)}>
					<Trash2 size={14} aria-hidden="true" />
				</IconButton>
			</div>
			{text === null ? (
				note.text && <NoteText text={note.text} />
			) : (
				<>
					<textarea rows={3} autoFocus aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
					<div className="lb-prac-actions">
						<button
							type="button"
							className="lb-btn lb-btn--primary"
							onClick={() => {
								if (text.trim() || note.files.length) practiceNotes.put({ ...note, text: text.trim() })
								else practiceNotes.remove(note.id)
								setText(null)
							}}
						>
							Save
						</button>
					</div>
				</>
			)}
			{note.files.length > 0 && (
				<div className="lb-prac-files">
					{note.files.map((file) => (
						<Recording key={file.src} file={file} />
					))}
				</div>
			)}
		</li>
	)
}

function Recording({ file }: { file: NoteFile }) {
	const url = useAssetUrl(file.src)
	const [open, setOpen] = useState(false)
	if (!url) return <span className="lb-prac-dim">{file.name}</span>
	if (file.type.startsWith('video/')) return <video src={url} controls preload="metadata" playsInline aria-label={file.name} />
	return (
		<>
			<button type="button" onClick={() => setOpen(true)} aria-label={`Open ${file.name}`}>
				<img src={url} alt={file.name} />
			</button>
			{open && <ImageLightbox image={{ src: url, alt: file.name }} onClose={() => setOpen(false)} />}
		</>
	)
}

/* --------------------------------------------------------------------------------- around it in the tree */

function InTree({ nodeId }: { nodeId: string }) {
	const { from, to } = useValue('lifeboard:practice-around', () => around(nodeId), [nodeId])
	return (
		<section>
			{from.length > 0 && <h4>Builds on</h4>}
			<Some ids={from} />
			{to.length > 0 && <h4>Opens</h4>}
			<Some ids={to} />
		</section>
	)
}
