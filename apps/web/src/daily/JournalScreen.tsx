import type { JournalPage } from '../app/useHashRoute'
import type { BoardMeta } from '../boards/boardIndex'
import { DailyScreen } from './DailyScreen'
import type { JournalTarget } from './journalNav'
import { isDay, today } from './model'
import { WeekList } from './WeekList'
import { WeekReview } from './WeekReview'

export interface JournalScreenProps {
	day: string | undefined
	page: JournalPage | undefined
	boards: readonly BoardMeta[]
	onNavigate: (to: JournalTarget) => void
	onOpenBoard: (board: BoardMeta) => void
}

/** The journal: a day's page, the list of weekly reviews, or one week's review. */
export default function JournalScreen({ day, page, boards, onNavigate, onOpenBoard }: JournalScreenProps) {
	if (page === 'weeks') return <WeekList onNavigate={onNavigate} />
	if (page === 'week') return <WeekReview day={day && isDay(day) ? day : today()} onNavigate={onNavigate} />
	return <DailyScreen day={day} boards={boards} onNavigate={onNavigate} onOpenBoard={onOpenBoard} />
}
