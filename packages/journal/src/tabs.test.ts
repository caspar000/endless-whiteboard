import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSetup } from './model'
import { addQuest, journalQuests, questsInOrder, setQuestState, trackQuest, updateQuest } from './quests'
import { dayTabs, monthOfWeek, monthTabs, questTabs, weekTabs } from './tabs'

// A Saturday.
beforeEach(() => {
	vi.useFakeTimers({ now: new Date(2026, 11, 19, 12) })
	journalQuests.replace({})
})
afterEach(() => void vi.useRealTimers())

describe('the tabs on the right edge', () => {
	it('are the days of the week in view', () => {
		const { tabs } = dayTabs(defaultSetup(), {}, undefined, '2026-12-16')
		expect(tabs.map((t) => t.name)).toEqual(['M 14', 'T 15', 'W 16', 'T 17', 'F 18', 'S 19', 'S 20'])
		expect(tabs.filter((t) => t.current).map((t) => t.id)).toEqual(['2026-12-16'])
		expect(tabs[5]!.note).toBe('Today')
	})

	it('are the month’s weeks and the year’s months, going nowhere for those to come', () => {
		const weeks = weekTabs({}, '2026-12-01', '2026-12-14').tabs
		expect(weeks.map((t) => [t.name, !!t.to])).toEqual([['Week 49', true], ['Week 50', true], ['Week 51', true], ['Week 52', false], ['Week 53', false]])
		const months = monthTabs({}, '2025-05-01').tabs
		expect(months).toHaveLength(12)
		expect(months.every((t) => t.to && !t.current)).toBe(true)
		// A week is in its Thursday's month.
		expect(monthOfWeek('2026-11-30')).toBe('2026-12-01')
	})

	it('are the quests going on, the tracked one first, and the one in view when it is over', () => {
		const [flat, bike] = [addQuest('main'), addQuest('side')]
		updateQuest(flat, (q) => ({ ...q, title: 'Find a flat' }))
		updateQuest(bike, (q) => ({ ...q, title: 'Repair the bicycle' }))
		trackQuest(bike)
		const labels = (here?: string) => questTabs(questsInOrder(journalQuests.get()), here).tabs.map((t) => t.label)
		expect(labels()).toEqual(['Tracked: Repair the bicycle', 'Quest: Find a flat'])
		setQuestState(bike, 'done')
		expect(labels()).toEqual(['Quest: Find a flat'])
		expect(labels(bike)).toContain('Quest: Repair the bicycle')
	})
})
