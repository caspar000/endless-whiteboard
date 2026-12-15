import type { JournalPage } from '../app/useHashRoute'
import type { BoardMeta } from '../boards/boardIndex'
import { DailyScreen } from './DailyScreen'
import { JOURNAL_SETTINGS_HASH, useJournalEnabled } from './extension'
import type { JournalTarget } from './journalNav'
import { LifeScreen } from './LifeScreen'
import { MonthList, WeekList } from './WeekList'

export interface JournalScreenProps {
	day: string | undefined
	page: JournalPage | undefined
	boards: readonly BoardMeta[]
	onNavigate: (to: JournalTarget) => void
	onOpenBoard: (board: BoardMeta) => void
}

/** The journal: a day's page, a list of the weekly or the monthly reviews, or one week's or month's review, or your life in weeks. */
export default function JournalScreen({ day, page, boards, onNavigate, onOpenBoard }: JournalScreenProps) {
	if (!useJournalEnabled()) {
		return (
			<div className="lb-board__loading">
				<p>
					The journal is switched off. <a href={JOURNAL_SETTINGS_HASH}>Switch it on in Settings</a>; nothing in it was deleted.
				</p>
			</div>
		)
	}
	if (page === 'weeks') return <WeekList onNavigate={onNavigate} />
	if (page === 'months') return <MonthList onNavigate={onNavigate} />
	if (page === 'life') return <LifeScreen onNavigate={onNavigate} />
	return <DailyScreen day={day} kind={page === 'week' ? 'review' : page === 'month' ? 'month' : 'daily'} boards={boards} onNavigate={onNavigate} onOpenBoard={onOpenBoard} />
}
