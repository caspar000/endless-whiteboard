import { registerTreeSource, replaceTreeDefs, type Exercise, type Module } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { exerciseFor, stepsFor, stepsOfModule } from './exercises'
import { filled, leftLongest, minutesOf, picksFor, planReview } from './plan'
import { checkDay, skillsInView, standing } from './skills'
import { editSkill, practiceFields, practiceLog, practiceSkills, type Step } from './store'

const node = (nodeId: string, requires: string, kind = 'skill') => ({ nodeId, name: nodeId.toUpperCase(), kind, icon: '', sector: '', ring: '', requires })
const exercise = (id: string, skill: string, more: Partial<Exercise> = {}): Exercise => ({ id, name: id, skill, uses: [], do: 'Five in a row', minutes: 1.5, show: null, results: { missed: '', got: 'Dropped once', clean: '', effortless: '' }, ...more })
const module: Module = { id: 'm', title: 'First', about: '', skills: ['a', 'b'], routine: [{ revise: 2, minutes: 3 }, { exercise: 'a1', sets: 3, minutes: 5 }, { exercise: 'gone', sets: 1, minutes: 1 }] }

registerTreeSource({ id: 'practice', standing })
registerTreeSource({ id: 'syllabus', exercises: () => [exercise('a1', 'a'), exercise('a2', 'a', { minutes: 4 })], modules: () => [module] })

const learnt = (nodeId: string, day: string) => ({ id: `${nodeId}-${day}`, day, at: 0, minutes: 0, kind: 'free' as const, note: '', items: [{ nodeId, name: nodeId, kind: 'before' as const, stood: 'silver' as const }] })

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-03-02T10:00'))
	checkDay()
	practiceSkills.replace({})
	replaceTreeDefs({ t: { treeId: 't', name: 'T', nodes: [node('root', '', 'root'), ...['a', 'b', 'c', 'd'].map((id) => node(id, '- node: [root]\n- manual: Ten')), node('facts', '- node: [root]\n- manual: Know it', 'theory')] } })
	practiceFields.replace({ t: { id: 't', at: 1 } })
	practiceLog.replace({})
	practiceLog.put(learnt('b', '2026-01-01'), learnt('c', '2026-02-01'), learnt('d', '2026-02-10'), learnt('facts', '2026-01-10'))
	return () => vi.useRealTimers()
})

describe('what a routine comes to', () => {
	it('takes a module’s steps, without an exercise that is gone', () => {
		expect(stepsOfModule(module)).toEqual([
			{ kind: 'revise', nodeId: '', exercise: '', sets: 2, minutes: 3 },
			{ kind: 'sets', nodeId: 'a', exercise: 'a1', sets: 3, minutes: 5 },
		])
	})

	it('fills the revising step with what was left longest, and not what the routine has already', () => {
		const steps = stepsOfModule(module)
		expect(picksFor(steps, skillsInView()).get(0)).toEqual(['b', 'c'])
		expect(picksFor(steps, skillsInView(), ['b']).get(0)).toEqual(['c', 'd'])
		const own: Step[] = [...steps, { kind: 'sets', nodeId: 'c', exercise: '', sets: 1, minutes: 1 }]
		expect(picksFor(own, skillsInView()).get(0)).toEqual(['b', 'd'])
		const ready = filled(steps, picksFor(steps, skillsInView()))
		expect(ready.map((s) => [s.kind, s.nodeId])).toEqual([['sets', 'b'], ['sets', 'c'], ['sets', 'a']])
		expect(minutesOf(ready)).toBe(9)
	})

	it('gives a skill its exercises, or its own test when it has none', () => {
		expect(stepsFor('a').map((s) => [s.exercise, s.sets, s.minutes])).toEqual([['a1', 3, 5], ['a2', 3, 12]])
		expect(stepsFor('b')).toEqual([{ kind: 'sets', nodeId: 'b', exercise: '', sets: 3, minutes: 5 }])
		expect(exerciseFor(stepsFor('b')[0]!)).toMatchObject({ do: 'Ten', results: { got: 'It worked, with rough spots' } })
		// An answer the syllabus leaves out keeps its usual words.
		expect(exerciseFor(stepsFor('a')[0]!).results).toMatchObject({ got: 'Dropped once', missed: 'It didn’t come off, or you had to stop' })
		expect(stepsFor('facts')).toMatchObject([{ kind: 'recall', sets: 1 }])
	})

	it('reviews what was left longest, and theory from memory', () => {
		expect(leftLongest(skillsInView())).toEqual(['b', 'c', 'd'])
		expect(leftLongest(skillsInView(), 'both')).toEqual(['b', 'facts', 'c', 'd'])
		editSkill('d', { more: true })
		expect(leftLongest(skillsInView())).toEqual(['b', 'd', 'c'])
		expect(planReview(['facts', 'b'], 10).map((s) => [s.kind, s.sets, s.minutes])).toEqual([['recall', 1, 5], ['sets', 1, 5]])
	})
})
