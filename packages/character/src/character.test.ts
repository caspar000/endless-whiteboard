import { acceptProposal, getOperation, openProposals, registerOperation, runForAgent, setBoardBridge, titleCase, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { practiceLog } from '@lifeboard/practice'
import { registerTreeSource, replaceTreeDefs, type Exercise } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { practiceFields } from '../../practice/src/store'
import { checkDay } from '../../practice/src/skills'
import { ATTRIBUTES, VIEWS } from './defaults'
import { MEASURES } from './measures'
import { characterOperations } from './operations'
import { groupScore, needsIn, resultsOf, standing } from './standing'
import { attribute, attributeStore, currentView, editAttribute, editSettings, measureStore, removeAttribute, resultStore, settingsStore, viewStore, type Result } from './store'

const exercise = (id: string, skill: string, more: Partial<Exercise>): Exercise => ({ id, name: id, skill, uses: [], do: '', minutes: 1.5, show: null, results: { missed: '', got: '', clean: '', effortless: '' }, ...more })
const node = (nodeId: string, name: string, requires: string, kind = 'skill') => ({ nodeId, name, kind, icon: '', sector: '', ring: '', requires })
registerTreeSource({
	id: 'syllabus',
	exercises: () => [
		exercise('squats', 'squat', { measure: 'back-squat', count: { unit: 'reps', of: 5 }, values: [{ name: 'weight', unit: 'kg' }] }),
		exercise('pulls', 'pull', { measure: 'pull-up', count: { unit: 'reps', of: 8 }, values: [{ name: 'weight', unit: 'kg' }] }),
		exercise('five', 'run', { measure: 'run-5k', values: [{ name: 'time', unit: 'min' }] }),
	],
	modules: () => [],
})
for (const op of characterOperations) if (!getOperation(op.id)) registerOperation(op)
setBoardBridge({ list: async () => [], open: async () => null, editorFor: () => null } as unknown as BoardBridge)

const result = (id: string, measure: string, value: number, day = '2026-03-01', more: Partial<Result> = {}): Result => ({ id, measure, value, day, at: 1, label: '', note: '', ...more })
const score = (id: string) => standing(id).points

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(new Date('2026-03-02T10:00'))
	checkDay()
	for (const store of [attributeStore, viewStore, measureStore, resultStore, settingsStore, practiceLog]) store.replace({})
	replaceTreeDefs({
		gym: { treeId: 'gym', name: 'Gym', nodes: [node('root', 'Gym', '', 'root'), node('legs', 'Legs', '- node: [root]'), node('squat', 'Back Squat', '- node: [legs]\n- manual: Five'), node('pull', 'Pull-Up', '- node: [root]\n- manual: Eight'), node('run', 'Running', '- node: [root]\n- manual: Five km')] },
	})
	practiceFields.replace({ gym: { id: 'gym', at: 1 } })
	editSettings({ sex: 'male', born: '1998-03-02', height: 180 })
	return () => vi.useRealTimers()
})

const learnt = (nodeId: string, stood: 'silver' | 'gold') => practiceLog.put({ id: nodeId, day: '2026-03-01', at: 1, minutes: 0, kind: 'free', items: [{ nodeId, name: nodeId, kind: 'before', stood }], note: '' })

describe('where someone stands', () => {
	it('is nothing until there is something to go by', () => {
		expect(score('cardio')).toBeNull()
		expect(groupScore(['cardio', 'speed'])).toBeNull()
		editSettings({ zero: true })
		expect(groupScore(['cardio', 'speed'])).toBe(0)
	})

	it('takes the best of several measures, and the newest of what says how you are now', () => {
		resultStore.put(result('a', 'run-5k', 1500), result('b', 'run-mile', 330), result('c', 'chess-fide', 2000, '2026-01-10'), result('d', 'chess-fide', 1900, '2026-02-10'))
		expect(standing('cardio').best?.id).toBe('b')
		expect(standing('strategy').best?.id).toBe('d')
		editSettings({ bestEver: true })
		expect(standing('strategy').best?.id).toBe('c')
	})

	it('fades old results, and shows them whole as best ever', () => {
		resultStore.put(result('a', 'run-5k', 1200, '2024-01-01'))
		expect(score('cardio')).toBe(20)
		editSettings({ bestEver: true })
		expect(score('cardio')).toBeGreaterThan(45)
	})

	it('waits for body weight, then compares at the one nearest before', () => {
		resultStore.put(result('a', 'bench-press', 98))
		expect(score('strength')).toBeNull()
		expect(needsIn()).toEqual(['weight'])
		resultStore.put(result('w', 'body-weight', 80, '2026-02-01'), result('x', 'body-weight', 60, '2026-03-02'))
		expect(score('strength')).toBeCloseTo(35, 0)
		expect(needsIn()).toEqual([])
	})

	it('goes by a tree while there is no result, and leaves it out once there is', () => {
		learnt('run', 'gold')
		editAttribute('cardio', { links: [{ node: 'run', small: false, part: '' }] })
		expect(standing('cardio')).toMatchObject({ estimate: true, best: null })
		expect(score('cardio')).toBe(50)
		resultStore.put(result('a', 'run-5k', 1794))
		expect(standing('cardio').estimate).toBe(false)
		expect(score('cardio')).toBeLessThan(20)
	})

	it('lets a tree for the whole stand in for the parts with nothing', () => {
		learnt('squat', 'silver')
		editAttribute('strength', { links: [{ node: 'legs', small: false, part: '' }] })
		resultStore.put(result('w', 'body-weight', 80), result('a', 'bench-press', 151))
		const { parts, points } = standing('strength')
		expect(parts.map((p) => Math.round(p.standing.points!))).toEqual([65, 35, 35, 35, 35, 35])
		expect(points).toBeCloseTo(40, 0)
	})

	it('reads results from the log only for an attribute that takes them', () => {
		resultStore.put(result('w', 'body-weight', 80))
		const set = (exerciseId: string, nodeId: string, did: number, values: Record<string, number>, more = {}) => ({ nodeId, name: nodeId, kind: 'set' as const, grade: 'clean' as const, minutes: 1, exercise: exerciseId, count: { unit: 'reps' as const, did, missed: 0, of: 5 }, values, ...more })
		practiceLog.put({ id: 'e', day: '2026-03-01', at: 1, minutes: 30, kind: 'session', note: '', items: [set('squats', 'squat', 5, { weight: 60 }, { warmup: true }), set('squats', 'squat', 5, { weight: 100 }), set('squats', 'squat', 3, { weight: 100 }), set('pulls', 'pull', 9, {}), set('five', 'run', 0, { time: 25.5 })] })
		expect(score('strength')).toBeNull()
		editAttribute('strength', { log: true })
		expect(resultsOf('back-squat')).toMatchObject([{ value: 100, reps: 5, logged: true }])
		expect(resultsOf('pull-up-reps')).toMatchObject([{ value: 9 }])
		expect(resultsOf('run-5k')).toMatchObject([{ value: 1530 }])
		expect(resultsOf('run-5k', false)).toEqual([])
		expect(score('strength')).toBeGreaterThan(20)
	})

	it('adds a little for each other language, and doesn’t fade them', () => {
		resultStore.put(result('a', 'language', 3, '2020-01-01', { label: 'German' }), result('b', 'language', 4, '2026-03-01', { label: 'german' }), result('c', 'language', 2, '2026-03-01', { label: 'Spanish' }))
		expect(score('languages')).toBe(65 + 3.5)
		expect(standing('languages').estimate).toBe(true)
	})

	it('puts away an attribute of the app’s own, and brings it back in its place', () => {
		removeAttribute('cardio')
		expect(attribute('cardio')).toBeUndefined()
		expect(currentView().groups[0]!.attributes).not.toContain('cardio')
		editAttribute('cardio', { gone: false })
		expect(currentView().groups[0]!.attributes).toContain('cardio')
		expect(attributeStore.all()).toEqual([])
	})
})

it('shows every name in title case, the app’s own and what was typed', () => {
	const names = [...ATTRIBUTES.values()].flatMap((a) => [a.name, ...a.parts.map((p) => p.name)]).concat([...VIEWS.values()].flatMap((v) => [v.name, ...v.groups.map((g) => g.name)]), [...MEASURES.values()].map((m) => m.name))
	expect(names.filter((name) => titleCase(name) !== name)).toEqual([])
	editAttribute('mine', { name: 'home cooking' })
	expect(attribute('mine')?.name).toBe('Home Cooking')
	viewStore.put({ id: 'pillars', name: 'My pillars', gone: false, groups: [{ id: 'practical', name: 'at home', attributes: ['mine'] }] })
	expect(currentView()).toMatchObject({ name: 'My Pillars', groups: [{ name: 'At Home' }] })
})

describe('the character for the agent', () => {
	const run = (id: string, args: object = {}) => runForAgent(id, { editor: null } as OperationContext, args)
	const change = async (id: string, args: object) => {
		const said = await run(id, args)
		if (!said.ok) return said.error
		const [open] = openProposals()
		await acceptProposal(open!.id, null)
		return open!.changes
	}

	it('shows a result first, and saves it once accepted', async () => {
		expect((await run('character.result', { measure: '5 km run', value: '24:10' })).ok).toBe(true)
		expect(resultStore.all()).toEqual([])
		await acceptProposal(openProposals()[0]!.id, null)
		expect(resultStore.all()).toMatchObject([{ measure: 'run-5k', value: 1450, day: '2026-03-02', by: 'claude' }])
		const { id } = resultStore.all()[0]!
		expect(await change('character.result', { result: id, value: '23:10' })).toEqual(['24:10, Today becomes 23:10, Today'])
		expect(await change('character.result', { result: id, remove: true })).toHaveLength(1)
		expect(resultStore.all()).toEqual([])
	})

	it('refuses what can’t be', async () => {
		expect(await change('character.result', { measure: 'run-5k', value: 'fast' })).toContain('m:ss')
		expect(await change('character.result', { measure: 'juggling', value: '3' })).toContain('No measure')
		expect(await change('character.connect', { attribute: 'Cardio', node: 'Nothing' })).toContain('Nothing in the trees')
		expect(await change('character.attribute', { attribute: 'Cardio', group: 'Magical' })).toContain('Physical, Mental, Practical')
	})

	it('connects trees, attributes and views', async () => {
		await change('character.connect', { attribute: 'Strength', node: 'x' })
		expect(await change('character.connect', { attribute: 'Muscular Strength', node: 'Legs', part: 'legs', log: true })).toHaveLength(2)
		expect(attribute('strength')).toMatchObject({ log: true, links: [{ node: 'legs', small: false, part: 'legs' }] })
		await change('character.attribute', { attribute: 'Cooking', group: 'Practical', about: 'Feeding people' })
		const cooking = currentView().groups[2]!.attributes[0]!
		expect(attribute(cooking)).toMatchObject({ name: 'Cooking', about: 'Feeding people' })
		await change('character.view', { view: 'Two', groups: ['Body: Cardio, Power', 'Home: Cooking'], show: true })
		expect(currentView()).toMatchObject({ name: 'Two', groups: [{ attributes: ['cardio', 'power'] }, { attributes: [cooking] }] })
		removeAttribute(cooking)
		expect(currentView().groups[1]!.attributes).toEqual([])
	})

	it('reads the page and one attribute', async () => {
		resultStore.put(result('a', 'run-5k', 1500))
		const page = await run('character.read')
		expect(JSON.stringify(page)).toContain('"name":"Cardio","letter":"D"')
		const one = await run('character.read', { attribute: 'cardio', measures: true })
		expect(JSON.stringify(one)).toContain('5 km Run: 25:00 on 2026-03-01')
	})
})
