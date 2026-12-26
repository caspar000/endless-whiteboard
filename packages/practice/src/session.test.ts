import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getTreeDefs, registerTreeSource, replaceTreeDefs } from '@lifeboard/skill-tree'
import { addTry, boardOf, changes, finish, forBoard, getSession, goToStep, leaveSession, resultOf, setClean, setRunning, startSession } from './session'
import { checkDay, freshOf, missingFor, skillLabel, skillsInView, skillState, standing, tierSkills, typeFromTest } from './skills'
import { coldStep, planInput, planReview, planSkillSession, planTierTest, reviewable } from './plan'
import { editSkill, practiceFields, practiceLog, putInList, readRules, skillsIn, moveInList } from './store'

const node = (nodeId: string, requires: string, kind = 'skill') => ({ nodeId, name: nodeId.toUpperCase(), kind, icon: '', sector: '', ring: '', requires })

// As index.ts does, so what builds on a skill hears how it stands.
registerTreeSource({ id: 'practice', standing })

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-03-02T10:00'))
	checkDay()
	leaveSession()
	practiceLog.replace({})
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

describe('a session', () => {
	it('writes one entry as it goes, and the skill follows it', () => {
		startSession(planSkillSession('grip'))
		expect(practiceLog.all()).toEqual([])
		for (let i = 0; i < 10; i++) addTry(i !== 3)
		expect(resultOf(getSession()!, 0)).toMatchObject({ result: 'pass', clean: 9 })
		expect(standing('grip')).toMatchObject({ have: 1, need: 3, met: false, caption: '1 of 3' })
		goToStep(1)
		vi.advanceTimersByTime(120_000)
		finish()
		expect(practiceLog.all()).toHaveLength(1)
		expect(practiceLog.all()[0]).toMatchObject({ day: '2026-03-02', minutes: 2, items: [{ nodeId: 'grip', kind: 'cold', tries: '1110111111' }, { nodeId: 'grip', kind: 'work' }] })
	})

	it('keeps nothing of a session nothing was done in', () => {
		startSession(planSkillSession('grip'))
		vi.advanceTimersByTime(5_000)
		leaveSession()
		expect(practiceLog.all()).toEqual([])
	})

	it('stops the clock while paused', () => {
		startSession([{ kind: 'work', nodeId: 'grip', minutes: 5, text: 'x' }])
		vi.advanceTimersByTime(60_000)
		setRunning(false)
		vi.advanceTimersByTime(600_000)
		finish()
		expect(practiceLog.all()[0]!.minutes).toBe(1)
	})

	it('tests out of a locked skill, and says what that opened', () => {
		expect(skillState('break')).toBe('locked')
		expect(missingFor('break')).toEqual(['grip'])
		startSession([coldStep('break', true)])
		setClean(10)
		expect(skillState('break')).toBe('learning')
		expect(changes(getSession()!)).toEqual([{ nodeId: 'break', from: 'locked', to: 'learning' }])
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
		expect(planInput(skillsInView('page')).next.map((s) => s.nodeId)).toEqual(['line'])
		expect(boardOf(forBoard({ id: 'b', name: 'Board', roots: 'page' }))).toEqual({ id: 'b', name: 'Board', roots: 'page' })
		expect(boardOf(forBoard())).toBeUndefined()
	})
})

describe('the skills of a field', () => {
	it('are the nodes ticked by hand, sorted by what their test asks for', () => {
		expect(planInput(skillsInView()).next.map((s) => s.nodeId)).toEqual(['grip'])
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
	expect(readRules({ clean: 99, lost: 99, solid: 1, master: 1, gaps: ['x'] })).toMatchObject({ clean: 10, lost: 10, unlock: 3, solid: 4, master: 5, gaps: [1, 3, 7, 14, 30, 60, 90] })
})

describe('a tier test and a review', () => {
	const tiered = () =>
		replaceTreeDefs({
			cards: {
				treeId: 'cards',
				name: 'Cards',
				nodes: [
					node('root', '', 'root'),
					...['a', 'b', 'c', 'd'].map((id) => node(id, '- node: [root]\n- manual: Ten clean')),
					node('facts', '- node: [root]\n- manual: Know the parts of a card', 'theory'),
					node('tier', '- node: [root]\n- needs: [a, b, c, d, facts]\n- manual: Perform a set for friends', 'keystone'),
					node('next', '- node: [tier]\n- manual: Ten clean'),
				],
			},
		})

	it('picks three of the tier’s skills, and passing them opens what follows', () => {
		tiered()
		expect(tierSkills('tier')).toEqual(['a', 'b', 'c', 'd'])
		expect(standing('tier')).toMatchObject({ met: false, caption: 'Tier test' })
		const steps = planTierTest('tier', () => 0)!
		expect(steps.map((s) => s.nodeId)).toEqual(['a', 'b', 'c'])
		startSession(steps, 'tier')
		for (const at of [0, 1, 2]) {
			goToStep(at)
			setClean(10)
		}
		expect(standing('tier')).toMatchObject({ met: true, caption: 'Passed' })
		expect(skillLabel('tier')).toBe('Passed')
		expect(skillState('next')).toBe('available')
		// Only one of its skills is still cold today.
		expect(planTierTest('tier')).toBeNull()
	})

	it('is no tier test when left halfway', () => {
		tiered()
		startSession(planTierTest('tier')!, 'tier')
		setClean(10)
		finish()
		expect(practiceLog.all()[0]!.items.map((i) => i.kind)).toEqual(['cold'])
	})

	it('reviews what is yours, the most faded first, and says theory from memory', () => {
		tiered()
		const trees = getTreeDefs()
		replaceTreeDefs({ cards: { ...trees.cards!, ticked: { a: '2026-01-01', b: '2026-02-20', facts: '2026-02-01' } } })
		expect(reviewable(skillsInView(), 'both')).toEqual(['a', 'facts', 'b'])
		editSkill('b', { more: true })
		editSkill('facts', { more: true })
		expect(reviewable(skillsInView(), 'physical')).toEqual(['a', 'b'])
		const steps = planReview(['facts', 'a'], 10)
		expect(steps.map((s) => [s.kind, s.minutes])).toEqual([['recall', 5], ['cold', 5]])
		startSession(steps)
		addTry(true)
		expect(practiceLog.all()[0]!.items).toMatchObject([{ nodeId: 'facts', kind: 'recall', how: 'fine' }])
		expect(freshOf('facts')).toBe(1)
	})
})
