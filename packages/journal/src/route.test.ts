import { describe, expect, it } from 'vitest'
import { compareTargets, journalPath, parseJournalPath, type JournalTarget } from './route'

describe('the journal’s addresses', () => {
	it('reads back what it writes', () => {
		const places: JournalTarget[] = [{}, { day: '2026-11-24' }, { day: '2026-11-23', page: 'week' }, { day: '2026-12-01', page: 'month' }, { page: 'week' }, { page: 'month' }, { page: 'weeks' }, { page: 'months' }, { page: 'life' }, { page: 'quests' }, { page: 'archive' }, { page: 'quest', quest: 'qabc123' }]
		for (const place of places) expect(parseJournalPath(journalPath(place))).toEqual(place)
	})

	it('opens a weekly review linked to before the journal had pages', () => {
		expect(parseJournalPath('2026-11-29/review')).toEqual({ day: '2026-11-29', page: 'week' })
	})

	it('opens the quests for a quest with no id', () => {
		expect(journalPath({ page: 'quest' })).toBe('quests')
		expect(compareTargets({}, { page: 'quests' })).toBe(-1)
	})

	it('is today for anything it can’t read', () => {
		expect(parseJournalPath('year')).toEqual({})
		expect(parseJournalPath('not/a-day')).toEqual({})
	})

	it('turns the pages towards the end or back, by bookmark and then by date', () => {
		expect(compareTargets({ day: '2026-11-24' }, { day: '2026-11-25' })).toBe(1)
		expect(compareTargets({ day: '2026-11-24' }, { day: '2026-11-23' })).toBe(-1)
		expect(compareTargets({ day: '2026-11-24' }, { page: 'week' })).toBe(1)
		expect(compareTargets({ page: 'life' }, { page: 'months' })).toBe(-1)
		expect(compareTargets({ day: '2026-11-23', page: 'week' }, { page: 'weeks' })).toBe(-1)
	})
})
