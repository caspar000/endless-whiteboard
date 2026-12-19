import { isDay, today, type Day } from './model'
import { journalQuests, questsInOrder } from './quests'

/**
 * A journal page that isn't a day's: the quests' contents, their archive or one quest, the list of weeks or
 * of months, one week's or month's review, or your life in weeks.
 */
export type JournalPage = 'quests' | 'archive' | 'quest' | 'weeks' | 'week' | 'months' | 'month' | 'life'

/** Where in the journal to go: a day's page, a quest, a list of reviews, or a week's or month's review. Nothing is today. */
export interface JournalTarget {
	day?: Day
	page?: JournalPage
	/** Which quest, for the page `quest`. */
	quest?: string
}

/**
 * Reads the part of the address the journal owns (`ExtensionPageProps.path`): a day, `week` and `month`
 * for the current reviews, `week/<day>`, `month/<day>`, `weeks`, `months`, `life`, `quests`,
 * `quests/archive` or `quest/<id>`. `<day>/review` is a week's review from when the daily page was all
 * there was. Anything else is today.
 */
export function parseJournalPath(path: string): JournalTarget {
	if (path === 'weeks' || path === 'months' || path === 'life' || path === 'week' || path === 'month') return { page: path }
	const [first = '', second = ''] = path.split('/')
	if (first === 'quests') return { page: second === 'archive' ? 'archive' : 'quests' }
	if (first === 'quest' && second) return { page: 'quest', quest: second }
	if ((first === 'week' || first === 'month') && isDay(second)) return { day: second, page: first }
	if (isDay(first)) return second === 'review' ? { day: first, page: 'week' } : { day: first }
	return {}
}

export function journalPath({ day, page, quest }: JournalTarget): string {
	if (page === 'quests') return page
	if (page === 'archive') return 'quests/archive'
	if (page === 'quest') return quest ? `quest/${quest}` : 'quests'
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

const SECTIONS: Record<JournalPage | 'day', number> = { quests: 0, archive: 1, quest: 2, day: 3, weeks: 4, week: 4, months: 5, month: 5, life: 6 }

/** Which way the pages turn to go from one place to another: 1 towards the end of the notebook, -1 back. */
export function compareTargets(from: JournalTarget, to: JournalTarget): 1 | -1 {
	const section = (t: JournalTarget) => SECTIONS[t.page ?? 'day']
	if (section(from) !== section(to)) return section(to) > section(from) ? 1 : -1
	if (from.page === 'quest' && to.page === 'quest') {
		const ids = questsInOrder(journalQuests.get()).map((q) => q.questId)
		return ids.indexOf(to.quest ?? '') >= ids.indexOf(from.quest ?? '') ? 1 : -1
	}
	// A list comes before its reviews. No day is today, or this week or month.
	const place = (t: JournalTarget) => (t.page === 'weeks' || t.page === 'months' ? '' : (t.day ?? today()))
	return place(to) >= place(from) ? 1 : -1
}
