import { useValue } from '@lifeboard/canvas'
import type { DailySetup, Day, DayPage, MonthPlan, WeekPlan } from './model'
import { dailyMonths, dailyPages, dailyWeeks, getSetup } from './store'

/** The journal's stored data, followed as it changes. */
export function useJournalData(): { setup: DailySetup; pages: Readonly<Record<string, DayPage>>; plans: Readonly<Record<string, WeekPlan>>; months: Readonly<Record<string, MonthPlan>> } {
	const setup = useValue('lifeboard:journal-setup-value', () => getSetup(), [])
	const pages = useValue('lifeboard:journal-pages-value', () => dailyPages.get(), [])
	const plans = useValue('lifeboard:journal-weeks-value', () => dailyWeeks.get(), [])
	const months = useValue('lifeboard:journal-months-value', () => dailyMonths.get(), [])
	return { setup, pages, plans, months }
}
