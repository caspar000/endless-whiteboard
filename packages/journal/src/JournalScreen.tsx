import type { ExtensionPageProps } from '@lifeboard/node-kit'
import { useCallback, useMemo } from 'react'
import { DailyScreen } from './DailyScreen'
import { LifeScreen } from './LifeScreen'
import { journalPath, parseJournalPath, type JournalTarget } from './route'
import { MonthList, WeekList } from './WeekList'

/** The journal: a day's page, a list of the weekly or the monthly reviews, or one week's or month's review, or your life in weeks. */
export default function JournalScreen({ path, boards, onNavigate: navigate, onOpenBoard }: ExtensionPageProps) {
	const { day, page } = useMemo(() => parseJournalPath(path), [path])
	const onNavigate = useCallback((to: JournalTarget) => navigate(journalPath(to)), [navigate])
	if (page === 'weeks') return <WeekList onNavigate={onNavigate} />
	if (page === 'months') return <MonthList onNavigate={onNavigate} />
	if (page === 'life') return <LifeScreen onNavigate={onNavigate} />
	return <DailyScreen day={day} kind={page === 'week' ? 'review' : page === 'month' ? 'month' : 'daily'} boards={boards} onNavigate={onNavigate} onOpenBoard={onOpenBoard} />
}
