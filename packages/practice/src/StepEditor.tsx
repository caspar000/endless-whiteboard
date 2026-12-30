import { useValue } from '@lifeboard/canvas'
import { Select } from '@lifeboard/node-kit'
import type { SetKind } from '@lifeboard/skill-tree'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { countAs, UNIT_NAMES } from './counting'
import { aimOf, exerciseFor, exercisesIn, exercisesOf, kindOf, planOf, plainSet, turnsOf, withPlan } from './exercises'
import { LEAST_VALUE, NumberField, stepIn, stepOfValue } from './NumberField'
import { Choice, IconButton, Remove, SkillMark, SkillPicker } from './parts'
import { readValue } from './routineYaml'
import { nodeName, skillInfo } from './skills'
import type { PlanSet, Step } from './store'

const KINDS = { normal: 'Normal', warmup: 'Warm-up', max: 'Max' } as const

/** Every set of one step: what is counted, how many, what else to fill in, and what is done in turn with it. */
export function StepEditor({ step, roots, onChange }: { step: Step; roots: string; onChange: (step: Step) => void }) {
	const exercises = useValue('lifeboard:practice-editor', () => exercisesIn(step), [step])
	const plan = planOf(step)
	const turns = turnsOf(step)
	const circuit = turns.length > 1
	const setPlan = (next: PlanSet[]) => onChange({ ...withPlan(step, next), minutes: Math.max(1, Math.round((step.minutes * next.length) / plan.length)) })
	const change = (at: number, patch: Partial<PlanSet>) => setPlan(plan.map((s, i) => (i === at ? { ...s, ...patch } : s)))
	/** A max set is as many as you can of the first exercise; the others keep their number until you say otherwise. */
	const changeKind = (i: number, kind: SetKind) => change(i, { kind, of: kind === 'max' ? exercises.map((e, turn) => (turn ? aimOf(e, plan[i]!.of[turn] ?? 0) : 0)) : plan[i]!.of })
	const at = <T,>(all: readonly T[], turn: number, value: T): T[] => turns.map((_, i) => (i === turn ? value : all[i]!))
	const dropTurn = (turn: number) => {
		const rest = (step.with ?? []).filter((_, i) => i !== turn - 1)
		const { with: _, ...own } = step
		const shorter = plan.map((s) => ({ ...s, of: s.of.filter((_, i) => i !== turn), values: s.values.filter((_, i) => i !== turn) }))
		onChange(withPlan({ ...own, ...(rest.length ? { with: rest } : {}) }, shorter))
	}
	return (
		<div className="lb-prac-editor">
			<div className="lb-prac-editor__sets">
				<table>
					<thead>
						<tr>
							<th scope="col">{circuit ? 'Round' : 'Set'}</th>
							<th scope="col">Kind</th>
							{exercises.flatMap((exercise, turn) => [
								<th key={turn} scope="col">
									{circuit && `${exercise.name || nodeName(exercise.skill)}, `}
									{exercise.count ? UNIT_NAMES[exercise.count.unit].toLowerCase() : 'whole'}
								</th>,
								...(exercise.count ? exercise.values : []).map((v) => (
									<th key={`${turn} ${v.name}`} scope="col">
										{v.unit || v.name}
									</th>
								)),
							])}
							<th />
						</tr>
					</thead>
					<tbody>
						{plan.map((set, i) => (
							<tr key={i}>
								<td>{i + 1}</td>
								<td>
									<Select className="lb-prac-field" aria-label={`Kind of set ${i + 1}`} value={set.kind} onChange={(kind) => changeKind(i, (Object.keys(KINDS) as SetKind[]).find((k) => k === kind) ?? 'normal')}>
										{Object.entries(KINDS).map(([kind, name]) => (
											<option key={kind} value={kind}>
												{name}
											</option>
										))}
									</Select>
								</td>
								{exercises.flatMap((exercise, turn) => [
									<td key={turn}>{!exercise.count ? <span className="lb-prac-dim">1</span> : kindOf(set, turn) === 'max' ? <button type="button" className="lb-prac-link" title="Press to give it a number" onClick={() => change(i, { of: at(set.of, turn, exercise.count!.of) })}>As many as you can</button> : <NumberField label={`${exercise.count.unit} of set ${i + 1}`} value={aimOf(exercise, set.of[turn] ?? 0)} least={1} step={stepIn(exercise.count.unit)} onChange={(of) => change(i, { of: at(set.of, turn, of === exercise.count!.of && set.kind !== 'max' ? 0 : of) })} />}</td>,
									...(exercise.count ? exercise.values : []).map(({ name, unit }) => (
										<td key={`${turn} ${name}`}>
											<Planned label={`${name} of set ${i + 1}`} unit={unit} value={set.values[turn]?.[name]} onChange={(value) => {
												const { [name]: _, ...rest } = set.values[turn] ?? {}
												change(i, { values: at(set.values, turn, value === undefined ? rest : { ...rest, [name]: value }) })
											}} />
										</td>
									)),
								])}
								<td>
									<Remove label={`Leave out set ${i + 1}`} onClick={() => plan.length > 1 && setPlan(plan.filter((_, n) => n !== i))} />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<div className="lb-prac-plan__add">
				<button type="button" className="lb-btn lb-btn--icon" onClick={() => setPlan([...plan, plan.at(-1) ?? plainSet(step)])}>
					<Plus size={14} aria-hidden="true" /> {circuit ? 'Add a round' : 'Add a set'}
				</button>
				<SkillPicker label="Add an exercise in turn" roots={roots} onPick={(id) => skillInfo(id)?.type === 'physical' && onChange({ ...withPlan({ ...step, with: [...(step.with ?? []), { nodeId: id, exercise: exercisesOf(id)[0]?.id ?? '' }] }, plan.map((s) => ({ ...s, of: [...s.of, 0], values: [...s.values, {}] }))), minutes: Math.max(step.minutes, Math.round(step.minutes + exerciseFor({ nodeId: id, exercise: exercisesOf(id)[0]?.id ?? '', sets: 1, minutes: 1 }).minutes * plan.length)) })} />
			</div>
			<div className="lb-prac-editor__row">
				<div>
					<span className="lb-prac-label">Log it</span>
					<Choice
						label="How to log it"
						value={step.each ? 'rep' : 'set'}
						options={[
							['set', 'Each set'],
							['rep', 'Each rep'],
						]}
						onChange={(way) => {
							const { each: _, ...rest } = step
							onChange(way === 'rep' ? { ...rest, each: true } : rest)
						}}
					/>
				</div>
				<div>
					<span className="lb-prac-label">Rest after a {circuit ? 'round' : 'set'}, seconds</span>
					<NumberField
						label="rest in seconds"
						value={step.rest ?? 0}
						step={15}
						onChange={(rest) => {
							const { rest: _, ...others } = step
							onChange(rest ? { ...others, rest: Math.round(rest) } : others)
						}}
					/>
				</div>
			</div>
			{exercises.map((exercise, turn) => {
				const own = turns[turn]!
				const others = exercisesOf(own.nodeId)
				return (
					<section key={`${own.nodeId} ${turn}`}>
						{circuit && (
							<div className="lb-prac-title">
								<h4>
									<SkillMark nodeId={own.nodeId} size={20} /> {nodeName(own.nodeId)}
								</h4>
								{turn > 0 && <Remove label={`Take ${nodeName(own.nodeId)} out of the circuit`} onClick={() => dropTurn(turn)} />}
							</div>
						)}
						{turn > 0 && others.length > 1 && (
							<Select className="lb-prac-field" aria-label="Which exercise" value={own.exercise} onChange={(exercise) => onChange({ ...step, with: step.with!.map((t, i) => (i === turn - 1 ? { ...t, exercise } : t)) })}>
								{others.map((o) => (
									<option key={o.id} value={o.id}>
										{o.name}
									</option>
								))}
							</Select>
						)}
						<div className="lb-prac-editor__row">
							<div>
								<span className="lb-prac-label">Counted in</span>
								<Choice label="Counted in" value={exercise.count?.unit ?? ''} options={[...Object.entries(UNIT_NAMES).map(([unit, name]) => [unit as keyof typeof UNIT_NAMES, name] as const), ['' as const, 'Whole piece'] as const]} onChange={(unit) => countAs(own, exercise, { unit })} />
							</div>
							{exercise.count && (
								<div>
									<span className="lb-prac-label">A normal set</span>
									<NumberField label="in a normal set" value={exercise.count.of} least={1} step={stepIn(exercise.count.unit)} onChange={(of) => countAs(own, exercise, { of })} />
								</div>
							)}
							{exercise.count && <Records values={exercise.values} onChange={(values) => countAs(own, exercise, { values })} />}
						</div>
					</section>
				)
			})}
			<p className="lb-prac-dim">How an exercise is counted holds wherever you practise it. A normal set is what its XP is worked out by.</p>
		</div>
	)
}

/** A value a set starts with. Without one it starts where the last time ended. */
function Planned({ label, unit, value, onChange }: { label: string; unit: string; value: number | undefined; onChange: (value: number | undefined) => void }) {
	if (value === undefined) {
		return (
			<button type="button" className="lb-prac-link" title="Starts as it was last time. Press to set it" onClick={() => onChange(0)}>
				Last time’s
			</button>
		)
	}
	return (
		<span className="lb-prac-editor__value">
			<NumberField label={label} value={value} least={LEAST_VALUE} step={stepOfValue(unit)} onChange={onChange} />
			<IconButton label={`${label} as last time`} onClick={() => onChange(undefined)}>
				<X size={13} aria-hidden="true" />
			</IconButton>
		</span>
	)
}

/** What else is filled in with each set. */
function Records({ values, onChange }: { values: readonly { name: string; unit: string }[]; onChange: (values: { name: string; unit: string }[]) => void }) {
	const [adding, setAdding] = useState<string | null>(null)
	const add = (said: string) => {
		const value = readValue(said.toLowerCase())
		setAdding(null)
		if (value.name && !values.some((v) => v.name === value.name)) onChange([...values, value])
	}
	return (
		<div>
			<span className="lb-prac-label">Also fill in</span>
			<div className="lb-prac-editor__values">
				{values.map((v) => (
					<span key={v.name} className="lb-prac-editor__chip">
						{[v.name, v.unit].filter(Boolean).join(', ')}
						<Remove label={`Stop filling in ${v.name}`} onClick={() => onChange(values.filter((x) => x.name !== v.name))} />
					</span>
				))}
				{adding === null ? (
					<>
						{!values.some((v) => v.name === 'weight') && (
							<button type="button" className="lb-btn" onClick={() => add('weight kg')}>
								Weight, kg
							</button>
						)}
						<button type="button" className="lb-btn lb-btn--icon" onClick={() => setAdding('')}>
							<Plus size={13} aria-hidden="true" /> Other
						</button>
					</>
				) : (
					<form
						onSubmit={(e) => {
							e.preventDefault()
							add(adding)
						}}
					>
						<input autoFocus aria-label="A name and its unit" placeholder="height cm" value={adding} onChange={(e) => setAdding(e.target.value)} onBlur={() => add(adding)} />
					</form>
				)}
			</div>
		</div>
	)
}
