import { allExercises, COUNT_UNITS, isMap, list, parseSetLine, saySetLine, text } from '@lifeboard/skill-tree'
import { parse, stringify } from 'yaml'
import { countKey, exerciseFor, exercisesIn, exercisesOf, planFrom, stepOf, turnsOf, withPlan, type Counting } from './exercises'
import { nodeName, practisedSkills, skillInfo } from './skills'
import type { OwnCount, Routine, Step, Turn } from './store'

/**
 * A routine as the agent reads and writes it:
 *
 * ```yaml
 * name: Pull day
 * steps:
 *   - { exercise: Weighted Pull-up, count: 6 reps, values: [weight kg], sets: [warmup 6, 6 weight=10, max weight=5], with: [Ring Dip], rest: 90, minutes: 15 }
 *   - { exercise: Gesture Drawing, sets: 1, minutes: 20 }
 *   - { recall: Colour Theory, minutes: 2 }
 *   - { revise: 3, minutes: 5 }
 * ```
 */

const named = (asked: string, name: string, id: string) => name.toLowerCase() === asked || id.toLowerCase() === asked

/** An exercise by its name or id, else a practised skill by its own, which stands for its first exercise. */
export function findTurn(said: string): Turn | undefined {
	const asked = said.trim().toLowerCase()
	const exercises = allExercises().filter((e) => practisedSkills().has(e.skill) && named(asked, e.name, e.id))
	if (exercises.length === 1) return { nodeId: exercises[0]!.skill, exercise: exercises[0]!.id }
	const skills = [...practisedSkills().values()].filter((s) => named(asked, s.name, s.nodeId))
	return skills.length === 1 ? { nodeId: skills[0]!.nodeId, exercise: exercisesOf(skills[0]!.nodeId)[0]?.id ?? '' } : undefined
}

/** `weight kg` */
export const sayValue = ({ name, unit }: { name: string; unit: string }): string => `${name} ${unit}`.trim()
export const readValue = (said: string): { name: string; unit: string } => {
	const [name = '', ...unit] = said.trim().split(/\s+/)
	return { name, unit: unit.join(' ') }
}

const turnName = (turn: Turn): string => allExercises().find((e) => e.id === turn.exercise)?.name || nodeName(turn.nodeId)

function stepDoc(step: Step): Record<string, unknown> {
	if (step.kind === 'revise') return { revise: step.sets, minutes: step.minutes }
	if (step.kind === 'recall') return { recall: nodeName(step.nodeId), minutes: step.minutes }
	const { count, values } = exerciseFor(step)
	return {
		exercise: turnName(step),
		...(count ? { count: `${count.of} ${count.unit}` } : {}),
		...(values.length ? { values: values.map(sayValue) } : {}),
		sets: step.plan?.map((s) => saySetLine({ kind: s.kind, parts: s.of.map((of, i) => ({ of, values: s.values[i] ?? {} })) }) || 'normal') ?? step.sets,
		...(step.with ? { with: step.with.map(turnName) } : {}),
		...(step.rest ? { rest: step.rest } : {}),
		...(step.each ? { each: true } : {}),
		minutes: step.minutes,
	}
}

export const routineYaml = (routine: Pick<Routine, 'name' | 'steps'>): string => stringify({ name: routine.name, steps: routine.steps.map(stepDoc) }, { flowCollectionPadding: true, lineWidth: 0 })

export interface ReadRoutine {
	name: string
	steps: Step[]
	/** Exercises to be counted in another way than now. */
	counts: OwnCount[]
}

/** How an exercise is to be counted, when that is not how it is now. */
function readCounting(said: Record<string, unknown>, turn: Turn, now: Counting, at: string, errors: string[]): OwnCount[] {
	if (said.count === undefined && said.values === undefined) return []
	const [, of = '', word = ''] = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i.exec(text(said.count)) ?? []
	const unit = COUNT_UNITS.find((u) => u === (word.toLowerCase() || 'reps'))
	const whole = text(said.count).toLowerCase() === 'whole'
	if (said.count !== undefined && !whole && (!unit || !(Number(of) > 0))) {
		errors.push(`${at}: count is a normal set, such as "10 reps", "45 seconds", "400 metres", or "whole" for something judged as one piece`)
		return []
	}
	const next: OwnCount = {
		id: countKey(turn),
		unit: said.count === undefined ? (now.count?.unit ?? '') : whole ? '' : unit!,
		of: said.count === undefined || whole ? (now.count?.of ?? 10) : Number(of),
		values: said.values === undefined ? [...now.values] : list(said.values).map(readValue),
	}
	const same = next.unit === (now.count?.unit ?? '') && (!next.unit || next.of === now.count?.of) && JSON.stringify(next.values) === JSON.stringify(now.values)
	return same ? [] : [next]
}

/** Reads a routine, or says all that is wrong with it. */
export function readRoutine(yaml: string): ReadRoutine | string[] {
	let raw: unknown
	try {
		raw = parse(yaml)
	} catch (error) {
		return [`Not YAML: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`]
	}
	if (!isMap(raw)) return ['A routine is a map with name and steps.']
	const errors: string[] = []
	const counts: OwnCount[] = []
	const steps = (Array.isArray(raw.steps) ? raw.steps : []).flatMap((part, i): Step[] => {
		const at = `Step ${i + 1}`
		const said = isMap(part) ? part : {}
		const minutes = Math.min(600, Math.max(0, Number(said.minutes) || 0))
		if (Number(said.revise) >= 1) return [{ kind: 'revise', nodeId: '', exercise: '', sets: Math.round(Number(said.revise)), minutes: minutes || 3 }]
		const asked = text(said.exercise) || text(said.recall)
		const turn = asked ? findTurn(asked) : undefined
		if (!turn) {
			errors.push(asked ? `${at}: no practised skill or exercise "${asked}", or several. Give the id.` : `${at}: needs an exercise, recall or revise`)
			return []
		}
		if (text(said.recall) || skillInfo(turn.nodeId)?.type === 'theory') return [{ ...stepOf(turn.nodeId), ...(minutes ? { minutes } : {}) }]
		const turns = list(said.with).flatMap((name) => {
			const found = findTurn(name)
			if (!found) errors.push(`${at}: no practised skill or exercise "${name}", or several. Give the id.`)
			return found ?? []
		})
		const exercise = allExercises().find((e) => e.id === turn.exercise)
		const lines = Array.isArray(said.sets) ? said.sets.map((l) => (text(l) === 'normal' ? '' : text(l))) : []
		for (const line of lines) {
			const read = parseSetLine(line)
			if (!read) errors.push(`${at}: "${line}" isn't a set such as "10", "warmup 10", "max" or "5 weight=60"`)
			else if (read.parts.length > turns.length + 1) errors.push(`${at}: "${line}" has more parts than there are exercises`)
		}
		const sets = lines.length || Math.min(50, Math.max(1, Math.round(Number(said.sets) || 3)))
		const plain = stepOf(turn.nodeId, exercise, sets)
		const rest = Math.min(3600, Math.max(0, Math.round(Number(said.rest) || 0)))
		const step: Step = { ...plain, ...(minutes ? { minutes } : {}), ...(turns.length ? { with: turns } : {}), ...(rest ? { rest } : {}), ...(said.each === true ? { each: true } : {}) }
		counts.push(...readCounting(said, turn, exercisesIn(step)[0]!, at, errors))
		return [lines.length ? withPlan(step, planFrom(lines, step)) : step]
	})
	if (!text(raw.name).trim()) errors.push('A routine needs a name.')
	if (!steps.length && !errors.length) errors.push('A routine needs steps.')
	return errors.length ? errors : { name: text(raw.name).trim(), steps, counts }
}

/** `Weighted Pull-up and Ring Dip, 4 rounds, 90 s rest`: a step in a line, for whoever is asked to accept it. */
export function sayStep(step: Step): string {
	if (step.kind === 'revise') return `Revise ${step.sets} ${step.sets === 1 ? 'skill' : 'skills'} left longest, ${step.minutes} min`
	if (step.kind === 'recall') return `${nodeName(step.nodeId)}, from memory, ${step.minutes} min`
	const circuit = !!step.with?.length
	const sets = step.plan?.map((s) => saySetLine({ kind: s.kind, parts: s.of.map((of, i) => ({ of, values: s.values[i] ?? {} })) }) || 'as usual').join(', ')
	return [turnsOf(step).map(turnName).join(' and '), sets ?? `${step.sets} ${circuit ? (step.sets === 1 ? 'round' : 'rounds') : step.sets === 1 ? 'set' : 'sets'}`, ...(step.rest ? [`${step.rest} s rest`] : []), ...(step.each ? ['counted rep by rep'] : []), `${step.minutes} min`].join(', ')
}
