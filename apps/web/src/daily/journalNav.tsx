import { useValue } from '@lifeboard/canvas'
import type { JournalPage } from '../app/useHashRoute'
import type { DailySetup, Day, DayPage, WeekPlan } from './model'
import { dailyPages, dailyWeeks, getSetup, setupAtom } from './store'

/** Where in the journal to go: a day's page, the list of weeks, or a week's review. Nothing is today. */
export interface JournalTarget {
	day?: Day
	page?: JournalPage
}

/** The journal's pages, at the start of every one's top bar. */
export function JournalSwitch({ at, onGo }: { at: 'day' | 'week'; onGo: (to: JournalTarget) => void }) {
	return (
		<nav className="lb-daily-seg lb-journal-switch lb-daily-noprint" aria-label="Journal">
			<button type="button" aria-current={at === 'day' ? 'page' : undefined} onClick={() => onGo({})}>
				Day
			</button>
			<button type="button" aria-current={at === 'week' ? 'page' : undefined} onClick={() => onGo({ page: 'weeks' })}>
				Week
			</button>
		</nav>
	)
}

/** The journal's stored data, followed as it changes. */
export function useJournalData(): { setup: DailySetup; pages: Readonly<Record<string, DayPage>>; plans: Readonly<Record<string, WeekPlan>> } {
	const setup = useValue('lifeboard:journal-setup-value', () => setupAtom.get() ?? getSetup(), [])
	const pages = useValue('lifeboard:journal-pages-value', () => dailyPages.get(), [])
	const plans = useValue('lifeboard:journal-weeks-value', () => dailyWeeks.get(), [])
	return { setup, pages, plans }
}
