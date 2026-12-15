import { useValue } from '@lifeboard/canvas'
import type { JournalPage } from '../app/useHashRoute'
import type { DailySetup, Day, DayPage, MonthPlan, WeekPlan } from './model'
import { dailyMonths, dailyPages, dailyWeeks, getSetup, setupAtom } from './store'

/** Where in the journal to go: a day's page, a list of reviews, or a week's or month's review. Nothing is today. */
export interface JournalTarget {
	day?: Day
	page?: JournalPage
}

/** The journal's pages, at the start of every one's top bar. */
export function JournalSwitch({ at, onGo }: { at: 'day' | 'week' | 'month' | 'life'; onGo: (to: JournalTarget) => void }) {
	return (
		<nav className="lb-daily-seg lb-journal-switch lb-daily-noprint" aria-label="Journal">
			<button type="button" aria-current={at === 'day' ? 'page' : undefined} onClick={() => onGo({})}>
				Day
			</button>
			<button type="button" aria-current={at === 'week' ? 'page' : undefined} onClick={() => onGo({ page: 'weeks' })}>
				Week
			</button>
			<button type="button" aria-current={at === 'month' ? 'page' : undefined} onClick={() => onGo({ page: 'months' })}>
				Month
			</button>
			<button type="button" aria-current={at === 'life' ? 'page' : undefined} onClick={() => onGo({ page: 'life' })}>
				Life
			</button>
		</nav>
	)
}

/** The journal's stored data, followed as it changes. */
export function useJournalData(): { setup: DailySetup; pages: Readonly<Record<string, DayPage>>; plans: Readonly<Record<string, WeekPlan>>; months: Readonly<Record<string, MonthPlan>> } {
	const setup = useValue('lifeboard:journal-setup-value', () => setupAtom.get() ?? getSetup(), [])
	const pages = useValue('lifeboard:journal-pages-value', () => dailyPages.get(), [])
	const plans = useValue('lifeboard:journal-weeks-value', () => dailyWeeks.get(), [])
	const months = useValue('lifeboard:journal-months-value', () => dailyMonths.get(), [])
	return { setup, pages, plans, months }
}
