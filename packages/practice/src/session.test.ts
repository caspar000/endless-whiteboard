import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerTreeSource, replaceTreeDefs } from '@lifeboard/skill-tree'
import { areasIn, addRecall, addSet, addSteps, boardOf, countRep, countSet, endSet, finish, forBoard, gains, getSession, goToStep, leaveSession, moveDown, moreSets, opened, placeIn, setRunning, setsDone, startAssessment, startSession, undo } from './session'
import { stepOf, stepsFor } from './exercises'
import { checkDay, missingFor, rankNow, skillsInView, skillState, standing, typeFromTest, xpOf } from './skills'
import { DEFAULT_RULES } from './rules'
import { practiceCounts, practiceFields, practiceLog, putInList, readRules, skillsIn, moveInList } from './store'

const node = (nodeId: string, requires: string, kind = 'skill') => ({ nodeId, name: nodeId.toUpperCase(), kind, icon: '', sector: '', ring: '', requires })

// As index.ts does, so what builds on a skill hears how it stands.
registerTreeSource({ id: 'practice', standing })

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-03-02T10:00'))
	checkDay()
	leaveSession()
	practiceLog.replace({})
	practiceCounts.replace({})
	replaceTreeDefs({
		cards: {
			treeId: 'cards',
			name: 'Cards',
			nodes: [node('root', '', 'root'), node('grip', '- node: [root]\n- manual: Ten clean'), node('break', '- node: [grip]\n- manual: Ten clean'), node('show', '- node: [grip]\n- manual: Perform it for 3 people')],
		},
	})
	practiceFields.replace({ cards: { id: 'cards', at: 1 } })
	return () => vi.useRealTimers()
})

const before = (nodeId: string, day: string, stood: 'bronze' | 'gold' | 'diamond') => ({ id: `${nodeId}-before`, day, at: 0, minutes: 0, kind: 'free' as const, note: '', items: [{ nodeId, name: nodeId, kind: 'before' as const, stood }] })

describe('a session', () => {
	it('writes one entry as it goes, and the skill follows it', () => {
		startSession(stepsFor('grip'))
		expect(practiceLog.all()).toEqual([])
		expect(addSet('clean')).toMatchObject({ from: 0, to: 10, base: 10 })
		addSet('got')
		expect(standing('grip')).toMatchObject({ have: 16, need: 50, met: false, rank: 0, caption: 'Iron' })
		vi.advanceTimersByTime(120_000)
		finish()
		expect(practiceLog.all()).toHaveLength(1)
		expect(practiceLog.all()[0]).toMatchObject({ day: '2026-03-02', minutes: 2, items: [{ nodeId: 'grip', kind: 'set', grade: 'clean' }, { nodeId: 'grip', kind: 'set', grade: 'got' }] })
		expect(gains(getSession()!)).toMatchObject([{ nodeId: 'grip', from: 0, to: 16, sets: 2 }])
	})

	it('keeps nothing of a session nothing was done in, or whose sets were taken back', () => {
		startSession(stepsFor('grip'))
		addSet('got')
		undo()
		vi.advanceTimersByTime(5_000)
		leaveSession()
		expect(practiceLog.all()).toEqual([])
	})

	it('stops the clock while paused', () => {
		startSession(stepsFor('grip'))
		addSet('got')
		vi.advanceTimersByTime(60_000)
		setRunning(false)
		vi.advanceTimersByTime(600_000)
		finish()
		expect(practiceLog.all()[0]!.minutes).toBe(1)
	})

	it('practises a locked skill, which Bronze opens with what follows it', () => {
		expect(skillState('break')).toBe('locked')
		expect(missingFor('break')).toEqual(['grip'])
		startSession(stepsFor('grip'))
		for (let i = 0; i < 5; i++) addSet('clean')
		expect(skillState('grip')).toBe('unlocked')
		expect(opened(getSession()!)).toEqual(['break', 'show'])
		expect(areasIn(getSession()!)).toMatchObject([{ area: 'grip', before: 0, now: { score: 10 } }])
		leaveSession()
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', '', 'root'), node('grip', '- node: [root]\n- manual: Ten clean'), node('break', '- node: [grip]\n- manual: Ten clean')] } })
		practiceLog.replace({})
		startSession(stepsFor('break'))
		for (let i = 0; i < 5; i++) addSet('clean')
		expect(skillState('break')).toBe('unlocked')
	})

	it('takes a skill added on the way, and keeps what was done with its step', () => {
		startSession([...stepsFor('grip'), ...stepsFor('break')])
		goToStep(1)
		addSet('got')
		goToStep(0)
		addSteps(stepsFor('show'))
		expect(getSession()!.steps.map((s) => s.nodeId)).toEqual(['grip', 'show', 'break'])
		expect(getSession()!.done).toMatchObject([{ step: 2, item: { nodeId: 'break' } }])
	})

	it('says theory from memory, once for a step', () => {
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', '', 'root'), node('facts', '- node: [root]\n- manual: Know it', 'theory')] } })
		startSession(stepsFor('facts'))
		expect(addSet('clean')).toBeUndefined()
		addRecall('shaky')
		addRecall('fine')
		expect(practiceLog.all()[0]!.items).toMatchObject([{ nodeId: 'facts', kind: 'recall', how: 'fine' }])
	})
})

describe('an assessment', () => {
	it('tests on from what it finds, and moves only what you accept', () => {
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', '', 'root'), node('area', '- node: [root]', 'pillar'), ...['a', 'b', 'c'].map((id) => node(id, '- node: [area]\n- manual: Ten'))] } })
		practiceLog.put(before('a', '2026-02-20', 'diamond'), before('b', '2026-02-20', 'gold'), before('c', '2026-02-20', 'bronze'))
		startAssessment('area')
		expect(getSession()!.steps.map((s) => s.nodeId)).toEqual(['a'])
		addSet('got')
		// One set is the test, so a second answer is not taken.
		expect(addSet('clean')).toBeUndefined()
		expect(getSession()!.steps.map((s) => s.nodeId)).toEqual(['a', 'b'])
		goToStep(1)
		addSet('clean')
		expect(getSession()!.check).toMatchObject({ baseline: 3 })
		finish()
		expect(rankNow('a')).toBe(5)
		moveDown('a', 3)
		expect(rankNow('a')).toBe(3)
		expect(xpOf('a')).toBe(DEFAULT_RULES.floors[3])
		moveDown('a', null)
		expect(rankNow('a')).toBe(5)
		expect(practiceLog.all()).toHaveLength(4)
	})
})

describe('the skills of a board', () => {
	it('are those grown from the trees on it, whichever field they are in', () => {
		replaceTreeDefs({
			cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', '', 'root'), node('grip', '- node: [root]\n- manual: Ten clean'), node('break', '- node: [grip]\n- manual: Ten clean')] },
			drawing: { treeId: 'drawing', name: 'Drawing', nodes: [node('page', '', 'root'), node('line', '- node: [page]\n- manual: Ten clean')] },
		})
		practiceFields.replace({ cards: { id: 'cards', at: 1 }, drawing: { id: 'drawing', at: 2 } })
		const ids = (roots?: string) => skillsInView(roots).map((s) => s.nodeId)
		expect(ids()).toEqual(['grip', 'break'])
		expect(ids('page')).toEqual(['line'])
		// A board can show one branch of a tree, or several trees.
		expect(ids('break')).toEqual(['break'])
		expect(ids('break\npage')).toEqual(['break', 'line'])
		expect(boardOf(forBoard({ id: 'b', name: 'Board', roots: 'page' }))).toEqual({ id: 'b', name: 'Board', roots: 'page' })
		expect(boardOf(forBoard())).toBeUndefined()
	})
})

describe('the skills of a field', () => {
	it('are the nodes ticked by hand, sorted by what their test asks for', () => {
		expect(skillsInView().map((s) => [s.nodeId, s.type])).toEqual([['grip', 'physical'], ['break', 'physical'], ['show', 'performance']])
		expect(standing('root')).toBeNull()
		// Performed for people, so it is ticked by hand and keeps no score.
		expect(standing('show')).toBeNull()
		expect(typeFromTest('skill', 'Read it and write down one idea')).toBe('theory')
		expect(typeFromTest('skill', 'Force a card on 5 people in a row')).toBe('performance')
		expect(typeFromTest('skill', 'In front of a mirror, 10 times in a row')).toBe('physical')
		expect(typeFromTest('skill', '10 times in a row without a flash')).toBe('physical')
	})

	it('can be put in order', () => {
		for (const id of ['a', 'b', 'c']) putInList(id, 'queue')
		moveInList('c', -1)
		expect(skillsIn('queue')).toEqual(['a', 'c', 'b'])
	})
})

it('rules hold together whatever was stored', () => {
	expect(readRules(undefined)).toEqual(DEFAULT_RULES)
	// Rules from before there was XP mean nothing to it.
	expect(readRules({ clean: 9, gaps: [1, 3] })).toEqual(DEFAULT_RULES)
	const odd = readRules({ floors: [7, 60, 20, 'x'], full: 1, freeDays: 400, fadeDays: 10, masterTop: 0.9, masterHigh: 0.2 })
	expect(odd.floors).toEqual([0, 60, 61, 400, 900, 1800])
	expect(odd).toMatchObject({ full: 1801, freeDays: 400, fadeDays: 401, masterTop: 0.9, masterHigh: 0.9 })
})

describe('counting in a session', () => {
	const at = (set: number, turn = 0) => ({ set, turn })
	const items = () => practiceLog.all()[0]?.items ?? []
	beforeEach(() => practiceCounts.put({ id: 'grip', unit: 'reps', of: 5, values: [] }, { id: 'break', unit: 'seconds', of: 30, values: [] }))

	it('writes a set over itself when it is corrected, and takes an empty one out', () => {
		startSession([stepOf('grip')])
		countSet(at(0), { did: 5, missed: 0, values: { weight: 20 } })
		expect(items()).toMatchObject([{ grade: 'clean', count: { did: 5, missed: 0, of: 5, unit: 'reps' }, values: { weight: 20 } }])
		countSet(at(0), { did: 3, missed: 2 })
		expect(items()).toMatchObject([{ grade: 'got', count: { did: 3, missed: 2 } }])
		countSet(at(0), { did: 0, missed: 0 })
		expect(practiceLog.all()).toEqual([])
	})

	it('counts rep by rep: in the log at once, one set until it is full, and back a rep at a time', () => {
		startSession([stepOf('grip')])
		for (const grade of ['clean', 'got', 'missed', 'effortless'] as const) countRep(at(0), grade)
		expect(items()).toMatchObject([{ count: { did: 3, missed: 1, reps: '2103' } }])
		expect(placeIn(getSession()!, 0)).toEqual(at(0))
		undo()
		expect(items()).toMatchObject([{ count: { did: 2, missed: 1, reps: '210' } }])
		countRep(at(0), 'clean')
		countRep(at(0), 'clean')
		expect([placeIn(getSession()!, 0), setsDone(getSession()!, 0)]).toEqual([at(1), 1])
		countRep(at(1), 'clean')
		endSet(at(1))
		expect([placeIn(getSession()!, 0), setsDone(getSession()!, 0)]).toEqual([at(2), 2])
	})

	it('goes round a circuit, and a set is done when all of it is', () => {
		startSession([{ ...stepOf('grip', undefined, 2), with: [{ nodeId: 'break', exercise: '' }] }])
		countSet(at(0, 0), { did: 5, missed: 0 })
		expect([placeIn(getSession()!, 0), setsDone(getSession()!, 0)]).toEqual([at(0, 1), 0])
		countSet(at(0, 1), { did: 30, missed: 0 })
		expect([placeIn(getSession()!, 0), setsDone(getSession()!, 0)]).toEqual([at(1, 0), 1])
		expect(items().map((i) => [i.nodeId, i.count?.unit])).toEqual([
			['grip', 'reps'],
			['break', 'seconds'],
		])
	})

	it('goes on as long as it can in a max set, and warms up for nothing', () => {
		startSession([{ ...stepOf('grip'), sets: 2, plan: [{ kind: 'warmup', of: [0], values: [{}] }, { kind: 'max', of: [0], values: [{}] }] }])
		expect(countSet(at(0), { did: 5, missed: 0 })).toMatchObject({ warmup: true, from: 0, to: 0 })
		for (let i = 0; i < 9; i++) countRep(at(1), 'clean')
		expect(placeIn(getSession()!, 0)).toEqual(at(1))
		endSet(at(1))
		expect(setsDone(getSession()!, 0)).toBe(2)
		expect(xpOf('grip')).toBeCloseTo(9 * 2)
	})

	it('adds a set, and leaves one out only when it isn’t begun', () => {
		startSession([stepOf('grip', undefined, 1)])
		moreSets(1)
		expect(getSession()!.steps[0]!.sets).toBe(2)
		countSet(at(1), { did: 5, missed: 0 })
		moreSets(-1)
		expect(getSession()!.steps[0]!.sets).toBe(2)
	})
})
