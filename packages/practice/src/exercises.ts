import { computed } from '@lifeboard/canvas'
import { allExercises, allModules, type Exercise, type Module } from '@lifeboard/skill-tree'
import type { Grade } from './rules'
import { nodeName, practisedSkills, skillInfo, testOf } from './skills'
import { settings, type Step } from './store'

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

/** What a step asks for. One whose exercise has gone from the syllabus falls back to the skill's test. */
export function exerciseFor({ nodeId, exercise, sets, minutes }: Step): Exercise {
	const written = byId.get().get(exercise)
	if (written) return { ...written, results: { missed: written.results.missed || PLAIN_RESULTS.missed, got: written.results.got || PLAIN_RESULTS.got, clean: written.results.clean || PLAIN_RESULTS.clean, effortless: written.results.effortless || PLAIN_RESULTS.effortless } }
	const each = minutes / Math.max(1, sets)
	return { id: '', name: nodeName(nodeId), skill: nodeId, uses: [], do: testOf(nodeId), minutes: each >= LONG ? each : settings().rules.setMinutes, show: null, results: PLAIN_RESULTS }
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
		return exercise && practisedSkills().has(exercise.skill) ? [{ kind: 'sets', nodeId: exercise.skill, exercise: exercise.id, sets: part.sets, minutes: part.minutes }] : []
	})
}
