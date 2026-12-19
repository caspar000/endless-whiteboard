import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Book, pagesInView } from './Book'
import { useJournalData } from './journalData'
import type { SheetNav } from './route'
import { monthOfWeek, monthTabs, weekTabs, type PageIndex } from './tabs'
import {
	WEEKDAYS,
	cycleLabel,
	cycleOf,
	daysOfMonth,
	daysOfWeek,
	habitRate,
	journalMonths,
	journalWeeks,
	layoutFor,
	monthName,
	monthOf,
	monthState,
	reviewState,
	shortDay,
	today,
	weekNumber,
	weekOf,
	weekRange,
	weeksOfMonth,
	type Day,
	type DayPage,
	type ReviewState,
	type TrackRow,
	type WidgetType,
} from './model'

/** One review in a list: when it was, what it was about, how much of its habits was done, and where it stands. */
interface Row {
	day: Day
	name: string
	when: string
	what: ReactNode
	/** The first thing written in it, or what there is to say of it without one. */
	line: string
	rate: number | null
	state: ReviewState
	reviewed?: Day
	/** What an open review's chip says. */
	open: string
}

/** How many reviews a page lists, and how many fit under the heading of the first. */
const PER_PAGE = 10
const FIRST_PAGE = 9

/** The reviews of a kind, newest first, over as many pages as they need. */
function ReviewList({ section, title, unit, current, index, rows, at, onAt, onNavigate }: SheetNav & { section: 'week' | 'month'; title: string; unit: string; current: Day; index: PageIndex; rows: readonly Row[] }) {
	const reviewed = rows.filter((r) => r.state === 'done').length
	const full = 1 + Math.ceil(Math.max(0, rows.length - FIRST_PAGE) / PER_PAGE)
	const pages = full + (full % 2)
	const onPage = (page: number) => (page ? rows.slice(FIRST_PAGE + (page - 1) * PER_PAGE, FIRST_PAGE + page * PER_PAGE) : rows.slice(0, FIRST_PAGE))
	const head = (
		<header className="lb-daily__top">
			<div className="lb-daily__when">
				<strong>{title}</strong>
				<span className="lb-daily-faint">
					{rows.length} {unit}
					{rows.length === 1 ? '' : 's'} · {reviewed} reviewed
				</span>
			</div>
			<div className="lb-daily__actions">
				<button type="button" className="lb-daily-btn lb-daily-btn--primary" onClick={() => onNavigate({ day: current, page: section })}>
					This {unit}’s review
				</button>
			</div>
		</header>
	)
	return (
		<div className="lb-journal lb-daily lb-week">
			<div className="lb-daily__body">
				<Book at={section} head={head} index={index} onGo={onNavigate} pages={pages} page={pagesInView(at, pages, true)[0]!} onPage={onAt}>
					{(page) => (
						<div className="lb-week-page">
							{page === 0 && <h2 className="lb-nb__title">{title}</h2>}
							<ul className="lb-week-list">
								{onPage(page).map((row) => (
									<li key={row.day}>
										<button type="button" className="lb-week-row" data-state={row.state} onClick={() => onNavigate({ day: row.day, page: section })}>
											<span className="lb-week-row__top">
												<strong>{row.name}</strong>
												<span className="lb-daily-faint">{row.when}</span>
												{row.rate !== null && (
													<span className="lb-week-row__rate">
														<strong>{Math.round(row.rate * 100)}%</strong> habits
													</span>
												)}
											</span>
											<span className="lb-week-row__what">
												{row.what} <span className="lb-daily-faint">· {row.line}</span>
											</span>
											<span className="lb-week-state" data-state={row.state}>
												{row.state === 'done' ? (
													<>
														<Check size={12} aria-hidden="true" /> Reviewed {shortDay(row.reviewed!)}
													</>
												) : row.state === 'open' ? (
													row.open
												) : (
													'Not reviewed'
												)}
											</span>
										</button>
									</li>
								))}
							</ul>
						</div>
					)}
				</Book>
			</div>
		</div>
	)
}

/** The share of habits done over some days, or none when no page of them was written. */
const rateOver = (rows: readonly TrackRow[], pages: readonly (DayPage | undefined)[]) => (pages.some(Boolean) ? habitRate(rows, pages) : null)

/** Every week's review, newest first. Each is read with the layout it had, so an old one says what it said. */
export function WeekList(nav: SheetNav) {
	const { setup, pages, plans } = useJournalData()
	const now = today()
	const rows = journalWeeks(pages, plans, now).map((week): Row => {
		const plan = plans[week]
		const part = (type: WidgetType) => layoutFor(setup, week, 'review').find((w) => w.type === type)?.config
		const days = daysOfWeek(week).map((d) => pages[d])
		const cycle = cycleOf(setup, plan)
		const written = (part('reflection')?.prompts ?? []).map((p) => plan?.reflection[p.id]?.trim()).find(Boolean)
		return {
			day: week,
			name: `Week ${weekNumber(week)}`,
			when: weekRange(week),
			what: cycle ? cycleLabel(setup, cycle) : <span className="lb-daily-faint">No cycle set</span>,
			line: written ?? `${days.filter(Boolean).length} of 7 days written`,
			rate: rateOver(part('habits')?.rows ?? [], days),
			state: reviewState(plan, week, now),
			reviewed: plan?.reviewed,
			open: `Open · due ${WEEKDAYS[setup.reviewDay]}`,
		}
	})
	return <ReviewList section="week" title="Weekly reviews" unit="week" current={weekOf(now)} index={weekTabs(plans, monthOfWeek(weekOf(now)))} rows={rows} {...nav} />
}

/** Every month's review, newest first. */
export function MonthList(nav: SheetNav) {
	const { setup, pages, plans, months } = useJournalData()
	const now = today()
	const rows = journalMonths(pages, plans, now).map((month): Row => {
		const plan = months[month]
		const part = (type: WidgetType) => layoutFor(setup, month, 'month').find((w) => w.type === type)?.config
		const weeks = weeksOfMonth(month)
		const days = daysOfMonth(month)
		const written = (part('monthReflection')?.prompts ?? []).map((p) => plan?.reflection[p.id]?.trim()).find(Boolean)
		// A habit's target is a week's: over a month it is that many times the month's weeks (`monthWidgets`).
		const habits = (part('monthHabits')?.rows ?? []).map((r) => ({ ...r, target: Math.round(((r.target ?? 7) * days.length) / 7) }))
		const reviewed = weeks.filter((w) => plans[w]?.reviewed).length
		return {
			day: month,
			name: monthName(month),
			when: weeks.length ? `Weeks ${weekNumber(weeks[0]!)}–${weekNumber(weeks.at(-1)!)}` : '',
			what: `${reviewed} of ${weeks.length} weeks reviewed`,
			line: written ?? `${days.filter((d) => pages[d]).length} of ${days.length} days written`,
			rate: rateOver(habits, days.map((d) => pages[d])),
			state: monthState(plan, month, now),
			reviewed: plan?.reviewed,
			open: 'Open',
		}
	})
	return <ReviewList section="month" title="Monthly reviews" unit="month" current={monthOf(now)} index={monthTabs(months, now)} rows={rows} {...nav} />
}
