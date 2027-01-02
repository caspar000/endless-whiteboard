import { useValue } from '@lifeboard/canvas'
import { Select } from '@lifeboard/node-kit'
import { Check, Plus, Star, Undo2, X } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { countAs, missedOf, sayAim, sayDone, slotsOf, type Slot } from './counting'
import { turnsOf } from './exercises'
import { NumberField, LEAST_VALUE, stepIn, stepOfValue } from './NumberField'
import { Answers, Choice, RepCounts, SkillMark } from './parts'
import { GRADE_NAMES, GRADES, sayReps, tally, type Grade, type SetResult } from './rules'
import { addSet, countRep, countSet, editStep, endSet, getSession, goToStep, moreSets, openSkill, placeIn, resultOf, undo, type Done, type Session } from './session'
import { nodeName } from './skills'
import type { Step } from './store'

/** Told of each set or rep as it is logged, so it can be seen and heard. `rep` is how a single one went. */
export type Kept = (kept: { nodeId: string; result: SetResult | undefined; from: HTMLElement | null; whole: boolean; rep?: Grade }) => void

const ROUND = { normal: '', warmup: 'Warm-up', max: 'Max' }

/** How a step is counted: whole, set by set or rep by rep. */
export function Ways({ step, slot }: { step: Step; slot: Slot }) {
	return (
		<Choice
			label="How to log it"
			value={!slot.exercise.count ? 'whole' : step.each ? 'rep' : 'set'}
			options={[
				['set', 'Each set'],
				['rep', 'Each rep'],
				['whole', 'Whole piece'],
			]}
			onChange={(way) => {
				const turn = turnsOf(step)[slot.turn]!
				if (way === 'whole') countAs(turn, slot.exercise, { unit: '' })
				else if (!slot.exercise.count) countAs(turn, slot.exercise, { unit: 'reps' })
				editStep(({ each: _, ...s }) => (way === 'rep' ? { ...s, each: true } : s))
			}}
		/>
	)
}

/** The sets of a step that is counted or done in turns, and the one being done now. */
export function Sets({ session, step, onKept }: { session: Session; step: Step; onKept: Kept }) {
	const rounds = useValue('lifeboard:practice-slots', () => slotsOf(session, session.at), [session])
	/** One done already, opened again to correct it. */
	const [edited, setEdited] = useState<string>('')
	const next = placeIn(session, session.at)
	const all = rounds.flat()
	const tested = !!session.check && all.some((s) => s.done && !s.done.open)
	const now = all.find((s) => keyOf(s) === edited) ?? (tested ? undefined : all.find((s) => s.set === next.set && s.turn === next.turn))
	const circuit = turnsOf(step).length > 1
	const last = session.done.filter((d) => d.step === session.at && !d.open && d.item.count && !d.item.warmup).at(-1)
	const lastSlot = last && all.find((s) => s.done === last)

	return (
		<div className="lb-prac-rounds">
			<table className={circuit ? 'lb-prac-circuit' : undefined}>
				<thead>
					<tr>
						{circuit && <th scope="col">In turn</th>}
						{rounds.map((slots, set) => (
							<th key={set} scope="col">
								{ROUND[slots[0]!.kind] || `${circuit ? 'Round' : 'Set'} ${set + 1}`}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{turnsOf(step).map((turn, i) => (
						<tr key={`${turn.nodeId} ${turn.exercise} ${i}`}>
							{circuit && (
								<th scope="row">
									<button type="button" onClick={() => openSkill(turn.nodeId)}>
										<SkillMark nodeId={turn.nodeId} size={22} /> {rounds[0]![i]!.exercise.name || nodeName(turn.nodeId)}
									</button>
								</th>
							)}
							{rounds.map((slots) => (
								<td key={slots[i]!.set}>
									<Cell slot={slots[i]!} now={slots[i] === now} onEdit={() => setEdited(keyOf(slots[i]!))} />
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			{lastSlot && !edited && last!.item.grade === 'clean' && !last!.item.count!.reps && (
				<p className="lb-prac-felt">
					<button type="button" className="lb-btn lb-btn--icon" onClick={(e) => onKept({ nodeId: lastSlot.exercise.skill, result: sayEffortless(session, lastSlot), from: e.currentTarget, whole: true })}>
						<Star size={14} aria-hidden="true" /> That one felt effortless
					</button>
					<span className="lb-prac-dim">Right, and without thinking about it</span>
				</p>
			)}
			{now ? (
				<Now
					key={`${keyOf(now)} ${step.each ? 'rep' : 'set'} ${now.exercise.count?.unit ?? ''}`}
					slot={now}
					step={step}
					circuit={circuit}
					editing={!!edited}
					onKept={(kept) => {
						if (kept.whole) setEdited('')
						onKept(kept)
					}}
					onLeave={() => setEdited('')}
				/>
			) : tested ? (
				<p className="lb-prac-dim">Tested.</p>
			) : (
				<div className="lb-prac-actions">
					<span>
						All {step.sets} {circuit ? (step.sets === 1 ? 'round' : 'rounds') : step.sets === 1 ? 'set' : 'sets'} done.
					</span>
					<button type="button" className="lb-btn lb-btn--icon" onClick={() => moreSets(1)}>
						<Plus size={14} aria-hidden="true" /> {circuit ? 'One more round' : 'One more set'}
					</button>
				</div>
			)}
		</div>
	)
}

const keyOf = (s: Pick<Slot, 'step' | 'set' | 'turn'>): string => `${s.step}.${s.set}.${s.turn}`

/** The same set, said to have been done without thinking. */
function sayEffortless(session: Session, { set, turn, done }: Slot): SetResult | undefined {
	const { count, values, grade } = done!.item
	return count && countSet({ set, turn }, { did: count.did, missed: count.missed, effortless: grade !== 'effortless', values })
}

function Cell({ slot, now, onEdit }: { slot: Slot; now: boolean; onEdit: () => void }) {
	const { done, last, exercise } = slot
	const grade = done && !done.open ? done.item.grade : undefined
	return (
		<button type="button" className={`lb-prac-cell${grade ? ` ${done!.item.warmup ? 'warmup' : grade}` : ''}`} aria-current={now ? 'step' : undefined} disabled={!grade || !done?.item.count} title={grade ? 'Correct this set' : undefined} onClick={onEdit}>
			<b>{done?.item.count ? sayDone(done.item, exercise) : grade ? GRADE_NAMES[grade] : sayAim(slot)}</b>
			<small>{grade ? (done!.item.warmup ? 'Warm-up' : done!.item.count ? GRADE_NAMES[grade] : 'Whole piece') : now ? 'Now' : last?.count ? `Last ${sayDone(last, exercise)}` : last?.grade ? `Last ${GRADE_NAMES[last.grade]}` : 'To do'}</small>
		</button>
	)
}

/** The set being done: its numbers to fill in, or the four answers, for each rep or for a whole piece. */
function Now({ slot, step, circuit, editing, onKept, onLeave }: { slot: Slot; step: Step; circuit: boolean; editing: boolean; onKept: Kept; onLeave: () => void }) {
	const { exercise, aim, done, set, turn, kind } = slot
	const { count } = exercise
	const [did, setDid] = useState(slot.did)
	const [values, setValues] = useState(slot.values)
	const byRep = !!step.each && !editing && count?.unit === 'reps'
	const reps = done?.item.count?.reps ?? ''
	/** Reps judged already, being corrected. */
	const [judged, setJudged] = useState(byRep ? '' : reps)
	const nodeId = exercise.skill
	const root = useRef<HTMLElement>(null)

	const log = useCallback(
		(from: HTMLElement | null) => {
			const grade = done?.item.grade
			onKept({ nodeId, result: countSet({ set, turn }, reps ? { ...tally(judged), values } : { did, missed: missedOf(did, slot), values, effortless: grade === 'effortless' }), from, whole: true })
		},
		[nodeId, did, reps, judged, values, set, turn, slot, done, onKept]
	)
	const answer = useCallback(
		(grade: Grade, from: HTMLElement | null) => {
			if (!byRep) return onKept({ nodeId, result: addSet(grade, { set, turn }), from, whole: true })
			const result = countRep({ set, turn }, grade, values)
			const s = getSession()
			onKept({ nodeId, result, from, rep: grade, whole: !s?.done.some((d) => d.step === s.at && d.set === set && d.turn === turn && d.open) })
		},
		[byRep, nodeId, set, turn, values, onKept]
	)
	// The next set may be below the fold.
	useLayoutEffect(() => {
		// Chrome's returns a promise, which React would take for a clean-up.
		void root.current?.scrollIntoView({ block: 'nearest' })
	}, [])
	useLayoutEffect(() => {
		const frame = root.current?.closest<HTMLElement>('.lb-window')
		const onKey = (e: KeyboardEvent) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return
			const grade = byRep || !count ? GRADES[Number(e.key) - 1] : undefined
			if (e.target instanceof HTMLElement && e.target.closest(`input, textarea, select${grade ? '' : ', button, a, summary'}`)) return
			if (!grade && (byRep || !count || e.key !== 'Enter')) return
			e.preventDefault()
			if (grade) answer(grade, null)
			else log(null)
		}
		frame?.addEventListener('keydown', onKey)
		return () => frame?.removeEventListener('keydown', onKey)
	}, [byRep, count, log, answer])

	return (
		<section ref={root} className="lb-prac-now" aria-label="The set you are on">
			<header>
				<div>
					<span className="lb-prac-label">{[kind === 'warmup' ? 'Warm-up, earns no XP' : `${circuit ? 'Round' : 'Set'} ${set + 1}`, kind === 'max' && 'as many as you can'].filter(Boolean).join(', ')}</span>
					{circuit && <h4>{exercise.name || nodeName(exercise.skill)}</h4>}
					{circuit && exercise.do && <p className="lb-prac-dim">{exercise.do}</p>}
				</div>
				{!editing && <Ways step={step} slot={slot} />}
			</header>
			{!count ? (
				<Answers label="How did it go?" results={exercise.results} keys onAnswer={answer} />
			) : (
				<>
					{byRep && (
						<>
							<div className="lb-prac-pips" role="img" aria-label={sayReps(reps) || 'No reps yet'}>
								{Array.from({ length: Math.min(60, Math.max(kind === 'max' ? 0 : aim, reps.length + (kind === 'max' ? 1 : 0))) }, (_, i) => {
									const grade = GRADES[Number(reps[i])]
									return (
										<i key={i} className={grade ?? (i === reps.length ? 'cur' : undefined)} title={grade && GRADE_NAMES[grade]}>
											{grade === 'missed' ? <X size={11} aria-hidden="true" /> : grade === 'effortless' ? <Star size={12} fill="currentcolor" aria-hidden="true" /> : i + 1}
										</i>
									)
								})}
							</div>
							<Answers label="How did that rep go?" results={exercise.results} keys onAnswer={answer} />
						</>
					)}
					<div className="lb-prac-now__fields">
						{!byRep && reps && <RepCounts reps={judged} onChange={setJudged} />}
						{!byRep && !reps && (
							<div>
								<span className="lb-prac-label">
									{count.unit === 'reps' ? 'Good reps' : count.unit === 'seconds' ? 'Seconds' : 'Metres'}
									{kind !== 'max' && ` of ${aim}`}
								</span>
								<NumberField label={count.unit === 'reps' ? 'good reps' : count.unit} value={did} step={stepIn(count.unit)} onChange={setDid} />
							</div>
						)}
						{exercise.values.map(({ name, unit }) => (
							<div key={name}>
								<span className="lb-prac-label">{[name[0]!.toUpperCase() + name.slice(1), unit].filter(Boolean).join(', ')}</span>
								<NumberField label={name} value={values[name] ?? 0} least={LEAST_VALUE} step={stepOfValue(unit)} onChange={(v) => setValues({ ...values, [name]: v })} />
							</div>
						))}
						<span className="lb-prac-grow" />
						{editing && (
							<button type="button" className="lb-btn lb-btn--ghost" onClick={onLeave}>
								Cancel
							</button>
						)}
						{byRep ? (
							<>
								<button type="button" className="lb-btn lb-btn--icon" disabled={!reps} onClick={undo}>
									<Undo2 size={14} aria-hidden="true" /> Undo rep
								</button>
								<button
									type="button"
									className="lb-btn"
									disabled={!reps}
									onClick={(e) => {
										endSet({ set, turn })
										const s = getSession()
										const ended = s?.done.find((d: Done) => d.step === s.at && d.set === set && d.turn === turn)
										onKept({ nodeId, result: s && ended ? resultOf(s, ended) : undefined, from: e.currentTarget, whole: true })
									}}
								>
									End set here
								</button>
							</>
						) : (
							<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={(e) => log(e.currentTarget)}>
								{editing ? 'Save' : 'Log set'}
							</button>
						)}
					</div>
				</>
			)}
		</section>
	)
}

/** Every step at once, each set a row to fill in and tick. */
export function SetList({ session, onKept, onOpen }: { session: Session; onKept: Kept; onOpen: (step: number) => void }) {
	return (
		<div className="lb-prac-list">
			{session.steps.map((step, at) => (
				<section key={at} aria-current={at === session.at ? 'step' : undefined}>
					{step.kind === 'sets' ? <ListStep session={session} at={at} step={step} onKept={onKept} /> : null}
					<div className="lb-prac-actions">
						{step.kind === 'sets' && (
							<button
								type="button"
								className="lb-btn lb-btn--icon"
								onClick={() => {
									goToStep(at)
									moreSets(1)
								}}
							>
								<Plus size={14} aria-hidden="true" /> {step.with?.length ? 'Add a round' : 'Add a set'}
							</button>
						)}
						<button type="button" className="lb-prac-link" onClick={() => onOpen(at)}>
							{step.kind === 'sets' ? 'What to do' : `${nodeName(step.nodeId)}, from memory`}
						</button>
					</div>
				</section>
			))}
		</div>
	)
}

function ListStep({ session, at, step, onKept }: { session: Session; at: number; step: Step; onKept: Kept }) {
	const rounds = useValue('lifeboard:practice-list-slots', () => slotsOf(session, at), [session, at])
	return turnsOf(step).map((turn, i) => {
		const slots = rounds.map((r) => r[i]!)
		const { exercise } = slots[0]!
		return (
			<div key={i}>
				<h4>
					<SkillMark nodeId={turn.nodeId} size={22} /> {nodeName(turn.nodeId)}
					{exercise.name && exercise.name !== nodeName(turn.nodeId) && <span className="lb-prac-dim">{exercise.name}</span>}
				</h4>
				<table>
					<thead>
						<tr>
							<th scope="col">Set</th>
							<th scope="col">Last time</th>
							{exercise.values.map((v) => (
								<th key={v.name} scope="col">
									{v.unit || v.name}
								</th>
							))}
							<th scope="col">{exercise.count ? { reps: 'Reps', seconds: 'Seconds', metres: 'Metres' }[exercise.count.unit] : 'How it went'}</th>
							<th scope="col">
								<span className="lb-prac-sr">Done</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{slots.map((slot) => (
							<ListRow key={`${keyOf(slot)} ${slot.exercise.count?.unit ?? ''}`} slot={slot} onKept={onKept} />
						))}
					</tbody>
				</table>
			</div>
		)
	})
}

function ListRow({ slot, onKept }: { slot: Slot; onKept: Kept }) {
	const { exercise, done, last, set, turn, kind, aim } = slot
	const [did, setDid] = useState(slot.did)
	const [values, setValues] = useState<Record<string, number>>({})
	const all = { ...slot.values, ...values }
	const grade = done && !done.open ? done.item.grade : undefined
	const reps = done?.item.count?.reps
	const log = (from: HTMLElement | null, effortless: boolean, now = did, with_ = all) => {
		if (getSession()?.at !== slot.step) goToStep(slot.step)
		onKept({ nodeId: exercise.skill, result: countSet({ set, turn }, reps ? { ...tally(reps), values: with_ } : { did: now, missed: missedOf(now, slot), values: with_, effortless }), from, whole: true })
	}
	const change = (now: number, with_: Record<string, number>) => {
		setDid(now)
		setValues(with_)
		// One that is done is corrected as it is changed.
		if (grade) log(null, grade === 'effortless', now, { ...slot.values, ...with_ })
	}
	return (
		<tr className={grade ? 'done' : undefined}>
			<td>{ROUND[kind] || set + 1}</td>
			<td className="lb-prac-dim">{last?.count ? sayDone(last, exercise) : last?.grade ? GRADE_NAMES[last.grade] : ''}</td>
			{exercise.values.map(({ name, unit }) => (
				<td key={name}>
					<NumberField label={`${name} of set ${set + 1}`} value={all[name] ?? 0} least={LEAST_VALUE} step={stepOfValue(unit)} onChange={(v) => change(did, { ...values, [name]: v })} />
				</td>
			))}
			<td>
				{reps ? (
					<span title={sayReps(reps)}>{sayDone({ count: done.item.count! }, exercise)}</span>
				) : exercise.count ? (
					<>
						<NumberField label={`${exercise.count.unit} of set ${set + 1}`} value={did} step={stepIn(exercise.count.unit)} onChange={(v) => change(v, values)} /> {kind !== 'max' && <span className="lb-prac-dim">of {aim}</span>}
					</>
				) : (
					<Select
						className="lb-prac-field"
						aria-label={`How set ${set + 1} went`}
						value={grade ?? ''}
						onChange={(went) => {
							const chosen = GRADES.find((g) => g === went)
							if (!chosen) return
							if (getSession()?.at !== slot.step) goToStep(slot.step)
							onKept({ nodeId: exercise.skill, result: addSet(chosen, { set, turn }), from: null, whole: true })
						}}
					>
						<option value="">To do</option>
						{GRADES.map((g) => (
							<option key={g} value={g}>
								{GRADE_NAMES[g]}
							</option>
						))}
					</Select>
				)}
			</td>
			<td>
				{exercise.count && (
					<span className="lb-prac-list__ticks">
						{(grade === 'clean' || grade === 'effortless') && !reps && !done!.item.warmup && (
							<button type="button" aria-label={`Set ${set + 1} felt effortless`} aria-pressed={grade === 'effortless'} title="Felt effortless" onClick={(e) => log(e.currentTarget, grade !== 'effortless')}>
								<Star size={15} fill={grade === 'effortless' ? 'currentcolor' : 'none'} aria-hidden="true" />
							</button>
						)}
						<button
							type="button"
							aria-label={`Set ${set + 1} done`}
							aria-pressed={!!grade}
							title={grade ? `${GRADE_NAMES[grade]}. Press to take it back` : 'Done'}
							onClick={(e) => {
								if (!grade) return log(e.currentTarget, false)
								if (getSession()?.at !== slot.step) goToStep(slot.step)
								countSet({ set, turn }, { did: 0, missed: 0 })
							}}
						>
							<Check size={16} aria-hidden="true" />
						</button>
					</span>
				)}
			</td>
		</tr>
	)
}
