import type { ExtensionPageProps } from '@lifeboard/node-kit'
import { useCallback, useMemo, useRef, useState } from 'react'
import { DailyScreen } from './DailyScreen'
import { LifeScreen } from './LifeScreen'
import { QuestScreen } from './QuestScreen'
import { QuestsScreen } from './QuestsScreen'
import { compareTargets, journalPath, parseJournalPath, type JournalTarget } from './route'
import { TurnProvider, useTurn } from './turn'
import { MonthList, WeekList } from './WeekList'
import '@fontsource-variable/literata/wght.css'
import '@fontsource-variable/literata/wght-italic.css'
import './daily.css'
import './notebook.css'

/** The last page of a sheet, however many it has. */
const END = Number.MAX_SAFE_INTEGER

/** The journal: one notebook with your quests, a day's pages, the weekly and the monthly reviews and their lists, and your life in weeks. */
export default function JournalScreen(props: ExtensionPageProps) {
	return (
		<TurnProvider>
			<Notebook {...props} />
		</TurnProvider>
	)
}

function Notebook({ path, boards, onNavigate: navigate, onOpenBoard }: ExtensionPageProps) {
	const target = useMemo(() => parseJournalPath(path), [path])
	const { turn } = useTurn()
	/** The page in view, by the address of the sheet it is in: a sheet opens at its start. */
	const [views, setViews] = useState<Record<string, number>>({})
	const at = views[path] ?? 0
	const onAt = useCallback((page: number) => setViews({ [path]: page }), [path])

	const now = useRef({ path, target })
	now.current = { path, target }
	const onNavigate = useCallback(
		(to: JournalTarget, end = false) => {
			const { path: from, target: here } = now.current
			const next = journalPath(to)
			if (next === from) return setViews({})
			turn(end ? -1 : compareTargets(here, to), () => {
				// The sheet being left keeps its page until the address changes.
				setViews((v) => ({ ...(from in v ? { [from]: v[from]! } : {}), [next]: end ? END : 0 }))
				navigate(next)
			})
		},
		[turn, navigate]
	)

	const { day, page, quest } = target
	const sheet = { at, onAt, onNavigate }
	if (page === 'quests' || page === 'archive') return <QuestsScreen key={page} archive={page === 'archive'} {...sheet} />
	if (page === 'quest' && quest) return <QuestScreen key={quest} questId={quest} boards={boards} {...sheet} />
	if (page === 'weeks') return <WeekList {...sheet} />
	if (page === 'months') return <MonthList {...sheet} />
	if (page === 'life') return <LifeScreen {...sheet} />
	return <DailyScreen {...sheet} day={day} kind={page === 'week' ? 'review' : page === 'month' ? 'month' : 'daily'} boards={boards} onOpenBoard={onOpenBoard} />
}
