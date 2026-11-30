import type { JournalPage } from '../app/useHashRoute'
import type { BoardMeta } from '../boards/boardIndex'
import { DailyScreen } from './DailyScreen'
import type { JournalTarget } from './journalNav'
import { MonthList, WeekList } from './WeekList'

export interface JournalScreenProps {
	day: string | undefined
	page: JournalPage | undefined
	boards: readonly BoardMeta[]
	onNavigate: (to: JournalTarget) => void
	onOpenBoard: (board: BoardMeta) => void
}

/** The journal: a day's page, a list of the weekly or the monthly reviews, or one week's or month's review. */
export default function JournalScreen({ day, page, boards, onNavigate, onOpenBoard }: JournalScreenProps) {
	if (page === 'weeks') return <WeekList onNavigate={onNavigate} />
	if (page === 'months') return <MonthList onNavigate={onNavigate} />
	return <DailyScreen day={day} kind={page === 'week' ? 'review' : page === 'month' ? 'month' : 'daily'} boards={boards} onNavigate={onNavigate} onOpenBoard={onOpenBoard} />
}
