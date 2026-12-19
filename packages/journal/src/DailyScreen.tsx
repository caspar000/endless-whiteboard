import { useValue } from '@lifeboard/canvas'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Pencil } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { BoardSummary } from '@lifeboard/node-kit'
import { Book } from './Book'
import { CyclePicker } from './CyclePicker'
import { DailyContext, type DailyContextValue } from './context'
import { EditorBody, useLayoutEditor, useSelectedInView } from './layoutEditor'
import type { JournalTarget, SheetNav } from './route'
import { PAGE_GRID, dayOfYear, pagesOf, WEEKDAYS, addDays, addMonths, dayTitle, focusOf, isDay, layoutFor, monthName, monthOf, monthState, newestMonth, pageFor, reviewState, sameWidgets, shortDay, today, weekNumber, weekOf, weekRange, weeksOfMonth, type Day, type DayPage, type PageKind, type Widget } from './model'
import { MonthWidget } from './monthWidgets'
import { SaveDialog } from './SaveDialog'
import { Paper, PaperButtons, PaperProvider } from './Paper'
import { SheetPage } from './SheetPage'
import { daySheet, monthSheet, weekSheet } from './sheets'
import { dayTabs, monthOfWeek, monthTabs, weekTabs } from './tabs'
import { ReviewWidget } from './reviewWidgets'
import { dailyMonths, dailyPages, dailyWeeks, getSetup, layoutDraft, updateMonth, updatePage, updateWeek, type LayoutDraft } from './store'
import { DailyWidget } from './widgets'

/** Where a page is in the journal, from which page it is and its own day. */
const targetOf = (kind: PageKind, day: Day): JournalTarget => (kind === 'daily' ? { day } : { day, page: kind === 'review' ? 'week' : 'month' })

export interface DailyScreenProps extends SheetNav {
	day: string | undefined
	/** Which page: the day's, or the review of the week or of the month the day is in. */
	kind?: PageKind
	boards: readonly BoardSummary[]
	onOpenBoard: (boardId: string) => void
}

/**
 * A day (DARK-17), a week's review or a month's: its pages in the notebook, between the Library and the
 * Inspector while the layout is being edited.
 */
export function DailyScreen({ day: routeDay, kind: mode = 'daily', boards, at, onAt, onNavigate: navigateNow, onOpenBoard }: DailyScreenProps) {
	const day = routeDay && isDay(routeDay) ? routeDay : today()
	const review = mode === 'review'
	const setup = useValue('lifeboard:daily-setup-value', () => getSetup(), [])
	const pages = useValue('lifeboard:daily-pages-value', () => dailyPages.get(), [])
	const plans = useValue('lifeboard:daily-weeks-value', () => dailyWeeks.get(), [])
	const months = useValue('lifeboard:daily-months-value', () => dailyMonths.get(), [])
	const draft = useValue('lifeboard:daily-layout-draft-value', () => layoutDraft.get(), [])
	/**
	 * The save question is open: asked by Done, or by leaving a page with unsaved changes, and `then` is
	 * what to do once it is answered.
	 */
	const [asking, setAsking] = useState<{ then?: () => void } | null>(null)

	const week = weekOf(day)
	const month = monthOf(day)
	/** The page's own day, which its layout and its draft are kept under: the day, the week's Monday, the month's first. */
	const pageDay = mode === 'daily' ? day : review ? week : month
	// The layout as saved, or as it is being changed: page edits wait in a draft until it is said
	// whether they are this page's alone or every page's after it too.
	const saved = layoutFor(setup, pageDay, mode)
	const ownDraft = draft?.kind === mode && draft.day === pageDay ? draft : null
	const widgets = ownDraft?.widgets ?? saved
	const grid = PAGE_GRID[mode]
	const listIds = useMemo(() => widgets.filter((w) => w.type === 'tasks' || w.type === 'focus').map((w) => w.id), [widgets])
	const page = useMemo(() => pageFor(pages, day, setup.carryTasks, listIds), [pages, day, setup.carryTasks, listIds])
	const plan = plans[week]
	const focus = focusOf(setup, plan, page, day)

	const setWidgets = (next: Widget[]) => {
		const base = ownDraft?.base ?? saved
		layoutDraft.set(sameWidgets(next, base) ? null : { kind: mode, day: pageDay, base, widgets: next })
	}
	const editor = useLayoutEditor({ setup, widgets, setWidgets, grid, page: at, onPage: onAt })
	const { editing, setEditing, clear } = editor
	const root = useSelectedInView(editor)
	useEffect(clear, [mode, clear])

	/** Going to another page asks about unsaved changes first. */
	const onNavigate = useCallback(
		(to: JournalTarget, end?: boolean) => {
			if (layoutDraft.get()) setAsking({ then: () => navigateNow(to, end) })
			else navigateNow(to, end)
		},
		[navigateNow]
	)
	const openDay = useCallback((d: Day) => onNavigate({ day: d }), [onNavigate])
	const openReview = useCallback((d: Day) => onNavigate({ day: weekOf(d), page: 'week' }), [onNavigate])

	const context = useMemo<DailyContextValue>(
		() => ({
			setup,
			day,
			page,
			pages,
			plans,
			plan,
			months,
			focus,
			editing,
			boards,
			updatePage: (change: (p: DayPage) => DayPage) => updatePage(day, change, page),
			openDay,
			openReview,
			openBoard: (board) => onOpenBoard(board.id),
		}),
		[setup, day, page, pages, plans, plan, months, focus, editing, boards, openDay, openReview, onOpenBoard]
	)

	const reviewDay = addDays(week, setup.reviewDay)
	const isToday = day === today()
	const now = today()
	// What the arrows step by and the title says, for the page it is on.
	const unit = mode === 'daily' ? 'day' : review ? 'week' : 'month'
	const step = (n: number) => targetOf(mode, mode === 'daily' ? addDays(day, n) : review ? addDays(week, 7 * n) : addMonths(month, n))
	const latest = mode === 'daily' ? now : review ? weekOf(now) : monthOf(now)
	/** A review of a week or a month still to come has nothing to look back on. */
	const atEnd = mode !== 'daily' && pageDay >= (review ? latest : newestMonth(now))
	const monthPlan = months[month]
	const state = review ? reviewState(plan, week, now) : monthState(monthPlan, month, now)
	const reviewedOn = review ? plan?.reviewed : monthPlan?.reviewed
	const setReviewed = (on: boolean) => {
		if (review) updateWeek(week, ({ reviewed: _, ...w }) => (on ? { ...w, reviewed: now } : w))
		else updateMonth(month, ({ reviewed: _, ...m }) => (on ? { ...m, reviewed: now } : m))
	}
	const monthWeeks = weeksOfMonth(month)
	const sheet = mode === 'daily' ? daySheet(day) : review ? weekSheet(week) : monthSheet(month)

	// Changes to a page left some other way than through the screen (the browser's Back, a link) are
	// asked about as soon as they are noticed.
	const stray = !!draft && (draft.day !== pageDay || draft.kind !== mode)
	const question = asking ?? (stray ? {} : null)
	const answer = (change: ((d: LayoutDraft) => void) | null) => {
		const pending = layoutDraft.get()
		if (pending && change) change(pending)
		layoutDraft.set(null)
		const then = asking?.then
		setAsking(null)
		then?.()
	}
	/** Done, or Save… when the page has changes: they are asked about first. */
	const finish = () => (editing && ownDraft ? setAsking({ then: () => setEditing(false) }) : setEditing(!editing))
	const keepEditing = () => {
		setAsking(null)
		if (stray && draft) navigateNow(targetOf(draft.kind, draft.day))
	}

	const head = (
		<header className="lb-daily__top">
			<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label={`Previous ${unit}`} onClick={() => onNavigate(step(-1))}>
				<ChevronLeft size={16} aria-hidden="true" />
			</button>
			<div className="lb-daily__when">
				{mode === 'daily' ? (
					<>
						<strong>{dayTitle(day)}</strong>
						<span className="lb-daily-faint">{[isToday && 'Today', `Week ${weekNumber(day)}`, day.slice(0, 4) !== now.slice(0, 4) && day.slice(0, 4)].filter(Boolean).join(' · ')}</span>
					</>
				) : review ? (
					<>
						<strong>Week {weekNumber(week)}</strong>
						<span className="lb-daily-faint">{weekRange(week)}</span>
					</>
				) : (
					<>
						<strong>{monthName(month)}</strong>
						<span className="lb-daily-faint">{monthWeeks.length ? `Weeks ${weekNumber(monthWeeks[0]!)}–${weekNumber(monthWeeks.at(-1)!)}` : ''}</span>
					</>
				)}
			</div>
			<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label={`Next ${unit}`} disabled={atEnd} onClick={() => onNavigate(step(1))}>
				<ChevronRight size={16} aria-hidden="true" />
			</button>
			<button type="button" className="lb-daily-linkbtn" disabled={pageDay === latest} onClick={() => onNavigate(mode === 'daily' ? {} : targetOf(mode, latest))}>
				{mode === 'daily' ? 'Today' : `This ${unit}`}
			</button>
			{mode !== 'daily' && (
				<span className="lb-week-state" data-state={state}>
					{state === 'done' ? (
						<>
							<Check size={12} aria-hidden="true" /> Reviewed {shortDay(reviewedOn!)}
						</>
					) : state === 'open' ? (
						review ? `Open · due ${WEEKDAYS[setup.reviewDay]}` : 'Open'
					) : (
						'Not reviewed'
					)}
				</span>
			)}
			{editing && <span className="lb-daily-pill">{`Editing ${mode === 'daily' ? 'this page' : 'the review'}${ownDraft ? ' · not saved' : ''}`}</span>}
			{editor.notice && (
				<span className="lb-daily-notice" role="status">
					{editor.notice}
				</span>
			)}
			<div className="lb-daily__actions">
				{mode !== 'month' && <CyclePicker setup={setup} week={week} />}
				{mode === 'daily' ? (
					<button type="button" className="lb-daily-btn" onClick={() => openReview(day)}>
						{plan?.reviewed ? <Check size={14} aria-hidden="true" /> : <CalendarDays size={14} aria-hidden="true" />} Weekly review{' '}
						<span className="lb-daily-faint">
							{plan?.reviewed ? 'done' : `${WEEKDAYS[setup.reviewDay]!.slice(0, 3)} ${Number(reviewDay.slice(8))}`}
						</span>
					</button>
				) : (
					<>
						<button type="button" className="lb-daily-btn" onClick={() => onNavigate({ page: review ? 'weeks' : 'months' })}>
							All {unit}s
						</button>
						{reviewedOn ? (
							<button type="button" className="lb-daily-btn" title={`Mark the ${unit} as not reviewed`} onClick={() => setReviewed(false)}>
								Reopen
							</button>
						) : (
							<button type="button" className="lb-daily-btn lb-daily-btn--primary" title={`Mark the ${unit} as reviewed in the list. It can still be changed.`} onClick={() => setReviewed(true)}>
								<Check size={14} aria-hidden="true" /> Finish review
							</button>
						)}
					</>
				)}
				<PaperButtons />
				{editing && ownDraft && (
					<button type="button" className="lb-daily-btn lb-daily-btn--save" onClick={() => layoutDraft.set(null)}>
						Discard changes
					</button>
				)}
				<button type="button" className={editing ? 'lb-daily-btn lb-daily-btn--primary lb-daily-btn--save' : 'lb-daily-btn lb-nb__tool'} aria-label={editing ? undefined : 'Edit layout'} onClick={finish}>
					{editing ? (
						ownDraft ? 'Save…' : 'Done'
					) : (
						<>
							<Pencil size={13} aria-hidden="true" /> <span>Edit layout</span>
						</>
					)}
				</button>
			</div>
		</header>
	)
	const index = mode === 'daily' ? dayTabs(setup, pages, plan, day) : review ? weekTabs(plans, monthOfWeek(week), week) : monthTabs(months, month, month)

	return (
		<DailyContext.Provider value={context}>
			<PaperProvider sheet={sheet} page={at} pages={pagesOf(mode)} locked={editing}>
			<div className={`lb-journal lb-daily lb-daily--${mode} ${editing ? 'lb-daily--editing' : 'lb-daily--clean'}`} data-panel={editor.panel} data-sheet={editing && editor.sheet ? '' : undefined} ref={root}>
				{editing && head}

				<EditorBody editor={editor} mode={mode} setup={setup} focus={focus} boards={boards} changed={!!ownDraft} onDone={finish} onDiscard={() => layoutDraft.set(null)}>
					<Book
						at={unit}
						head={head}
						index={index}
						editing={editing}
						onGo={onNavigate}
						pages={pagesOf(mode)}
						page={at}
						onPage={onAt}
						onPast={(direction) => onNavigate(step(direction), direction < 0)}
						canPast={(direction) => direction < 0 || !atEnd}
						numberOf={mode === 'daily' ? (p) => dayOfYear(day) * 2 - 1 + p : undefined}
					>
						{(p) => (
							<Paper key={pageDay} page={p}>
								<SheetPage page={p} {...editor.pageProps} render={(w) => (mode === 'daily' ? <DailyWidget widget={w} /> : review ? <ReviewWidget widget={w} /> : <MonthWidget widget={w} />)} />
							</Paper>
						)}
					</Book>
				</EditorBody>
				{question && draft && <SaveDialog kind={draft.kind} day={draft.day} onAnswer={answer} onCancel={keepEditing} stray={stray} />}
			</div>
			</PaperProvider>
		</DailyContext.Provider>
	)
}
