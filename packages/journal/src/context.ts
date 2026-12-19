import { createContext, useContext } from 'react'
import type { BoardSummary } from '@lifeboard/node-kit'
import type { DailySetup, Day, DayPage, MonthPlan, WeekPlan } from './model'

/** What every widget on a page reads: the day, its page and week, and where to go from there. */
export interface DailyContextValue {
	setup: DailySetup
	day: Day
	/** The page the day shows (stored, or new with carried tasks): not stored until changed. */
	page: DayPage
	pages: Readonly<Record<string, DayPage>>
	plans: Readonly<Record<string, WeekPlan>>
	plan: WeekPlan | undefined
	months: Readonly<Record<string, MonthPlan>>
	/** The day's focus, an area id or ''. */
	focus: string
	editing: boolean
	boards: readonly BoardSummary[]
	updatePage: (change: (page: DayPage) => DayPage) => void
	openDay: (day: Day) => void
	openReview: (day: Day) => void
	openBoard: (board: BoardSummary) => void
}

export const DailyContext = createContext<DailyContextValue | null>(null)

export function useDaily(): DailyContextValue {
	const value = useContext(DailyContext)
	if (!value) throw new Error('useDaily must be used inside the daily page')
	return value
}
