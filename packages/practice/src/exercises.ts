import { computed } from '@lifeboard/canvas'
import { allExercises, allModules, parseSetLine, type Exercise, type ExerciseCount, type ExerciseValue, type Module, type SetKind } from '@lifeboard/skill-tree'
import type { Grade, LogItem } from './rules'
import { nodeName, practisedSkills, skillInfo, testOf } from './skills'
import { practiceCounts, practiceLog, settings, type PlanSet, type Step, type Turn } from './store'

/**
 * What to do with a skill: the exercises the syllabus has for it, handed over by its tree sources, and
 * without any the skill's own test. Nothing here knows what kind of skill it is.
 */

const byId = computed('lifeboard:practice-exercises', () => new Map(allExercises().map((e) => [e.id, e])))
const bySkill = computed('lifeboard:practice-exercises-by-skill', () => {
	const out = new Map<string, Exercise[]>()
	for (const e of allExercises()) out.set(e.skill, [...(out.get(e.skill) ?? []), e])
	return out
})

export const exercisesOf = (nodeId: string): readonly Exercise[] => bySkill.get().get(nodeId) ?? []

/** What the answers mean for a skill nobody has written an exercise for. */
export const PLAIN_RESULTS: Record<Grade, string> = {
	missed: 'It didn’t come off, or you had to stop',
	got: 'It worked, with rough spots',
	clean: 'It went as it should all the way',
	effortless: 'The same, without thinking about it',
}

/** An exercise as you count it: your own way of it over what the syllabus says. */
function counted(exercise: Exercise, key: string): Counting {
	const own = practiceCounts.one(key)
	return {
		...exercise,
		count: own ? (own.unit ? { unit: own.unit, of: own.of } : null) : (exercise.count ?? null),
		values: own?.values.length ? own.values : (exercise.values ?? []),
	}
}

/** An exercise with nothing left open: counted or a whole piece, and what to fill in. */
export interface Counting extends Exercise {
	count: ExerciseCount | null
	values: readonly ExerciseValue[]
}

/** What your own way of counting an exercise is kept under. */
export const countKey = ({ nodeId, exercise }: Turn): string => (byId.get().has(exercise) ? exercise : nodeId)

/** What a step asks for. One whose exercise has gone from the syllabus falls back to the skill's test. */
export function exerciseFor({ nodeId, exercise, sets, minutes }: Pick<Step, 'nodeId' | 'exercise' | 'sets' | 'minutes'>): Counting {
	const written = byId.get().get(exercise)
	if (written) return { ...counted(written, exercise), results: { missed: written.results.missed || PLAIN_RESULTS.missed, got: written.results.got || PLAIN_RESULTS.got, clean: written.results.clean || PLAIN_RESULTS.clean, effortless: written.results.effortless || PLAIN_RESULTS.effortless } }
	const each = minutes / Math.max(1, sets)
	return counted({ id: '', name: nodeName(nodeId), skill: nodeId, uses: [], do: testOf(nodeId), minutes: each >= LONG ? each : settings().rules.setMinutes, show: null, results: PLAIN_RESULTS }, nodeId)
}

/** The exercises done in each set of a step, its own first. */
export const turnsOf = ({ nodeId, exercise, with: more = [] }: Step): Turn[] => [{ nodeId, exercise }, ...more]
export const exercisesIn = (step: Step): Counting[] => turnsOf(step).map((turn) => exerciseFor({ ...step, ...turn }))

/** The sets of a step, one by one. */
export const planOf = (step: Step): PlanSet[] => step.plan ?? Array.from({ length: step.sets }, () => plainSet(step))
export const plainSet = (step: Step): PlanSet => ({ kind: 'normal', of: turnsOf(step).map(() => 0), values: turnsOf(step).map(() => ({})) })

/** A step with these sets. One whose sets are all as its exercise says keeps only how many. */
export function withPlan({ plan: _, ...step }: Step, plan: readonly PlanSet[]): Step {
	const plain = plan.every((s) => s.kind === 'normal' && s.of.every((n) => !n) && s.values.every((v) => !Object.keys(v).length))
	return { ...step, sets: plan.length, ...(plain ? {} : { plan: [...plan] }) }
}

/** How many a set asks for, or 0 for a whole piece. */
/** What a set is for one of its exercises: in a max set, one with a number of its own stops there. */
export const kindOf = ({ kind, of }: PlanSet, turn: number): SetKind => (kind === 'max' && of[turn] ? 'normal' : kind)
export const aimOf = (exercise: Counting, planned: number): number => (exercise.count ? planned || exercise.count.of : 0)

/** The sets of an exercise the last time it was done, before the entry `not`. */
export function lastTime({ nodeId, exercise }: Turn, not = ''): { day: string; items: LogItem[] } | null {
	const did = (i: LogItem) => i.kind === 'set' && i.nodeId === nodeId && (i.exercise ?? '') === exercise
	const last = practiceLog
		.all()
		.filter((e) => e.id !== not && e.items.some(did))
		.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at)[0]
	return last ? { day: last.day, items: last.items.filter(did) } : null
}

const SETS = 3
/** Minutes from which a set without an exercise counts for its length: one long piece of work, not a rounded minute. */
const LONG = 5

/** Sets of one exercise, or of a skill with none. */
export function stepOf(nodeId: string, exercise?: Exercise, sets = SETS): Step {
	if (skillInfo(nodeId)?.type === 'theory') return { kind: 'recall', nodeId, exercise: '', sets: 1, minutes: 2 }
	return { kind: 'sets', nodeId, exercise: exercise?.id ?? '', sets, minutes: Math.max(1, Math.round((exercise?.minutes ?? settings().rules.setMinutes) * sets)) }
}

/** One skill alone: each of its exercises, or its own test. */
export function stepsFor(nodeId: string): Step[] {
	const exercises = exercisesOf(nodeId)
	return exercises.length ? exercises.map((e) => stepOf(nodeId, e)) : [stepOf(nodeId)]
}

/** The modules with a skill you practise in them. */
export const modulesInView = (nodeIds: ReadonlySet<string>): Module[] => allModules().filter((m) => m.skills.some((id) => nodeIds.has(id)))

/** A module's routine as steps of a session, without the exercises whose skill isn't practised. */
export function stepsOfModule(module: Module): Step[] {
	return module.routine.flatMap((part): Step[] => {
		if ('revise' in part) return [{ kind: 'revise', nodeId: '', exercise: '', sets: part.revise, minutes: part.minutes }]
		const exercise = byId.get().get(part.exercise)
		if (!exercise || !practisedSkills().has(exercise.skill)) return []
		const turns = (part.with ?? []).flatMap((id) => {
			const e = byId.get().get(id)
			return e && practisedSkills().has(e.skill) ? [{ nodeId: e.skill, exercise: e.id }] : []
		})
		const step: Step = { kind: 'sets', nodeId: exercise.skill, exercise: exercise.id, sets: part.sets, minutes: part.minutes, ...(turns.length ? { with: turns } : {}), ...(part.rest ? { rest: part.rest } : {}) }
		return [part.plan?.length ? withPlan(step, planFrom(part.plan, step)) : step]
	})
}

/** Sets as they are written, for the exercises of a step. */
export const planFrom = (lines: readonly string[], step: Step): PlanSet[] =>
	lines.map((line) => {
		const { kind, parts } = parseSetLine(line) ?? { kind: 'normal' as const, parts: [] }
		return { kind, of: turnsOf(step).map((_, i) => parts[i]?.of ?? 0), values: turnsOf(step).map((_, i) => parts[i]?.values ?? {}) }
	})
