import { useValue } from '@lifeboard/canvas'
import type { OnBoard } from '@lifeboard/skill-tree'
import { ChevronDown, ChevronUp, Minus, Plus, Replace } from 'lucide-react'
import { useState } from 'react'
import { sayAgo } from './days'
import { sayAim } from './counting'
import { aimOf, exerciseFor, exercisesIn, kindOf, modulesInView, planOf, stepsFor, stepsOfModule, turnsOf, withPlan } from './exercises'
import { FieldSelect, IconButton, Remove, RankCounts, SkillMark, SkillPicker, SkillRow } from './parts'
import { filled, minutesOf, picksFor } from './plan'
import { startSession } from './session'
import { awayFrom, currentField, isOpen, nodeName, skillInfo, skillLabel, skillsInView, skillState, standingOfSkills } from './skills'
import { StepEditor } from './StepEditor'
import { newRecordId, practiceRoutines, skillsIn, type Step } from './store'

/**
 * What to practise. The routines a syllabus suggests are there to start as they are, or to save as your own
 * and change. Nothing is put together for you but the skills to revise, which are the ones left longest.
 */

interface Offer {
	key: string
	name: string
	about: string
	steps: Step[]
	/** For a module: its skills. */
	skills: readonly string[]
}

const OWN = 'own'
const WORKING = 'working'
const NEXT = 'next'
/** How many skills are suggested where no syllabus suggests a routine. */
const NEXT_SKILLS = 3

function offers(roots: string): { suggested: Offer[]; yours: Offer[] } {
	const here = new Set(skillsInView(roots).map((s) => s.nodeId))
	const working = skillsIn('working').filter((id) => here.has(id))
	const field = currentField()
	const modules = modulesInView(here)
	// Nothing chosen and nothing written: the first skills in reach, begun ones before new ones.
	const next = working.length || modules.length ? [] : ['learning', 'available'].flatMap((state) => [...here].filter((id) => skillState(id) === state && skillInfo(id)?.type === 'physical')).slice(0, NEXT_SKILLS)
	return {
		suggested: [
			...(working.length ? [{ key: WORKING, name: 'What you are working on', about: 'The skills on your Working on list.', steps: working.flatMap(stepsFor), skills: [] }] : []),
			...(next.length ? [{ key: NEXT, name: 'Next in your tree', about: 'The first skills in reach.', steps: next.flatMap(stepsFor), skills: [] }] : []),
			...modules.map((m) => ({ key: m.id, name: m.title, about: m.about, steps: stepsOfModule(m), skills: m.skills.filter((id) => here.has(id)) })),
		],
		yours: practiceRoutines
			.all()
			.filter((r) => (roots ? r.steps.every((s) => !s.nodeId || here.has(s.nodeId)) : !r.field || r.field === field))
			.map((r) => ({ key: r.id, name: r.name, about: '', steps: r.steps, skills: [] })),
	}
}

/** The first module with a skill still below Bronze, since the ones before it are done. */
const firstOf = ({ suggested, yours }: ReturnType<typeof offers>): string =>
	(suggested.find((o) => o.skills.some((id) => !isOpen(id))) ?? suggested.at(-1) ?? yours[0])?.key ?? OWN

export function Routines({ chosen: asked, board }: { chosen?: string; board?: OnBoard }) {
	const [roots, setRoots] = useState(board?.roots ?? '')
	const { suggested, yours } = useValue('lifeboard:practice-offers', () => offers(roots), [roots])
	const all = [...suggested, ...yours]
	const [chosen, setChosen] = useState(() => (all.some((o) => o.key === asked) ? asked! : firstOf({ suggested, yours })))
	const [steps, setSteps] = useState<Step[]>(() => all.find((o) => o.key === chosen)?.steps ?? [])
	/** Swapped out of a step that revises. */
	const [out, setOut] = useState<readonly string[]>([])
	const [name, setName] = useState<string | null>(null)
	/** The step whose sets are open. */
	const [open, setOpen] = useState<number | null>(null)
	const { skills, picks } = useValue('lifeboard:practice-picks', () => ({ skills: skillsInView(roots), picks: picksFor(steps, skillsInView(roots), out) }), [roots, steps, out])
	const offer = all.find((o) => o.key === chosen)
	const saved = practiceRoutines.one(chosen)

	const choose = (key: string, from = offers(roots)) => {
		setChosen(key)
		setSteps([...from.suggested, ...from.yours].find((o) => o.key === key)?.steps ?? [])
		setOut([])
		setName(null)
		setOpen(null)
	}
	const change = (at: number, patch: Partial<Step>) => setSteps(steps.map((s, i) => (i === at ? { ...s, ...patch } : s)))
	/** One set more or fewer, or for a step that revises one skill. */
	const more = (step: Step, by: 1 | -1): Partial<Step> => {
		const minutes = Math.max(1, Math.round((step.minutes * (step.sets + by)) / step.sets))
		if (!step.plan) return { sets: step.sets + by, minutes }
		return { ...withPlan(step, by > 0 ? [...step.plan, step.plan.at(-1)!] : step.plan.slice(0, -1)), minutes }
	}
	const move = (at: number, by: number) => {
		setOpen(null)
		const next = [...steps]
		next.splice(at + by, 0, ...next.splice(at, 1))
		setSteps(next)
	}
	const ready = filled(steps, picks)

	const button = (o: Offer) => (
		<button key={o.key} type="button" aria-pressed={chosen === o.key} onClick={() => choose(o.key)}>
			{o.name} <small>{minutesOf(o.steps)} min</small>
		</button>
	)
	return (
		<div className="lb-prac lb-prac-plan">
			<aside>
				<FieldSelect
					{...(board ? { board } : {})}
					roots={roots}
					onChange={(from) => {
						const next = offers(from)
						setRoots(from)
						choose(firstOf(next), next)
					}}
				/>
				{suggested.length > 0 && <span className="lb-prac-label">Suggested</span>}
				{suggested.map(button)}
				{yours.length > 0 && <span className="lb-prac-label">Your routines</span>}
				{yours.map(button)}
				<button type="button" aria-pressed={chosen === OWN} onClick={() => choose(OWN)}>
					Make your own
				</button>
			</aside>
			<div className="lb-prac-plan__main">
				<div className="lb-prac-title">
					<h3>{offer?.name ?? 'Make your own'}</h3>
					{steps.length > 0 && <span className="lb-prac-dim">{minutesOf(ready)} min in all</span>}
				</div>
				{offer?.about && <p className="lb-prac-plan__about">{offer.about}</p>}
				{offer && offer.skills.length > 0 && <Skills ids={offer.skills} />}
				{!steps.length && <p className="lb-prac-empty">Add the skills you want to practise.</p>}
				<ol className="lb-prac-steps">
					{steps.map((step, at) => (
						<li key={at}>
							{step.kind === 'revise' ? (
								<Revise
									count={step.sets}
									picks={picks.get(at) ?? []}
									onSwap={(id) => setOut([...out, id])}
								/>
							) : (
								<>
									<SkillMark nodeId={step.nodeId} size={30} />
									<What step={step} />
								</>
							)}
							<span className="lb-prac-steps__min">
								<IconButton label={step.kind === 'revise' ? 'One skill fewer' : 'One set fewer'} disabled={step.sets <= 1} onClick={() => change(at, more(step, -1))}>
									<Minus size={14} aria-hidden="true" />
								</IconButton>
								{step.sets} {step.kind === 'revise' ? (step.sets === 1 ? 'skill' : 'skills') : step.with ? (step.sets === 1 ? 'round' : 'rounds') : step.sets === 1 ? 'set' : 'sets'}
								<IconButton label={step.kind === 'revise' ? 'One skill more' : 'One set more'} onClick={() => change(at, more(step, 1))}>
									<Plus size={14} aria-hidden="true" />
								</IconButton>
							</span>
							<label className="lb-prac-steps__time">
								<input type="number" min={1} max={600} aria-label="Minutes" value={step.minutes} onChange={(e) => change(at, { minutes: Math.min(600, Math.max(1, Math.round(Number(e.target.value) || 1))) })} /> min
							</label>
							<span className="lb-prac-steps__move">
								<IconButton label="Move up" disabled={at === 0} onClick={() => move(at, -1)}>
									<ChevronUp size={15} aria-hidden="true" />
								</IconButton>
								<IconButton label="Move down" disabled={at === steps.length - 1} onClick={() => move(at, 1)}>
									<ChevronDown size={15} aria-hidden="true" />
								</IconButton>
								<Remove label="Leave out" onClick={() => {
										setOpen(null)
										setSteps(steps.filter((_, i) => i !== at))
									}}
								/>
							</span>
							{step.kind === 'sets' && (
								<button type="button" className="lb-prac-link lb-prac-steps__edit" aria-expanded={open === at} onClick={() => setOpen(open === at ? null : at)}>
									{open === at ? 'Close' : 'Edit sets'}
								</button>
							)}
							{open === at && step.kind === 'sets' && <StepEditor step={step} roots={roots} onChange={(next) => setSteps(steps.map((s, i) => (i === at ? next : s)))} />}
						</li>
					))}
				</ol>
				<div className="lb-prac-plan__add">
					<SkillPicker label="Add a skill" roots={roots} onPick={(id) => setSteps([...steps, ...stepsFor(id)])} />
					{!steps.some((s) => s.kind === 'revise') && (
						<button type="button" className="lb-btn" onClick={() => setSteps([{ kind: 'revise', nodeId: '', exercise: '', sets: 2, minutes: 3 }, ...steps])}>
							Add skills to revise
						</button>
					)}
				</div>
				<footer className="lb-prac-foot">
					{saved ? (
						<>
							<button type="button" className="lb-btn" disabled={JSON.stringify(saved.steps) === JSON.stringify(steps)} onClick={() => practiceRoutines.put({ ...saved, steps })}>
								Save changes
							</button>
							<button
								type="button"
								className="lb-btn lb-btn--ghost"
								onClick={() => {
									practiceRoutines.remove(saved.id)
									choose(firstOf(offers(roots)))
								}}
							>
								Delete routine
							</button>
						</>
					) : name === null ? (
						<button type="button" className="lb-btn" disabled={!steps.length} onClick={() => setName(offer?.name ?? '')}>
							Save to your routines
						</button>
					) : (
						<form
							onSubmit={(e) => {
								e.preventDefault()
								if (!name.trim()) return
								const id = newRecordId()
								practiceRoutines.put({ id, name: name.trim(), field: skills[0]?.field ?? '', steps })
								choose(id)
							}}
						>
							<input autoFocus aria-label="Name of the routine" placeholder="Evening half hour" value={name} onChange={(e) => setName(e.target.value)} />
							<button type="submit" className="lb-btn">
								Save
							</button>
						</form>
					)}
					<span className="lb-prac-grow" />
					<button type="button" className="lb-btn lb-btn--primary lb-prac-big" disabled={!ready.length} onClick={() => startSession(ready, offer?.name ?? '')}>
						Start
					</button>
				</footer>
			</div>
		</div>
	)
}

/** What the sets of a step ask for, once: `6, 6 at 10 kg, max`. Nothing for whole pieces. */
function saySets(step: Step): string {
	const exercises = exercisesIn(step)
	if (!exercises.some((e) => e.count)) return ''
	const said = planOf(step).map(({ kind, of, values }) => `${kind === 'warmup' ? 'warm-up ' : ''}${exercises.map((exercise, i) => sayAim({ kind: kindOf({ kind, of, values }, i), exercise, aim: aimOf(exercise, of[i] ?? 0), values: values[i] ?? {} }).toLowerCase()).join(' + ')}`)
	return new Set(said).size === 1 ? `${said[0]} each` : said.join(', ')
}

function What({ step }: { step: Step }) {
	const { name, label, sets } = useValue('lifeboard:practice-step-what', () => ({ name: exerciseFor(step).name, label: skillLabel(step.nodeId), sets: step.kind === 'sets' ? saySets(step) : '' }), [step])
	const all = [...new Set(turnsOf(step).map((t) => nodeName(t.nodeId)))].join(' and ')
	return (
		<div>
			<b>{all}</b>
			<span>{[step.kind === 'recall' ? 'From memory' : !step.with && name !== nodeName(step.nodeId) && name, sets, !step.with && label].filter(Boolean).join(', ')}</span>
		</div>
	)
}

/** The skills a step revises: which ones, how long they were left, and another instead of each. */
function Revise({ count, picks, onSwap }: { count: number; picks: readonly string[]; onSwap: (nodeId: string) => void }) {
	return (
		<div className="lb-prac-revise">
			<b>Revise what you left longest</b>
			{picks.map((id) => (
				<span key={id} className="lb-prac-revise__pick">
					<SkillMark nodeId={id} size={20} /> {nodeName(id)}, {sayAgo(awayFrom(id) ?? 0)}
					<IconButton label={`Another instead of ${nodeName(id)}`} onClick={() => onSwap(id)}>
						<Replace size={13} aria-hidden="true" />
					</IconButton>
				</span>
			))}
			{picks.length < count && <span>{picks.length ? 'Nothing more to revise yet.' : 'Nothing to revise yet. Skills come here from Bronze on.'}</span>}
		</div>
	)
}

function Skills({ ids }: { ids: readonly string[] }) {
	const [open, setOpen] = useState(false)
	const { counts } = useValue('lifeboard:practice-module', () => standingOfSkills(ids), [ids])
	return (
		<div className="lb-prac-plan__skills">
			<button type="button" className="lb-prac-link" aria-expanded={open} onClick={() => setOpen(!open)}>
				{ids.length} {ids.length === 1 ? 'skill' : 'skills'}
			</button>
			<RankCounts counts={counts} />
			{open && ids.map((id) => <SkillRow key={id} nodeId={id} />)}
		</div>
	)
}
