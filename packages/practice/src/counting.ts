import type { CountUnit, ExerciseValue, SetKind } from '@lifeboard/skill-tree'
import { aimOf, countKey, exercisesIn, kindOf, lastTime, planOf, plainSet, turnsOf, type Counting } from './exercises'
import { doneAt, type Done, type Session } from './session'
import type { Counted, LogItem } from './rules'
import { practiceCounts, type Step, type Turn } from './store'

/** One exercise of one set, with everything needed to fill it in. */
export interface Slot {
	step: number
	set: number
	turn: number
	exercise: Counting
	kind: SetKind
	/** How many it asks for, 0 for a whole piece. */
	aim: number
	done: Done | undefined
	/** The same set the last time. */
	last: LogItem | undefined
	/** What it starts at. */
	did: number
	values: Record<string, number>
}

/** The sets of a step, each with its exercises in turn, and any done beyond the plan. */
export function slotsOf(s: Session, at: number): Slot[][] {
	const step = s.steps[at]!
	const plan = planOf(step)
	const exercises = exercisesIn(step)
	const before = turnsOf(step).map((turn) => lastTime(turn, s.entryId)?.items ?? [])
	const sets = Math.max(plan.length, ...s.done.filter((d) => d.step === at).map((d) => d.set + 1))
	return Array.from({ length: sets }, (_, set) =>
		exercises.map((exercise, turn): Slot => {
			const planned = plan[set] ?? plainSet(step)
			const done = doneAt(s, at, set, turn)
			const last = before[turn]![set]
			const aim = aimOf(exercise, planned.of[turn] ?? 0)
			const kind = kindOf(planned, turn)
			// What the routine says, then the set before, then the last time. Nobody lifts what they warmed up with.
			const near = Array.from({ length: set }, (_, i) => doneAt(s, at, set - 1 - i, turn)?.item).find((item) => item?.values && !!item.warmup === (kind === 'warmup'))?.values ?? last?.values ?? before[turn]!.at(-1)?.values ?? {}
			const values = Object.fromEntries(exercise.values.map(({ name }) => [name, planned.values[turn]?.[name] ?? near[name] ?? 0]))
			return { step: at, set, turn, exercise, kind, aim, done, last, did: done?.item.count?.did ?? (kind === 'max' ? (last?.count?.did ?? aim) : aim), values: { ...values, ...done?.item.values } }
		})
	)
}

/** Of so many good ones in a set that asked for `aim`, how many are missing. */
export const missedOf = (did: number, { aim, kind }: Pick<Slot, 'aim' | 'kind'>): number => (kind === 'max' ? 0 : Math.max(0, aim - did))

const SHORT: Record<CountUnit, string> = { reps: '', seconds: ' s', metres: ' m' }
/** `8 of 10`, `45 s`, `6 at 10 kg`. */
export function sayDone({ count, values = {} }: Pick<LogItem, 'count' | 'values'>, exercise: Pick<Counting, 'values'>, say: (count: Counted) => string = sayMuch): string {
	if (!count) return ''
	const extra = Object.entries(values).flatMap(([name, value]) => (value ? [`${value} ${exercise.values.find((v) => v.name === name)?.unit || name}`] : []))
	return [say(count), ...(extra.length ? [`at ${extra.join(', ')}`] : [])].join(' ')
}
const sayMuch = ({ did, missed, unit }: Counted): string => (missed ? `${did} of ${did + missed}${SHORT[unit]}` : `${did}${SHORT[unit]}`)

/** `10 reps`, `max`, `30 s at 10 kg`: what a set asks for. */
export function sayAim({ aim, kind, exercise, values }: Pick<Slot, 'aim' | 'kind' | 'exercise' | 'values'>): string {
	if (!exercise.count) return 'Whole piece'
	const extra = exercise.values.flatMap(({ name, unit }) => (values[name] ? [`${values[name]} ${unit || name}`] : []))
	return [kind === 'max' ? 'Max' : exercise.count.unit === 'reps' ? `${aim} reps` : `${aim}${SHORT[exercise.count.unit]}`, ...(extra.length ? [`at ${extra.join(', ')}`] : [])].join(' ')
}

export const UNIT_NAMES: Record<CountUnit, string> = { reps: 'Reps', seconds: 'Seconds', metres: 'Metres' }
/** A normal set of something nobody gave a number for. */
export const USUAL: Record<CountUnit, number> = { reps: 10, seconds: 30, metres: 400 }

/** Counts an exercise your way, in every routine. '' judges it as a whole piece. */
export function countAs(turn: Turn, now: Pick<Counting, 'count' | 'values'>, change: { unit?: CountUnit | ''; of?: number; values?: readonly ExerciseValue[] }): void {
	const unit = change.unit ?? now.count?.unit ?? ''
	const of = change.of ?? (change.unit && change.unit !== now.count?.unit ? USUAL[change.unit] : (now.count?.of ?? 10))
	practiceCounts.put({ id: countKey(turn), unit, of, values: [...(change.values ?? now.values)] })
}

/** Whether a step needs more than four answers: something in it is counted, or done in turn. */
export const isCounted = (step: Step): boolean => step.kind === 'sets' && (!!step.with?.length || !!step.plan || exercisesIn(step).some((e) => e.count))
