import { useValue } from '@lifeboard/canvas'
import { closeWindow, newRecordId, Select, type WindowParams } from '@lifeboard/node-kit'
import { Choice, dayOf, isDay, today } from '@lifeboard/practice'
import { useState } from 'react'
import { RESULT_WINDOW } from './ids'
import { LANGUAGE_LEVELS, pointsFor, readValue, sayTime, type Measure, type Need, type Sex } from './measures'
import { sayShare, zOfPoints } from './model'
import { personOn } from './standing'
import { attribute, attributes, currentView, editSettings, measure, measures, resultStore, settings, type Result } from './store'
import { sayAmong, sayLetter, sayPoints } from './words'

/** What a home scale says in one go. */
const SCALE = 'scale'
const FROM_SCALE = ['body-weight', 'body-fat', 'muscle-mass']

const SEXES: readonly (readonly [Sex, string])[] = [['male', 'Male'], ['female', 'Female']]
export const SexChoice = ({ value }: { value: Sex | '' }) => <Choice<Sex | ''> label="Sex" value={value} options={SEXES} onChange={(sex) => editSettings({ sex })} />

/** A number that is taken once it is left, so a half-typed one never counts. */
export function Typed({ label, value, unit, least, most, onDone }: { label: string; value: number | ''; unit: string; least: number; most: number; onDone: (value: number) => void }) {
	const [typed, setTyped] = useState(String(value))
	const done = () => {
		const n = Number(typed.replace(',', '.'))
		if (typed.trim() && n >= least && n <= most) onDone(n)
		else setTyped(String(value))
	}
	return (
		<span className="lb-char-typed">
			<input inputMode="decimal" aria-label={label} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && done()} />
			<small>{unit}</small>
		</span>
	)
}

/** Asks for what the results already here wait for. */
export function Needs({ needs }: { needs: readonly Need[] }) {
	const { sex, height } = useValue('lifeboard:character-needs', settings, [])
	if (!needs.length) return null
	return (
		<section className="lb-char-needs" aria-label="Needed to compare your results">
			<p>To compare your results, the page needs:</p>
			{needs.includes('sex') && (
				<div>
					<span>Your sex, for which table to use</span>
					<SexChoice value={sex} />
				</div>
			)}
			{needs.includes('height') && (
				<div>
					<span>Your height</span>
					<Typed label="Height" value={height || ''} unit="cm" least={100} most={260} onDone={(cm) => editSettings({ height: cm })} />
				</div>
			)}
			{needs.includes('weight') && (
				<div>
					<span>Your body weight</span>
					<Typed label="Body weight" value="" unit="kg" least={25} most={350} onDone={(value) => resultStore.put(newResult('body-weight', value))} />
				</div>
			)}
		</section>
	)
}

const newResult = (id: string, value: number, more: Partial<Result> = {}): Result => ({ id: newRecordId(), measure: id, day: today(), at: Date.now(), value, label: '', note: '', ...more })

/** What a result can be of, under the attribute it counts for in the view. */
function groups(): { name: string; measures: Measure[] }[] {
	const seen = new Set<string>()
	const inOrder = [...new Set([...currentView().groups.flatMap((g) => g.attributes), ...attributes().map((a) => a.id)])]
	const out = inOrder.flatMap((id) => {
		const a = attribute(id)
		const own = a ? [...a.measures, ...a.parts.flatMap((p) => p.measures)].filter((m) => !seen.has(m) && !!measure(m)) : []
		for (const m of own) seen.add(m)
		return own.length ? [{ name: a!.name, measures: own.map((m) => measure(m)!) }] : []
	})
	const rest = measures().filter((m) => !seen.has(m.id))
	return rest.length ? [...out, { name: 'Other', measures: rest }] : out
}

const written = (to: Measure | undefined, value: number): string => (to?.written === 'time' ? sayTime(value).replace(' s', '') : to?.written === 'level' ? (LANGUAGE_LEVELS[value - 1] ?? '') : String(value))

/** Adds a result, or corrects one. */
export default function ResultForm({ params }: { params: WindowParams }) {
	const old = useValue('lifeboard:character-old-result', () => resultStore.one(params.result ?? ''), [params.result])
	const offered = useValue('lifeboard:character-offered', groups, [])
	const [first] = params.attribute ? (offered.find((g) => g.name === attribute(params.attribute!)?.name)?.measures ?? []) : []
	const [id, setId] = useState(old?.measure ?? params.measure ?? first?.id ?? 'body-weight')
	const to = useValue('lifeboard:character-measure', () => measure(id), [id])
	const [value, setValue] = useState(old ? written(to, old.value) : '')
	const [scale, setScale] = useState<Record<string, string>>({})
	const [reps, setReps] = useState(String(old?.reps ?? 1))
	const [label, setLabel] = useState(old?.label ?? '')
	const [day, setDay] = useState(old?.day ?? today())
	const [note, setNote] = useState(old?.note ?? '')
	const goodDay = isDay(day) && day <= dayOf()

	const made = ((): Result[] => {
		const more = { day, note: note.trim(), ...(old ? { id: old.id, at: old.at, ...(old.by ? { by: old.by } : {}) } : {}) }
		if (id === SCALE) return FROM_SCALE.flatMap((m) => (Number.isNaN(readValue(measure(m)!, scale[m] ?? '')) ? [] : [newResult(m, readValue(measure(m)!, scale[m]!), more)]))
		const n = to ? readValue(to, value) : NaN
		const did = to?.reps ? Math.round(Number(reps)) : 1
		if (!to || Number.isNaN(n) || !(did >= 1 && did <= 100) || (to.named && !label.trim())) return []
		return [newResult(to.id, n, { ...more, ...(did > 1 ? { reps: did } : {}), label: to.named ? label.trim() : '' })]
	})()
	const wrong = id === SCALE ? FROM_SCALE.some((m) => scale[m]?.trim() && Number.isNaN(readValue(measure(m)!, scale[m]))) : !!value.trim() && !!to && Number.isNaN(readValue(to, value))

	const { needs, points } = useValue(
		'lifeboard:character-preview',
		() => {
			const person = personOn(goodDay ? day : today())
			const [one] = id !== SCALE && to ? made : []
			return { needs: to ? to.needs.filter((n) => !person[n]) : [], points: one && to ? pointsFor(to, one, person) : null }
		},
		[id, to, day, goodDay, JSON.stringify(made.map(({ id: _, at: __, ...r }) => r))]
	)
	const unit = to?.written === 'time' ? 'm:ss' : to?.unit

	return (
		<form
			className="lb-prac lb-prac-skill lb-char-form"
			onSubmit={(e) => {
				e.preventDefault()
				if (!made.length || !goodDay || wrong) return
				resultStore.put(...made)
				closeWindow(RESULT_WINDOW)
			}}
		>
			<div className="lb-prac-form">
				<div>
					<span className="lb-prac-label">What it is a result of</span>
					<Select
						aria-label="What it is a result of"
						value={id}
						disabled={!!old}
						onChange={(next) => {
							setId(next)
							setValue('')
						}}
					>
						{!old && <option value={SCALE}>From your scale: weight, fat and muscle</option>}
						{offered.map((g) => (
							<optgroup key={g.name} label={g.name}>
								{g.measures.map((m) => (
									<option key={m.id} value={m.id}>
										{m.name}
									</option>
								))}
							</optgroup>
						))}
					</Select>
				</div>
				{id === SCALE &&
					FROM_SCALE.map((m) => (
						<label key={m}>
							{measure(m)!.name}, {measure(m)!.unit}
							<input inputMode="decimal" value={scale[m] ?? ''} onChange={(e) => setScale({ ...scale, [m]: e.target.value })} />
						</label>
					))}
				{to?.named && (
					<label>
						{to.named}
						<input value={label} onChange={(e) => setLabel(e.target.value)} />
					</label>
				)}
				{to?.written === 'level' ? (
					<div>
						<span className="lb-prac-label">Level</span>
						<Choice label="Level" value={value} options={LANGUAGE_LEVELS.map((l) => [l, l] as const)} onChange={setValue} />
					</div>
				) : (
					to && (
						<div className={to.reps ? 'lb-prac-form__two' : undefined}>
							<label>
								{to.reps ? (to.hung ? 'Added weight, kg' : 'Weight, kg') : `Result${unit ? `, ${unit}` : ''}`}
								<input autoFocus inputMode={to.written === 'time' ? 'text' : 'decimal'} placeholder={to.written === 'time' ? '25:30' : undefined} value={value} onChange={(e) => setValue(e.target.value)} />
							</label>
							{to.reps && (
								<label>
									Reps
									<input inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} />
								</label>
							)}
						</div>
					)
				)}
				{wrong && <p className="lb-prac-problem">{to?.written === 'time' ? 'Write the time as 25:30 or 1:45:00.' : 'That can’t be right. Check the number and its unit.'}</p>}
				{to?.note && <p className="lb-prac-dim">{to.note}</p>}
				<label>
					Day
					<input type="date" max={dayOf()} value={day} onChange={(e) => setDay(e.target.value)} />
				</label>
				<label>
					Note
					<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
				</label>
			</div>
			<Needs needs={needs} />
			{points !== null && (
				<p className="lb-char-preview" role="status">
					<b className="lb-char-big">{sayLetter(points)}</b>
					<span>
						{sayPoints(points)}
						{to?.among && <>. Better than {sayShare(zOfPoints(points))}% of {sayAmong(to.among)}.</>}
					</span>
				</p>
			)}
			<div className="lb-prac-actions">
				{old && (
					<button
						type="button"
						className="lb-btn"
						onClick={() => {
							resultStore.remove(old.id)
							closeWindow(RESULT_WINDOW)
						}}
					>
						Delete
					</button>
				)}
				<span className="lb-prac-grow" />
				<button type="submit" className="lb-btn lb-btn--primary" disabled={!made.length || !goodDay || wrong}>
					Save
				</button>
			</div>
		</form>
	)
}
