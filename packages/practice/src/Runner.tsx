import { useValue } from '@lifeboard/canvas'
import { RANK_COLOURS, RANKS } from '@lifeboard/skill-tree'
import { ArrowLeft, ArrowRight, Pause, Play, Plus, Star, Undo2, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isCounted, countAs } from './counting'
import { clock } from './days'
import { exerciseFor, stepsFor, turnsOf } from './exercises'
import { burst, flyXp, isCalm } from './flight'
import { Gem } from './Gem'
import { Choice, IconButton, SkillPicker } from './parts'
import { GRADE_NAMES, GRADES, rankOf, saySet, sayXp, towardsNext, worthOf, type Grade, type Rank, type Rules } from './rules'
import { addRecall, addSet, addSteps, finish, getSession, goToStep, openSkill, placeIn, recalledIn, resultOf, secondsOn, setNote, setRunning, setsDone, undo, type Session } from './session'
import { SetList, Sets, type Kept } from './Sets'
import { Show } from './Show'
import { awayFrom, momentumNow, nodeName, recordOf, xpOf } from './skills'
import { isMuted, playLand, playNothing, playPress, playRankUp, setMuted } from './sound'
import { editSettings, settings, skillNotes, type Step } from './store'
import { theoryPart } from './theory'

/** The time on the step, redrawn while it runs. */
export function useSeconds(session: Session): number {
	const [, tick] = useState(0)
	const running = session.since !== null
	useEffect(() => {
		if (!running) return
		const timer = setInterval(() => tick((n) => n + 1), 500)
		return () => clearInterval(timer)
	}, [running])
	return secondsOn(session, session.at)
}

/** What a rank changes for the sets after it: which answers still earn anything. */
function sayNewRank(rank: Rank, rules: Rules): string {
	const earns = (of: number) => GRADES.filter((_, i) => (rules.xp[of]?.[i] ?? 0) > 0)
	const now = earns(rank)
	const opens = rank === 1 ? 'It opens the skills that grow from it.' : ''
	return [opens, now.length && now.length < earns(rank - 1).length && rank > 1 ? `From here ${now.length === 1 ? 'only ' : ''}${now.map((g) => GRADE_NAMES[g]).join(' and ')} ${now.length === 1 ? 'earns' : 'earn'} XP.` : ''].filter(Boolean).join(' ')
}

/** The grades of a step that is judged as a whole, set by set. */
const gradesIn = (s: Session, step: number): Grade[] => s.done.flatMap((d) => (d.step === step && d.item.grade ? [d.item.grade] : []))

/** The skill of the exercise a session is at. */
const skillAt = (s: Session): string => {
	const step = s.steps[s.at]!
	return step.kind === 'sets' ? turnsOf(step)[placeIn(s, s.at).turn]!.nodeId : step.nodeId
}

/** The session: what to do, a way to say how it went, and the bar that fills. */
export function Runner({ session }: { session: Session }) {
	const { moveOn, rules, asList } = useValue('lifeboard:practice-settings', settings, [])
	const muted = useValue('lifeboard:practice-is-muted', isMuted, [])
	const step = session.steps[session.at]!
	const last = session.at === session.steps.length - 1
	const seconds = useSeconds(session)
	const stage = useRef<HTMLDivElement>(null)
	const fill = useRef<HTMLElement>(null)
	const next = useRef<HTMLButtonElement>(null)
	const buttons = useRef(new Map<Grade, HTMLButtonElement>())
	/** The skill and XP the bar shows while more is on its way to it, and the rank just reached. */
	const [held, setHeld] = useState<{ nodeId: string; xp: number } | null>(null)
	const [full, setFull] = useState(false)
	const [up, setUp] = useState<{ nodeId: string; rank: Rank } | null>(null)
	const [why, setWhy] = useState('')
	const [adding, setAdding] = useState(false)
	/** When the rest between two sets is over, ms. */
	const [rest, setRest] = useState<number | null>(null)
	const busy = useRef(false)

	const nodeId = held?.nodeId ?? skillAt(session)
	const xp = useValue('lifeboard:practice-step-xp', () => xpOf(nodeId), [nodeId])
	const { away, momentum, opened } = useValue('lifeboard:practice-step-rest', () => ({ away: awayFrom(nodeId), momentum: momentumNow(), opened: !!recordOf(nodeId)?.sets.length }), [nodeId])
	const shown = held?.xp ?? xp
	/** What the bar showed before the last press, and the rank each skill was last seen at. */
	const was = useRef({ nodeId, xp: shown })
	was.current = { nodeId, xp: shown }
	const seen = useRef(new Map<string, Rank>())
	if (!seen.current.has(nodeId)) seen.current.set(nodeId, rankOf(shown, rules))
	const rank = rankOf(shown, rules)
	const grades = gradesIn(session, session.at)
	const tested = !!session.check && grades.length > 0
	const enough = step.kind === 'sets' ? setsDone(session, session.at) >= step.sets : !!recalledIn(session, session.at)
	const counted = useValue('lifeboard:practice-is-counted', () => isCounted(step), [step])

	useEffect(() => {
		setWhy('')
		setHeld(null)
		setFull(false)
		setAdding(false)
		setRest(null)
	}, [session.at])

	const go = useCallback((by: number) => {
		const now = getSession()
		if (now && !busy.current) goToStep(now.at + by)
	}, [])

	/** Shows and sounds what a set or a rep earned, once it is in the log. */
	const kept = useCallback<Kept>(({ nodeId: of, result, from, whole, rep }) => {
		const now = getSession()
		if (!now || !result) return
		const by = settings().rules
		const nth = GRADES.indexOf(result.grade)
		const list = settings().asList
		setWhy(saySet(result, by))
		const at = now.steps[now.at]!
		if (whole && at.kind === 'sets' && at.rest && placeIn(now, now.at).turn === 0) setRest(Date.now() + at.rest * 1000)
		const moveOnIfDone = () => {
			const after = getSession()
			if (whole && !settings().asList && settings().moveOn && after && setsDone(after, after.at) >= after.steps[after.at]!.sets) setTimeout(() => go(1), 900)
		}
		const before = was.current.nodeId === of ? was.current.xp : result.from
		const gained = xpOf(of) - before
		if (gained < 0.05) {
			if (whole) playNothing()
			return moveOnIfDone()
		}
		// A rep only moves the bar. The rest waits for the end of its set.
		if (!whole) return playPress(rep ? GRADES.indexOf(rep) : nth)
		const reached = rankOf(xpOf(of), by)
		const rose = reached > (seen.current.get(of) ?? rankOf(result.from, by))
		seen.current.set(of, reached)
		const land = async () => {
			playLand(nth)
			if (!rose) {
				setHeld(null)
				busy.current = false
				return moveOnIfDone()
			}
			setFull(true)
			if (!isCalm()) await new Promise((resolve) => setTimeout(resolve, 520))
			setFull(false)
			setHeld(null)
			setUp({ nodeId: of, rank: reached })
			playRankUp()
		}
		busy.current = true
		if (isCalm() || !stage.current || !fill.current || !from || list) return void land()
		setHeld({ nodeId: of, xp: before })
		playPress(nth)
		void flyXp(stage.current, from, fill.current, Math.max(1, Math.round(gained)), nth).then(land)
	}, [go])

	const press = useCallback((grade: Grade) => {
		const now = getSession()
		const at = now?.steps[now.at]
		if (!now || busy.current || at?.kind !== 'sets' || isCounted(at) || settings().asList) return
		kept({ nodeId: at.nodeId, result: addSet(grade), from: buttons.current.get(grade) ?? null, whole: true })
	}, [kept])

	const takeBack = useCallback(() => {
		if (busy.current) return
		undo()
		setWhy('')
		setRest(null)
		seen.current.clear()
	}, [])

	const goOn = useCallback(() => {
		setUp(null)
		busy.current = false
		next.current?.focus({ preventScroll: true })
	}, [])

	const onKey = useCallback(
		(e: KeyboardEvent) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return
			if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, summary, .lb-prac-up button')) return
			const now = getSession()
			if (!now || now.over) return
			const answer = GRADES[Number(e.key) - 1]
			const at = now.steps[now.at]!
			const act = answer ? !isCounted(at) && (() => press(answer)) : { ' ': () => setRunning(now.since === null), ArrowRight: () => go(1), ArrowLeft: () => go(-1), Backspace: takeBack }[e.key]
			if (!act) return
			// Space on a button would press it too.
			e.preventDefault()
			act()
		},
		[press, go, takeBack]
	)
	// On the window, which has the focus when nothing in it was clicked. Before it is seen, so no key is too early.
	useLayoutEffect(() => {
		const frame = stage.current?.closest<HTMLElement>('.lb-window')
		frame?.addEventListener('keydown', onKey)
		return () => frame?.removeEventListener('keydown', onKey)
	}, [onKey])

	const towards = towardsNext(shown, rules)
	const top = rank === RANKS.length - 1
	/** What a set still going on would lose if it ended up short: striped, until it is over. */
	const going = session.done.find((d) => d.step === session.at && d.open && d.item.nodeId === nodeId)
	const waits = going && !held ? waiting(session, going, shown, rules) : 0
	const list = asList && !session.check
	return (
		<div className="lb-prac lb-prac-run" ref={stage} style={{ '--rank': RANK_COLOURS[rank] } as React.CSSProperties}>
			<ol className="lb-prac-run__steps" aria-label="Steps">
				{session.steps.map((s, i) => (
					<li key={i} aria-current={i === session.at ? 'step' : undefined} className={i < session.at ? 'done' : undefined}>
						<button type="button" title={nodeName(s.nodeId)} onClick={() => !busy.current && goToStep(i)}>
							{nodeName(s.nodeId)}
						</button>
					</li>
				))}
			</ol>
			<div className="lb-prac-run__scroll">
				{list ? (
					<SetList
						session={session}
						onKept={kept}
						onOpen={(at) => {
							editSettings({ asList: false })
							goToStep(at)
						}}
					/>
				) : step.kind === 'sets' ? (
					<Task key={session.at} step={step} grades={grades} test={!!session.check} counted={counted} />
				) : (
					<Recall key={session.at} nodeId={step.nodeId} answer={recalledIn(session, session.at)} />
				)}
				{!list && counted && <Sets key={`sets ${session.at}`} session={session} step={step} onKept={kept} />}
				{!list && step.kind === 'sets' && !counted && (
					<div className="lb-prac-answers" role="group" aria-label="How did that set go?">
						{GRADES.map((grade, i) => (
							<button
								key={grade}
								type="button"
								disabled={tested}
								ref={(el) => {
									if (el) buttons.current.set(grade, el)
									else buttons.current.delete(grade)
								}}
								onClick={() => press(grade)}
							>
								<b>
									{GRADE_NAMES[grade]}
									<kbd>{i + 1}</kbd>
								</b>
								<small>{exerciseFor(step).results[grade]}</small>
							</button>
						))}
					</div>
				)}
				{adding && (
					<div className="lb-prac-run__add">
						<SkillPicker
							label="Add a skill to this session"
							onPick={(id) => {
								addSteps(stepsFor(id))
								setAdding(false)
							}}
						/>
					</div>
				)}
				{last && enough && (
					<label className="lb-prac-form lb-prac-run__note">
						Note
						<textarea rows={2} placeholder="Anything to remember for next time" value={session.note} onChange={(e) => setNote(e.target.value)} />
					</label>
				)}
			</div>
			<div className="lb-prac-dock">
				{rest !== null && <Rest until={rest} long={step.rest ?? 60} onChange={setRest} />}
				{step.kind === 'sets' && (
					<>
						<div className="lb-prac-dock__top">
							<b className="lb-prac-dock__xp">{sayXp(shown)}</b>
							{(list || turnsOf(step).length > 1) && <b>{nodeName(nodeId)}</b>}
							<span className="lb-prac-dock__why" aria-live="polite">
								{why || (away === null || !opened ? 'First time' : away > 1 ? `Rested ${away} days, so it pays more` : away === 1 ? 'Practised yesterday' : 'Practised today')}
							</span>
							{momentum > 0 && <span title={`${momentum} practice ${momentum === 1 ? 'day' : 'days'} built up`}>Momentum +{Math.round(momentum * rules.step * 100)}%</span>}
						</div>
						<div className="lb-prac-dock__bar">
							<Gem rank={rank} size={30} label />
							<div className="lb-prac-bar" role="progressbar" aria-label="XP in this rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(towards.fraction * 100)}>
								<i ref={fill} style={{ width: `${full ? 100 : towards.fraction * 100}%` }}>{waits > 0 && <u style={{ width: `${waits * 100}%` }} title="Yours if the set ends clean" />}</i>
							</div>
							{!top && <Gem rank={rank + 1} size={30} label />}
						</div>
						<p className="lb-prac-dim">{top ? `Diamond. ${sayXp(Math.max(0, rules.full - shown))} more to keep in reserve` : `${RANKS[rank]}. ${sayXp(Math.ceil(towards.next - shown))} to ${RANKS[rank + 1]}`}</p>
					</>
				)}
				<footer className="lb-prac-dock__foot">
					<IconButton label="Step back" disabled={session.at === 0} onClick={() => go(-1)}>
						<ArrowLeft size={16} aria-hidden="true" />
					</IconButton>
					<IconButton label={session.since === null ? 'Go on' : 'Pause'} onClick={() => setRunning(session.since === null)}>
						{session.since === null ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
					</IconButton>
					<span className="lb-prac-dim" role="timer">
						{clock(seconds)} of {step.minutes} min
					</span>
					{!list && grades.length > 0 && !session.check?.area && (
						<IconButton label={grades.length && session.done.filter((d) => d.step === session.at).at(-1)?.item.count?.reps ? 'Take back the last rep' : 'Take back the last set'} onClick={takeBack}>
							<Undo2 size={16} aria-hidden="true" />
						</IconButton>
					)}
					{!session.check && (
						<IconButton label="Add a skill" onClick={() => setAdding(!adding)}>
							<Plus size={16} aria-hidden="true" />
						</IconButton>
					)}
					<IconButton label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => setMuted(!muted)}>
						{muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
					</IconButton>
					{!session.check && session.steps.some((s) => s.kind === 'sets') && (
						<Choice
							label="What to show"
							value={list ? 'list' : 'one'}
							options={[
								['one', 'One at a time'],
								['list', 'Whole list'],
							]}
							onChange={(show) => editSettings({ asList: show === 'list' })}
						/>
					)}
					{!session.check && !list && (
						<label className="lb-prac-switch lb-prac-dim">
							<input type="checkbox" className="lb-switch lb-switch--sm" role="switch" checked={moveOn} onChange={(e) => editSettings({ moveOn: e.target.checked })} />
							Move on by itself
						</label>
					)}
					<span className="lb-prac-grow" />
					{!last && !list && (
						<button type="button" className="lb-btn lb-btn--ghost lb-prac-dock__end" onClick={() => !busy.current && finish()}>
							End session
						</button>
					)}
					<button ref={next} type="button" className={`lb-btn lb-btn--icon lb-prac-big${enough || list ? ' lb-btn--primary' : ''}`} onClick={() => (list ? !busy.current && finish() : go(1))}>
						{last || list ? (session.check?.area ? 'See the result' : 'Finish') : 'Next exercise'} <ArrowRight size={16} aria-hidden="true" />
					</button>
				</footer>
			</div>
			{up !== null && <RankUp nodeId={up.nodeId} rank={up.rank} says={sayNewRank(up.rank, rules)} onDone={goOn} />}
		</div>
	)
}

/** The share of the bar that a set still going on only keeps if it ends well. */
function waiting(session: Session, going: Session['done'][number], xp: number, rules: Rules): number {
	const result = resultOf(session, going)
	const { count } = going.item
	// Reps judged one by one are paid as they come.
	if (!result || !count || count.reps || result.to <= result.from) return 0
	const rank = rankOf(result.from, rules)
	const all = worthOf(count, result.grade, rank, rules)
	const sure = Math.min(all, worthOf(count, 'got', rank, rules))
	const risk = all > 0 ? (result.to - result.from) * (1 - sure / all) : 0
	const start = rules.floors[rankOf(xp, rules)]!
	return Math.min(1, risk / Math.max(1e-9, xp - start))
}

/** The time until the next set. */
function Rest({ until, long, onChange }: { until: number; long: number; onChange: (until: number | null) => void }) {
	const [now, setNow] = useState(Date.now)
	const left = Math.max(0, (until - now) / 1000)
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 250)
		return () => clearInterval(timer)
	}, [])
	const over = left <= 0
	useEffect(() => {
		if (!over) return
		playLand(1)
		onChange(null)
	}, [over, onChange])
	return (
		<div className="lb-prac-rest" role="timer" aria-label="Rest">
			<b>{clock(Math.ceil(left))}</b>
			<span className="lb-prac-dim">rest</span>
			<div className="lb-prac-rest__bar">
				<i style={{ width: `${Math.min(100, (left / long) * 100)}%` }} />
			</div>
			<button type="button" className="lb-btn" onClick={() => onChange(until + 15_000)}>
				+15 s
			</button>
			<button type="button" className="lb-btn" onClick={() => onChange(null)}>
				Skip
			</button>
		</div>
	)
}

/** What to do, what it looks like, and the sets done so far. */
function Task({ step, grades, test, counted }: { step: Step; grades: readonly Grade[]; test: boolean; counted: boolean }) {
	const exercise = useValue('lifeboard:practice-exercise', () => exerciseFor(step), [step])
	const drill = useValue('lifeboard:practice-own-drill', () => (exercise.id ? null : skillNotes(step.nodeId).drill), [exercise.id, step.nodeId])
	const names = exercise.uses.map(nodeName)
	const sets = test ? 1 : step.sets
	const circuit = turnsOf(step).length > 1
	const skills = turnsOf(step).map((t) => nodeName(t.nodeId))
	return (
		<div className={`lb-prac-task${exercise.show ? '' : ' lb-prac-task--plain'}`}>
			{exercise.show && <Show show={exercise.show} />}
			<div>
				<h3>{circuit ? skills.join(', ') : nodeName(step.nodeId)}</h3>
				{!circuit && exercise.name && exercise.name !== nodeName(step.nodeId) && <h4>{exercise.name}</h4>}
				<p>{circuit ? `One set of each in turn, ${sets} ${sets === 1 ? 'round' : 'rounds'}.` : exercise.do || (counted ? '' : 'Do it once through.')}</p>
				{drill && (
					<ol className="lb-prac-drill">
						{drill.steps.map((s, i) => (
							<li key={i}>{s}</li>
						))}
					</ol>
				)}
				{names.length > 0 && <p className="lb-prac-dim">Also uses {names.join(', ')}</p>}
				{!counted && <div className="lb-prac-sets">
					{Array.from({ length: Math.max(sets, grades.length) }, (_, i) => (
						<i key={i} className={grades[i]} title={grades[i] ? GRADE_NAMES[grades[i]] : 'To do'}>
							{grades[i] === 'effortless' ? <Star size={12} fill="currentcolor" aria-hidden="true" /> : i + 1}
						</i>
					))}
					<span className="lb-prac-dim">{test ? (grades.length ? 'Tested' : 'One set, no warm-up') : grades.length > sets ? `${grades.length} sets` : `${grades.length} of ${sets} ${sets === 1 ? 'set' : 'sets'}`}</span>
				</div>}
				{!counted && !test && (
					<button type="button" className="lb-prac-link" title="Say how many went well instead of judging the whole set" onClick={() => countAs(step, exercise, { unit: 'reps' })}>
						Count reps
					</button>
				)}
				<button type="button" className="lb-prac-link" onClick={() => openSkill(step.nodeId)}>
					Open skill
				</button>
			</div>
		</div>
	)
}

function RankUp({ nodeId, rank, says, onDone }: { nodeId: string; rank: Rank; says: string; onDone: () => void }) {
	const root = useRef<HTMLDivElement>(null)
	const button = useRef<HTMLButtonElement>(null)
	useEffect(() => {
		button.current?.focus({ preventScroll: true })
		const el = root.current
		if (!el || isCalm()) return
		el.querySelector('svg')?.animate([{ transform: 'scale(.2) rotate(-20deg)' }, { transform: 'scale(1.15)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.4,.6,1)' })
		burst(el, el.clientWidth / 2, el.clientHeight / 2 - 40, 40, 190)
	}, [])
	return (
		<div ref={root} className="lb-prac-up" role="dialog" aria-label={`${nodeName(nodeId)} is ${RANKS[rank]}`} style={{ '--rank': RANK_COLOURS[rank] } as React.CSSProperties}>
			<Gem rank={rank} size={96} />
			<h3>
				{nodeName(nodeId)} is {RANKS[rank]}
			</h3>
			{says && <p>{says}</p>}
			<button ref={button} type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={onDone}>
				Go on
			</button>
		</div>
	)
}

/** Something known: said from memory, then judged against its source by whoever said it. */
function Recall({ nodeId, answer }: { nodeId: string; answer: 'fine' | 'shaky' | undefined }) {
	const part = useValue('lifeboard:practice-asks', () => (theoryPart()?.has(nodeId) ? theoryPart() : null), [nodeId])
	return (
		<div className="lb-prac-task lb-prac-task--plain">
			<div>
				<h3>{nodeName(nodeId)}</h3>
				{part && !answer ? (
					<part.Cards nodeId={nodeId} onDone={addRecall} />
				) : answer ? (
					<div className="lb-prac-actions">
						<p aria-live="polite">{answer === 'fine' ? 'Known.' : 'Not all of it.'}</p>
						<button type="button" className="lb-btn lb-btn--ghost" onClick={undo}>
							Undo
						</button>
					</div>
				) : (
					<>
						<p>Say it out loud or write it down, then check it against the source.</p>
						<div className="lb-prac-actions">
							<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={() => addRecall('fine')}>
								Knew it
							</button>
							<button type="button" className="lb-btn lb-prac-big" onClick={() => addRecall('shaky')}>
								Not quite
							</button>
						</div>
					</>
				)}
			</div>
		</div>
	)
}
