import { useValue, type Editor } from '@lifeboard/canvas'
import { agentAsker, getAssetBridge, getBoardBridge, ImageLightbox, openAppLink, useAssetUrl, type ExtensionWindowProps } from '@lifeboard/node-kit'
import { getTreeDef, setTicked, skillParts } from '@lifeboard/skill-tree'
import { Check, ImagePlus, Map as MapIcon, Pencil, Play, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import { dayOf, daysBetween, sayAgo, sayDay, sayIn, sayOn } from './days'
import { coldStep, planSkillSession, planTierTest, TIER_PICKS } from './plan'
import { sayResult, sayTier } from './rules'
import { startSession } from './session'
import { theoryPart } from './theory'
import { lockedBefore, setBefore } from './before'
import { Choice, IconButton, SetBefore, SkillMark, SkillRow } from './parts'
import { areaOf, around, branchOf, conditionsOf, drillOf, missingFor, nodeName, PLAIN_DRILL, practisedSkills, recordOf, skillInfo, skillLabel, skillState, testOf, testWriter, tierSkills, today, treesToPractise, waitOf, type SkillInfo } from './skills'
import { editSkill, newRecordId, notesOf, practiceFields, practiceNotes, putInList, settings, skillNotes, type NoteFile, type PracticeNote, type SkillType, type WrittenBy } from './store'
import './practice.css'

export default function SkillWindow({ params }: ExtensionWindowProps) {
	return <SkillPanel key={params.nodeId} nodeId={params.nodeId ?? ''} />
}

/** Everything about one skill: where it stands, its test and drill, your notes and recordings, and what is around it. */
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
			{practised && skill.type === 'physical' && <Passes nodeId={nodeId} />}
			{practised && skill.type === 'tier' && <TierTest nodeId={nodeId} />}
			{practised && skill.type === 'theory' && <Theory nodeId={nodeId} />}
			{practised && (skill.type === 'performance' || skill.type === 'tier') && <ByHand nodeId={nodeId} type={skill.type} />}
			{practised && <Before nodeId={nodeId} />}
			{skill.type !== 'branch' && <Test nodeId={nodeId} type={skill.type} />}
			<Parts nodeId={nodeId} />
			{skill.type === 'physical' && <DrillPart nodeId={nodeId} practised={practised} />}
			{practised && skill.type !== 'tier' && skill.type !== 'branch' && <Options nodeId={nodeId} type={skill.type} />}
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
	const { skills, unlocked, inReach, conditions, missing } = useValue('lifeboard:practice-branch', () => ({ ...branchOf(nodeId), conditions: conditionsOf(nodeId), missing: missingFor(nodeId) }), [nodeId])
	return (
		<section className="lb-prac-branch">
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
			<p>{tree ? 'Practise it to keep a log, count passes and see what fades. Its nodes and ticks stay as they are.' : 'It is still a draft. Confirm it on its board first.'}</p>
			{tree && (
				<button type="button" className="lb-btn lb-btn--primary" onClick={() => practiceFields.put({ id: tree.id, at: Date.now() })}>
					Practise {tree.name}
				</button>
			)}
		</section>
	)
}

/* ------------------------------------------------------------------------------- passes, for physical */

function Passes({ nodeId }: { nodeId: string }) {
	const { state, passes, wait, missing, rules, results, refreshes } = useValue(
		'lifeboard:practice-passes',
		() => ({
			state: skillState(nodeId),
			passes: recordOf(nodeId)?.passes ?? 0,
			wait: waitOf(nodeId),
			missing: missingFor(nodeId),
			rules: settings().rules,
			results: recordOf(nodeId)?.results ?? [],
			refreshes: skillState(nodeId) === 'mastered' ? around(nodeId).from.filter((id) => recordOf(id)?.open).map(nodeName) : [],
		}),
		[nodeId]
	)
	const stops = [
		{ at: rules.unlock, from: 0, name: 'Unlocked', one: 'unlocks it', many: 'unlock it' },
		{ at: rules.solid, from: rules.unlock, name: 'Solid', one: 'makes it solid', many: 'make it solid' },
		{ at: rules.master, from: rules.solid, name: 'Mastered', one: 'masters it', many: 'master it' },
	]
	const next = stops.find((s) => passes < s.at)
	const need = next ? next.at - passes : 0
	const best = results.length ? Math.max(...results.map((r) => r.clean)) : null

	return (
		<>
			{state === 'locked' ? (
				<section className="lb-prac-now">
					<h4>{missing.length === 1 ? 'One skill comes first' : `${missing.length} skills come first`}</h4>
					<Some ids={missing} />
					<div className="lb-prac-out">
						<p>
							Already know it? One cold test with {rules.clean} of {rules.tries} clean opens it and counts as its first pass.
						</p>
						<button type="button" className="lb-btn" onClick={() => startSession([coldStep(nodeId, true)])}>
							Test out
						</button>
					</div>
				</section>
			) : (
				<section className="lb-prac-now">
					<div className="lb-prac-now__line">
						<div>
							<h4>{wait ? `The next pass can count ${sayIn(wait)}` : 'A pass can count today'}</h4>
							<p>{next ? (need === 1 ? `One more pass ${next.one}.` : `${need} more passes ${next.many}.`) : `All ${rules.master} passes are done.`}{refreshes.length > 0 && ` Practising it also partly refreshes ${refreshes.join(' and ')}.`}</p>
						</div>
						<button type="button" className={`lb-btn${wait ? '' : ' lb-btn--primary'}`} onClick={() => startSession([coldStep(nodeId)])}>
							Start cold test
						</button>
					</div>
				</section>
			)}
			<div className="lb-prac-track" role="img" aria-label={`${passes} passes. ${stops.map((s) => `${s.name} at ${s.at}`).join(', ')}.`}>
				{stops.map((s) => (
					<div key={s.name} style={{ flex: s.at - s.from }} className={passes >= s.at ? 'lb-prac-track__got' : undefined}>
						<span>
							{Array.from({ length: s.at - s.from }, (_, i) => (
								<i key={i} className={s.from + i < passes ? 'on' : s.from + i === passes ? 'next' : undefined} />
							))}
						</span>
						<small>
							<b>{s.at}</b> {s.name}
						</small>
					</div>
				))}
			</div>
			<details className="lb-prac-rules">
				<summary>How passes count</summary>
				<ul>
					<li>
						A pass is {rules.clean} clean out of the first {rules.tries} tries of the day, without warming up.
					</li>
					<li>Fewer than {rules.lost} clean takes one pass away. An unlocked skill stays unlocked, and fades when you leave it.</li>
					<li>Passes count further and further apart, after {rules.gaps.join(', ')} days.</li>
					<li>
						<a href="#/settings/extensions/lifeboard.practice">Change the rules in Settings</a>
					</li>
				</ul>
			</details>
			{results.length > 0 && (
				<section>
					<h4>Last results</h4>
					<table className="lb-prac-results">
						<tbody>
							{results.slice(0, 5).map((r, i) => (
								<tr key={`${r.entryId}-${i}`}>
									<td>{sayDay(r.day, today())}</td>
									<td>
										<span className="lb-prac-tries" aria-hidden="true">
											{[...r.tries].map((t, n) => (
												<i key={n} className={t === '1' ? 'on' : undefined} />
											))}
										</span>
									</td>
									<td>{sayResult(r)}</td>
								</tr>
							))}
						</tbody>
					</table>
					<p className="lb-prac-dim">
						Best: {best} of {rules.tries}
					</p>
				</section>
			)}
		</>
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

/* ---------------------------------------------------------------------------- the test that ends a tier */

function TierTest({ nodeId }: { nodeId: string }) {
	const { skills, locked, passed, results, rules, tomorrow } = useValue(
		'lifeboard:practice-tier',
		() => ({
			skills: tierSkills(nodeId),
			locked: missingFor(nodeId),
			passed: !!recordOf(nodeId)?.before || (recordOf(nodeId)?.results.some((r) => r.result === 'pass') ?? false),
			results: recordOf(nodeId)?.results ?? [],
			rules: settings().rules,
			tomorrow: !planTierTest(nodeId),
		}),
		[nodeId]
	)
	const picks = Math.min(TIER_PICKS, skills.length)
	const start = () => {
		const steps = planTierTest(nodeId)
		if (steps) startSession(steps, nodeId)
	}
	return (
		<>
			<section className="lb-prac-now">
				<div className="lb-prac-now__line">
					<div>
						<h4>{passed ? 'Tier test passed' : 'Tier test'}</h4>
						<p>
							{picks === skills.length ? (picks === 1 ? 'Its one skill' : `Its ${picks} skills`) : `${picks} of its ${skills.length} skills, picked at random`}, each cold with {rules.clean} of {rules.tries} clean.
						</p>
					</div>
					<button type="button" className={`lb-btn${passed || locked.length || tomorrow ? '' : ' lb-btn--primary'}`} disabled={tomorrow} onClick={start}>
						{passed ? 'Take it again' : locked.length ? 'Test out' : 'Start the test'}
					</button>
				</div>
				{tomorrow && <p className="lb-prac-dim">Too few of its skills are still cold today. You can take it tomorrow.</p>}
				{!passed && locked.length > 0 && (
					<>
						<h4>{locked.length === 1 ? 'One skill still to unlock' : `${locked.length} skills still to unlock`}</h4>
						<Some ids={locked} />
					</>
				)}
				{results.length > 0 && (
					<ul className="lb-prac-tiers">
						{results.slice(0, 5).map((r) => (
							<li key={r.entryId}>
								<span>{sayDay(r.day, today())}</span> {sayTier(r)}
							</li>
						))}
					</ul>
				)}
			</section>
			<section>
				<h4>Skills in this tier</h4>
				<Some ids={skills} />
			</section>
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
					<h4>{ticked ? `Done ${sayOn(ticked, today())}` : type === 'tier' ? 'Without the test' : type === 'theory' ? 'Something to know' : 'Something to show people'}</h4>
					<p>{ticked ? 'You marked this one yourself.' : type === 'tier' ? 'Mark it done yourself when you have done what the tree asks for below.' : 'It isn’t counted in passes. Mark it done when you have done what its test asks.'}</p>
				</div>
				<button type="button" className={`lb-btn${ticked || type === 'tier' ? '' : ' lb-btn--primary'}`} onClick={() => setTicked(treeId, nodeId, ticked ? '' : dayOf())}>
					{ticked ? 'Mark as not done' : 'Mark as done'}
				</button>
			</div>
			{state === 'locked' && type !== 'tier' && <Some ids={missing} />}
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
		<Words label="Test" heading={type === 'physical' ? 'What counts as clean' : 'The test'} text={test} by={by} from={from} onSave={(text) => editSkill(nodeId, { test: text, testBy: 'you', testFrom: '' })}>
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

function DrillPart({ nodeId, practised }: { nodeId: string; practised: boolean }) {
	const { drill, shorter, harder, ripe } = useValue(
		'lifeboard:practice-drill',
		() => {
			const notes = skillNotes(nodeId)
			return { drill: drillOf(nodeId), shorter: notes.shorter, harder: notes.harder, ripe: ['solid', 'mastered'].includes(skillState(nodeId)) }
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
				{field('shorter', 'Once it is solid', 'A shorter drill to keep it')}
				<div className="lb-prac-actions">
					<button
						type="button"
						className="lb-btn lb-btn--primary"
						onClick={() => {
							const steps = form.steps.split('\n').map((s) => s.trim()).filter(Boolean)
							const same = steps.join('\n') === PLAIN_DRILL.steps.join('\n')
							editSkill(nodeId, { drill: steps.length && !same ? { steps, from: form.from.trim(), by: 'you' } : null, shorter: form.shorter.trim(), harder: form.harder.trim() })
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
	const short = ripe && !!shorter && !full
	return (
		<section>
			<div className="lb-prac-title">
				<h4>Drill</h4>
				{practised && (
					<button type="button" className="lb-btn lb-btn--icon" onClick={() => startSession(planSkillSession(nodeId))}>
						<Play size={14} aria-hidden="true" /> Start practice
					</button>
				)}
			</div>
			{short ? (
				<p className="lb-prac-says">{shorter}</p>
			) : (
				<ol className="lb-prac-drill">
					{drill.steps.map((step, i) => (
						<li key={i}>{step}</li>
					))}
				</ol>
			)}
			<p className="lb-prac-under">
				{!short && <Source by={drill.by} from={drill.from} />}
				<button type="button" className="lb-prac-link" onClick={() => setForm({ steps: drill.steps.join('\n'), from: drill.from, shorter, harder })}>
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
							<dt>Once it is solid</dt>
							<dd>{shorter}</dd>
						</>
					)}
				</dl>
			)}
		</section>
	)
}

const TYPES: readonly (readonly [SkillType, string])[] = [
	['physical', 'Done cold'],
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
