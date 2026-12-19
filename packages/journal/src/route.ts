import { isDay, today, type Day } from './model'

/** A journal page that isn't a day's: the list of weeks or of months, one week's or month's review, or your life in weeks. */
export type JournalPage = 'weeks' | 'week' | 'months' | 'month' | 'life'

/** Where in the journal to go: a day's page, a list of reviews, or a week's or month's review. Nothing is today. */
export interface JournalTarget {
	day?: Day
	page?: JournalPage
}

/**
 * Reads the part of the address the journal owns (`ExtensionPageProps.path`): a day, `week` and `month`
 * for the current reviews, `week/<day>`, `month/<day>`, `weeks`, `months` or `life`. `<day>/review` is a week's review from when the daily page
 * was all there was. Anything else is today.
 */
export function parseJournalPath(path: string): JournalTarget {
	if (path === 'weeks' || path === 'months' || path === 'life' || path === 'week' || path === 'month') return { page: path }
	const [first = '', second = ''] = path.split('/')
	if ((first === 'week' || first === 'month') && isDay(second)) return { day: second, page: first }
	if (isDay(first)) return second === 'review' ? { day: first, page: 'week' } : { day: first }
	return {}
}

export function journalPath({ day, page }: JournalTarget): string {
	if (page === 'weeks' || page === 'months' || page === 'life') return page
	if (!day) return page ?? ''
	return page ? `${page}/${day}` : day
}

/** The journal's id as an extension's page, the first part of its address. */
export const JOURNAL_PAGE_ID = 'journal'

/** A place in the journal as a link. */
export function journalHash(to: JournalTarget): string {
	const path = journalPath(to)
	return path ? `#/${JOURNAL_PAGE_ID}/${path}` : `#/${JOURNAL_PAGE_ID}`
}

/** What a sheet of the notebook is told: the page of it in view, and how to go elsewhere. */
export interface SheetNav {
	at: number
	onAt: (page: number) => void
	/** `end` opens the sheet at its last page: turning back from the one after it. */
	onNavigate: (to: JournalTarget, end?: boolean) => void
}

const SECTIONS: Record<JournalPage | 'day', number> = { day: 0, weeks: 1, week: 1, months: 2, month: 2, life: 3 }

/** Which way the pages turn to go from one place to another: 1 towards the end of the notebook, -1 back. */
export function compareTargets(from: JournalTarget, to: JournalTarget): 1 | -1 {
	const section = (t: JournalTarget) => SECTIONS[t.page ?? 'day']
	if (section(from) !== section(to)) return section(to) > section(from) ? 1 : -1
	// A list comes before its reviews. No day is today, or this week or month.
	const place = (t: JournalTarget) => (t.page === 'weeks' || t.page === 'months' ? '' : (t.day ?? today()))
	return place(to) >= place(from) ? 1 : -1
}
