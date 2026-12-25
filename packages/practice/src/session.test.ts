import { beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceTreeDefs } from '@lifeboard/skill-tree'
import { addTry, changes, finish, getSession, goToStep, leaveSession, resultOf, setClean, setRunning, startSession } from './session'
import { missingFor, skillState, standing, typeFromTest } from './skills'
import { coldStep, planInput, planSkillSession } from './plan'
import { practiceFields, practiceLog, putInList, readRules, skillsIn, moveInList } from './store'

const node = (nodeId: string, requires: string, kind = 'skill') => ({ nodeId, name: nodeId.toUpperCase(), kind, icon: '', sector: '', ring: '', requires })

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-03-02T10:00'))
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

describe('the skills of a field', () => {
	it('are the nodes ticked by hand, sorted by what their test asks for', () => {
		expect(planInput('cards').next.map((s) => s.nodeId)).toEqual(['grip'])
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
