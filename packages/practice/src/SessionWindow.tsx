import { useValue } from '@lifeboard/canvas'
import { Select, type ExtensionWindowProps } from '@lifeboard/node-kit'
import type { OnBoard } from '@lifeboard/skill-tree'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Minus, Pause, Play, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clock } from './days'
import { minutesOf, planInput, planSession } from './plan'
import { cleanIn, sayResult, sayTier } from './rules'
import { addTry, boardOf, changes, finish, getSession, goToStep, isTest, leaveSession, openSkill, resultOf, secondsOn, setClean, setNote, setRunning, startSession, undoTry, type Session } from './session'
import { FieldSelect, IconButton, Remove, SkillMark, SkillRow } from './parts'
import { currentField, nodeName, recordOf, skillLabel, skillsInView, testOf } from './skills'
import { editSettings, newRecordId, practiceRoutines, settings, type Step } from './store'
import { theoryPart } from './theory'
import './practice.css'

/** The practice window: the plan before a session, the session, and what came of it. */
export default function SessionWindow({ params }: ExtensionWindowProps) {
	const session = useValue('lifeboard:practice-running', getSession, [])
	const board = boardOf(params)
	if (!session) return <Plan key={board?.roots ?? ''} routine={params.routine} {...(board ? { board } : {})} />
	return session.done ? <Summary session={session} /> : <Runner session={session} />
}

/* ------------------------------------------------------------------------------------------- the plan */

const KIND: Record<Step['kind'], string> = { cold: 'Cold test', testout: 'Test out', work: 'Drill', refresh: 'Refresh', recall: 'From memory', note: 'Optional' }
const LENGTHS = [10, 20, 40] as const

function Plan({ routine, board }: { routine?: string; board?: OnBoard }) {
	const [roots, setRoots] = useState(board?.roots ?? '')
	const field = useValue('lifeboard:practice-field', currentField, [])
	const routines = useValue('lifeboard:practice-routines', () => {
		if (!roots) return practiceRoutines.all().filter((r) => !r.field || r.field === field)
		const here = new Set(skillsInView(roots).map((s) => s.nodeId))
		return practiceRoutines.all().filter((r) => r.steps.every((s) => !s.nodeId || here.has(s.nodeId)))
	}, [field, roots])
	const [chosen, setChosen] = useState<string>(routine ?? '20')
	const [steps, setSteps] = useState<Step[]>(() => practiceRoutines.one(routine ?? '')?.steps ?? planSession(20, planInput(skillsInView(roots))))
	const [name, setName] = useState<string | null>(null)

	const choose = (key: string, from = roots) => {
		setRoots(from)
		setChosen(key)
		setSteps(practiceRoutines.one(key)?.steps ?? planSession(Number(key), planInput(skillsInView(from))))
		setName(null)
	}
	const change = (at: number, patch: Partial<Step>) => setSteps(steps.map((s, i) => (i === at ? { ...s, ...patch } : s)))
	const move = (at: number, by: number) => {
		const next = [...steps]
		next.splice(at + by, 0, ...next.splice(at, 1))
		setSteps(next)
	}
	const saved = practiceRoutines.one(chosen)

	return (
		<div className="lb-prac lb-prac-plan">
			<aside>
				<FieldSelect {...(board ? { board } : {})} roots={roots} onChange={(from) => choose(practiceRoutines.one(chosen) ? '20' : chosen, from)} />
				<span className="lb-prac-label">Length</span>
				{LENGTHS.map((n) => (
					<button key={n} type="button" aria-pressed={chosen === String(n)} onClick={() => choose(String(n))}>
						{n} minutes
					</button>
				))}
				{routines.length > 0 && <span className="lb-prac-label">Routines</span>}
				{routines.map((r) => (
					<button key={r.id} type="button" aria-pressed={chosen === r.id} onClick={() => choose(r.id)}>
						{r.name} <small>{minutesOf(r.steps)} min</small>
					</button>
				))}
			</aside>
			<div className="lb-prac-plan__main">
				<div className="lb-prac-title">
					<h3>{saved ? saved.name : `${chosen} minutes`}</h3>
					<span className="lb-prac-dim">{minutesOf(steps)} min in all</span>
				</div>
				{steps.length === 0 && <p className="lb-prac-empty">There is nothing to practise {roots ? 'on this board' : 'in this field'} yet. Its skills appear here once one is in reach.</p>}
				<ol className="lb-prac-steps">
					{steps.map((step, at) => (
						<li key={at}>
							{step.nodeId ? <SkillMark nodeId={step.nodeId} size={30} /> : <span className="lb-prac-steps__blank" />}
							<div>
								<b>{step.nodeId ? nodeName(step.nodeId) : 'Notes'}</b>
								<span>{step.text || KIND[step.kind]}</span>
							</div>
							<span className="lb-prac-steps__min">
								<IconButton label="A minute less" disabled={step.minutes <= 1} onClick={() => change(at, { minutes: step.minutes - 1 })}>
									<Minus size={14} aria-hidden="true" />
								</IconButton>
								{step.minutes} min
								<IconButton label="A minute more" onClick={() => change(at, { minutes: step.minutes + 1 })}>
									<Plus size={14} aria-hidden="true" />
								</IconButton>
							</span>
							<span className="lb-prac-steps__move">
								<IconButton label="Move up" disabled={at === 0} onClick={() => move(at, -1)}>
									<ChevronUp size={15} aria-hidden="true" />
								</IconButton>
								<IconButton label="Move down" disabled={at === steps.length - 1} onClick={() => move(at, 1)}>
									<ChevronDown size={15} aria-hidden="true" />
								</IconButton>
								<Remove label="Leave out" onClick={() => setSteps(steps.filter((_, i) => i !== at))} />
							</span>
						</li>
					))}
				</ol>
				<footer className="lb-prac-foot">
					{saved ? (
						<>
							<button type="button" className="lb-btn" onClick={() => practiceRoutines.put({ ...saved, steps })}>
								Save changes
							</button>
							<button
								type="button"
								className="lb-btn lb-btn--ghost"
								onClick={() => {
									practiceRoutines.remove(saved.id)
									choose('20')
								}}
							>
								Delete routine
							</button>
						</>
					) : name === null ? (
						<button type="button" className="lb-btn" disabled={!steps.length} onClick={() => setName('')}>
							Save as routine
						</button>
					) : (
						<form
							onSubmit={(e) => {
								e.preventDefault()
								if (!name.trim()) return
								const id = newRecordId()
								practiceRoutines.put({ id, name: name.trim(), field: skillsInView(roots)[0]?.field ?? field, steps })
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
					<button type="button" className="lb-btn lb-btn--primary lb-prac-big" disabled={!steps.length} onClick={() => startSession(steps)}>
						Start
					</button>
				</footer>
			</div>
		</div>
	)
}

/* ---------------------------------------------------------------------------------------- the session */

/** The time on the step, redrawn while it runs. */
function useSeconds(session: Session): number {
	const [, tick] = useState(0)
	const running = session.since !== null
	useEffect(() => {
		if (!running) return
		const timer = setInterval(() => tick((n) => n + 1), 500)
		return () => clearInterval(timer)
	}, [running])
	return secondsOn(session, session.at)
}

function Runner({ session }: { session: Session }) {
	const { rules, moveOn } = useValue('lifeboard:practice-settings', settings, [])
	const step = session.steps[session.at]!
	const next = session.steps[session.at + 1]
	const seconds = useSeconds(session)
	const left = step.minutes * 60 - seconds
	const tries = session.tries[session.at] ?? ''
	const test = isTest(step)
	const root = useRef<HTMLDivElement>(null)

	// A drill or a refresh ends with its time. A test takes the time it takes.
	const timed = step.kind === 'work' || step.kind === 'refresh'
	const over = timed && left <= 0
	useEffect(() => {
		if (over && moveOn) goToStep(session.at + 1)
	}, [over, moveOn, session.at])

	const onKey = useCallback((e: KeyboardEvent) => {
		if (e.metaKey || e.ctrlKey || e.altKey) return
		if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, summary')) return
		const now = getSession()
		if (!now || now.done) return
		const act = {
			' ': () => setRunning(now.since === null),
			ArrowRight: () => goToStep(now.at + 1),
			ArrowLeft: () => goToStep(now.at - 1),
			c: () => addTry(true),
			x: () => addTry(false),
			Backspace: undoTry,
		}[e.key.length === 1 ? e.key.toLowerCase() : e.key]
		if (!act) return
		// Space on a button would press it too.
		e.preventDefault()
		act()
	}, [])
	// On the window, which has the focus when nothing in it was clicked.
	useEffect(() => {
		const frame = root.current?.closest<HTMLElement>('.lb-window')
		frame?.addEventListener('keydown', onKey)
		return () => frame?.removeEventListener('keydown', onKey)
	}, [onKey])

	return (
		<div className="lb-prac lb-prac-run" ref={root}>
			<ol className="lb-prac-run__steps">
				{session.steps.map((s, i) => (
					<li key={i} aria-current={i === session.at ? 'step' : undefined}>
						<button type="button" onClick={() => goToStep(i)}>
							<span className="lb-prac-run__no">{i + 1}</span>
							<span>
								<b>{s.nodeId ? nodeName(s.nodeId) : 'Notes'}</b>
								<small>{s.text || KIND[s.kind]}</small>
							</span>
							<small>{s.minutes} min</small>
						</button>
					</li>
				))}
			</ol>
			<div className="lb-prac-run__main">
				<div className="lb-prac-run__body">
					<p className="lb-prac-run__kind">
						{session.tier && step.nodeId ? `Tier test for ${nodeName(session.tier)}` : KIND[step.kind]}
						<span className="lb-prac-run__count">
							{' '}
							{session.at + 1} of {session.steps.length}
						</span>
					</p>
					<h3>{step.nodeId ? nodeName(step.nodeId) : 'Notes'}</h3>
					{step.kind === 'note' ? (
						<textarea rows={5} aria-label="Notes on this session" placeholder="Anything to remember for next time" value={session.note} onChange={(e) => setNote(e.target.value)} />
					) : (
						<p className="lb-prac-run__what">{step.text || testOf(step.nodeId)}</p>
					)}
					{test ? (
						<Tries session={session} tries={tries} total={rules.tries} clean={rules.clean} />
					) : step.kind === 'recall' ? (
						<Recall key={session.at} nodeId={step.nodeId} answer={tries} />
					) : (
						timed && (
							<p className={`lb-prac-run__clock${over ? ' lb-prac-run__clock--over' : ''}`} role="timer">
								{over ? `Time is up${left < -1 ? `, ${clock(-left)} over` : ''}` : clock(left)}
							</p>
						)
					)}
					{!timed && <p className="lb-prac-dim">{clock(seconds)}</p>}
					{step.nodeId && (
						<button type="button" className="lb-prac-link" onClick={() => openSkill(step.nodeId)}>
							Open skill
						</button>
					)}
				</div>
				<div className="lb-prac-run__next">
					<span className="lb-prac-dim">{next ? `Next: ${next.nodeId ? `${KIND[next.kind].toLowerCase()}, ${nodeName(next.nodeId)}` : 'notes'}` : 'This is the last step'}</span>
					<label className="lb-prac-switch">
						<input type="checkbox" className="lb-switch lb-switch--sm" role="switch" checked={moveOn} onChange={(e) => editSettings({ moveOn: e.target.checked })} />
						Move on by itself
					</label>
				</div>
				<footer className="lb-prac-foot">
					<button type="button" className="lb-btn lb-btn--icon lb-prac-big" disabled={session.at === 0} onClick={() => goToStep(session.at - 1)} aria-label="Back">
						<ArrowLeft size={16} aria-hidden="true" />
					</button>
					<button type="button" className="lb-btn lb-btn--icon lb-prac-big" onClick={() => setRunning(session.since === null)}>
						{session.since === null ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
						{session.since === null ? 'Go on' : 'Pause'}
					</button>
					<span className="lb-prac-grow" />
					<button type="button" className="lb-btn lb-btn--ghost" onClick={finish}>
						End session
					</button>
					<button type="button" className="lb-btn lb-btn--primary lb-btn--icon lb-prac-big" onClick={() => goToStep(session.at + 1)}>
						{next ? 'Next' : 'Finish'} <ArrowRight size={16} aria-hidden="true" />
					</button>
				</footer>
			</div>
		</div>
	)
}

/** Something known: said from memory, then judged against its source by whoever said it. */
function Recall({ nodeId, answer }: { nodeId: string; answer: string }) {
	const part = useValue('lifeboard:practice-asks', () => (theoryPart()?.has(nodeId) ? theoryPart() : null), [nodeId])
	if (part && !answer) return <part.Cards nodeId={nodeId} onDone={(how) => addTry(how === 'fine')} />
	return (
		<div className="lb-prac-tests">
			{!part && <p className="lb-prac-dim">Say it out loud or write it down, then check it against the source.</p>}
			{answer ? (
				<p className="lb-prac-tests__said" aria-live="polite">
					{answer === '1' ? 'Known.' : 'Not all of it.'}
				</p>
			) : (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={() => addTry(true)}>
						Knew it <kbd>C</kbd>
					</button>
					<button type="button" className="lb-btn lb-prac-big" onClick={() => addTry(false)}>
						Not quite <kbd>X</kbd>
					</button>
				</div>
			)}
			{answer && (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn lb-btn--ghost" onClick={undoTry}>
						Undo
					</button>
				</div>
			)}
		</div>
	)
}

function Tries({ session, tries, total, clean }: { session: Session; tries: string; total: number; clean: number }) {
	const full = tries.length >= total
	const nodeId = session.steps[session.at]!.nodeId
	const said = useValue(
		'lifeboard:practice-result',
		() => {
			const result = resultOf(session, session.at)
			if (!result) return ''
			const passes = recordOf(nodeId)?.passes ?? 0
			return `${sayResult(result)}.${result.result === 'pass' ? ` That makes ${passes === 1 ? '1 pass' : `${passes} passes`}.` : ''}`
		},
		[session, nodeId]
	)
	return (
		<div className="lb-prac-tests">
			<div className="lb-prac-tests__row" role="img" aria-label={`${cleanIn(tries)} clean of ${tries.length} tries so far`}>
				{Array.from({ length: total }, (_, i) => (
					<span key={i} className={tries[i] === '1' ? 'on' : tries[i] === '0' ? 'off' : i === tries.length ? 'next' : undefined}>
						{tries[i] === '1' ? <Check size={20} aria-hidden="true" /> : tries[i] === '0' ? <X size={20} aria-hidden="true" /> : i + 1}
					</span>
				))}
			</div>
			{full ? (
				<p className="lb-prac-tests__said" aria-live="polite">
					{said}
				</p>
			) : (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={() => addTry(true)}>
						Clean <kbd>C</kbd>
					</button>
					<button type="button" className="lb-btn lb-prac-big" onClick={() => addTry(false)}>
						Not clean <kbd>X</kbd>
					</button>
				</div>
			)}
			<div className="lb-prac-actions">
				{tries && (
					<button type="button" className="lb-btn lb-btn--ghost" onClick={undoTry}>
						Undo
					</button>
				)}
				{!tries && (
					<label className="lb-prac-tests__count">
						Or count them yourself
						<Select value="" onChange={(value) => setClean(Number(value))}>
							<option value="" disabled>
								Clean tries
							</option>
							{Array.from({ length: total + 1 }, (_, i) => total - i).map((n) => (
								<option key={n} value={n}>
									{n} of {total}
								</option>
							))}
						</Select>
					</label>
				)}
				{!full && <span className="lb-prac-dim">{clean} clean is a pass</span>}
			</div>
		</div>
	)
}

/* ---------------------------------------------------------------------------------------- the end of it */

function Summary({ session }: { session: Session }) {
	const { done, moved, tier } = useValue(
		'lifeboard:practice-summary',
		() => ({
			done: session.steps.flatMap((step, i) => {
				const result = isTest(step) ? resultOf(session, i) : undefined
				return result ? [{ nodeId: step.nodeId, said: sayResult(result) }] : []
			}),
			moved: changes(session),
			tier: session.tier ? recordOf(session.tier)?.results.find((r) => r.entryId === session.entryId) : undefined,
		}),
		[session]
	)
	const worked = [...new Set(session.steps.flatMap((s, i) => ((s.kind === 'recall' ? session.tries[i] : s.kind !== 'note' && !isTest(s) && (session.spent[i] ?? 0) >= 20) ? [s.nodeId] : [])))]
	const minutes = Math.round(session.spent.reduce((a, b) => a + b, 0) / 60)
	const nothing = !done.length && !worked.length && !session.note.trim()
	return (
		<div className="lb-prac lb-prac-end">
			<h3>{nothing ? 'Nothing to log' : `${minutes || 'Under a'} ${minutes > 1 ? 'minutes' : 'minute'} practised`}</h3>
			{nothing && <p className="lb-prac-dim">No test was finished and no drill was on for long enough.</p>}
			{session.tier && (
				<>
					<h4>Tier test</h4>
					<SkillRow nodeId={session.tier} note={tier ? sayTier(tier) : 'Not finished, so it counts as cold tests alone'} />
				</>
			)}
			{done.length > 0 && <h4>Tests</h4>}
			{done.map((d, i) => (
				<SkillRow key={i} nodeId={d.nodeId} note={d.said} />
			))}
			{worked.length > 0 && <h4>Practised</h4>}
			{worked.map((id) => (
				<SkillRow key={id} nodeId={id} />
			))}
			{moved.length > 0 && <h4>What changed</h4>}
			{moved.map((m) => (
				<SkillRow key={m.nodeId} nodeId={m.nodeId} note={m.from === 'locked' && m.to === 'available' ? 'Now in reach' : skillLabel(m.nodeId)} />
			))}
			<label className="lb-prac-form">
				Note
				<textarea rows={3} value={session.note} onChange={(e) => setNote(e.target.value)} />
			</label>
			<footer className="lb-prac-foot">
				<a className="lb-btn lb-btn--ghost" href="#/practice/log" onClick={leaveSession}>
					Open the log
				</a>
				<span className="lb-prac-grow" />
				<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={leaveSession}>
					Done
				</button>
			</footer>
		</div>
	)
}

/** On the bar while the window is minimised: the step's time. */
export function SessionBar() {
	const session = useValue('lifeboard:practice-running', getSession, [])
	return session && !session.done ? <BarClock session={session} /> : null
}

function BarClock({ session }: { session: Session }) {
	const step = session.steps[session.at]!
	const seconds = useSeconds(session)
	return <time className="lb-prac-dim">{step.kind === 'work' || step.kind === 'refresh' ? clock(step.minutes * 60 - seconds) : clock(seconds)}</time>
}
