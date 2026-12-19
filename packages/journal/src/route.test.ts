import { describe, expect, it } from 'vitest'
import { journalPath, parseJournalPath, type JournalTarget } from './route'

describe('the journal’s addresses', () => {
	it('reads back what it writes', () => {
		const places: JournalTarget[] = [{}, { day: '2026-11-24' }, { day: '2026-11-23', page: 'week' }, { day: '2026-12-01', page: 'month' }, { page: 'weeks' }, { page: 'months' }, { page: 'life' }]
		for (const place of places) expect(parseJournalPath(journalPath(place))).toEqual(place)
	})

	it('opens a weekly review linked to before the journal had pages', () => {
		expect(parseJournalPath('2026-11-29/review')).toEqual({ day: '2026-11-29', page: 'week' })
	})

	it('is today for anything it can’t read', () => {
		expect(parseJournalPath('week')).toEqual({})
		expect(parseJournalPath('not/a-day')).toEqual({})
	})
})
