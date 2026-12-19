import { beforeEach, describe, expect, it } from 'vitest'
import { PAGE_GRID, fits, today } from './model'
import {
	activeQuests,
	addErrand,
	addQuest,
	deleteQuest,
	doneErrands,
	endedQuests,
	journalErrands,
	journalQuests,
	nextObjective,
	openErrands,
	questProgress,
	questsInOrder,
	readErrand,
	readQuest,
	setQuestState,
	tickErrand,
	tickObjective,
	trackQuest,
	trackedQuest,
	updateQuest,
	type Quest,
} from './quests'
import { compareTargets } from './route'
import { journalSheets, putItem, questSheet } from './sheets'

beforeEach(() => {
	journalQuests.replace({})
	journalErrands.replace({})
	journalSheets.replace({})
})
const quest = (id: string) => journalQuests.one(id)!
const withObjectives = (id: string, objectives: Quest['objectives']) => updateQuest(id, (q) => ({ ...q, objectives }))

describe('a quest', () => {
	it('starts with everything about it on the left page and the right one open, and reads back as it was', () => {
		const q = quest(addQuest('main'))
		expect(q.widgets.map((w) => w.type)).toEqual(['questTitle', 'questDescription', 'questObjectives', 'questReward'])
		expect(q.widgets.every((w) => w.col + w.w <= 2 && fits(q.widgets, w, PAGE_GRID.quest, w.id))).toBe(true)
		expect(readQuest(JSON.parse(JSON.stringify(q)) as Record<string, unknown>)).toEqual(q)
	})
	it('reads what it can of a record', () => {
		expect(readQuest({ title: 'No id' })).toBeNull()
		expect(readQuest({ questId: 'q', state: 'won', objectives: [{ id: 'a', text: 'See it', done: 'yes' }, { id: 'a' }, null], widgets: [{ id: 'w', type: 'tasks' }], started: '2026-12-01' })).toEqual({
			questId: 'q', title: '', kind: 'main', description: '', objectives: [{ id: 'a', text: 'See it' }], reward: '', state: 'active', started: '2026-12-01', order: 0, widgets: [],
		})
	})
	it('counts the objectives it needs, and names the next one', () => {
		const id = addQuest('side')
		expect(questProgress(quest(id))).toBeNull()
		withObjectives(id, [{ id: 'a', text: 'Ask around', optional: true }, { id: 'b', text: 'See it' }, { id: 'c', text: 'Sign' }])
		expect(nextObjective(quest(id))?.id).toBe('b')
		updateQuest(id, (q) => tickObjective(tickObjective(q, 'b'), 'c'))
		expect(quest(id).objectives[1]).toEqual({ id: 'b', text: 'See it', done: today() })
		expect(questProgress(quest(id))).toEqual({ done: 2, of: 2 })
		expect(nextObjective(quest(id))?.id).toBe('a')
		// The last tick doesn't finish it.
		expect(quest(id).state).toBe('active')
		updateQuest(id, (q) => tickObjective(q, 'b'))
		expect(quest(id).objectives[1]).toEqual({ id: 'b', text: 'See it' })
	})
	it('is tracked one at a time, and no longer once it is over', () => {
		const [a, b] = [addQuest('main'), addQuest('side')]
		trackQuest(a)
		trackQuest(b)
		expect(quest(a).tracked).toBeUndefined()
		expect(trackedQuest(journalQuests.get())?.questId).toBe(b)
		setQuestState(b, 'failed')
		expect(trackedQuest(journalQuests.get())).toBeUndefined()
		expect(quest(b)).toMatchObject({ state: 'failed', ended: today() })
		setQuestState(b, 'active')
		expect(quest(b)).not.toHaveProperty('ended')
	})
	it('comes in the notebook by kind, the finished ones last', () => {
		const [a, b, c] = [addQuest('side'), addQuest('main'), addQuest('main')]
		;[a, b, c].forEach((id, order) => updateQuest(id, (q) => ({ ...q, order })))
		setQuestState(b, 'done')
		const all = journalQuests.get()
		expect(questsInOrder(all).map((q) => q.questId)).toEqual([c, a, b])
		expect(activeQuests(all, 'main').map((q) => q.questId)).toEqual([c])
		expect(endedQuests(all).map((q) => q.questId)).toEqual([b])
		expect(compareTargets({ page: 'quest', quest: c }, { page: 'quest', quest: a })).toBe(1)
		expect(compareTargets({ page: 'quest', quest: b }, { page: 'quest', quest: a })).toBe(-1)
	})
	it('takes what is on its paper with it when it is deleted', () => {
		const id = addQuest('main')
		putItem(questSheet(id), { id: 't', kind: 'text', page: 1, x: 16, y: 16, w: 100, text: 'Words' })
		deleteQuest(id)
		expect(journalQuests.get()).toEqual({})
		expect(journalSheets.get()).toEqual({})
	})
})

describe('an errand', () => {
	it('goes to the archive with the day it was done, and comes back unticked', () => {
		addErrand('Buy strings')
		const [errand] = openErrands(journalErrands.get())
		tickErrand(errand!.errandId)
		expect(openErrands(journalErrands.get())).toEqual([])
		expect(openErrands(journalErrands.get(), new Set([errand!.errandId]))).toHaveLength(1)
		expect(doneErrands(journalErrands.get())).toEqual([{ ...errand, done: today() }])
		tickErrand(errand!.errandId)
		expect(openErrands(journalErrands.get())).toEqual([errand])
		expect(readErrand({ text: 'No id' })).toBeNull()
	})
})
