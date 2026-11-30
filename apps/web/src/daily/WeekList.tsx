import { Check } from 'lucide-react'
import { JournalSwitch, useJournalData, type JournalTarget } from './journalNav'
import { WEEKDAYS, cycleLabel, cycleOf, daysOfWeek, habitRate, journalWeeks, reviewConfig, reviewState, shortDay, today, weekNumber, weekOf, weekRange } from './model'
import './daily.css'

/** Every week's review, newest first: what the week was, how much of it was done, and whether it was reviewed. */
export function WeekList({ onNavigate }: { onNavigate: (to: JournalTarget) => void }) {
	const { setup, pages, plans } = useJournalData()
	const now = today()
	const weeks = journalWeeks(pages, plans, now)
	const habits = reviewConfig(setup, 'habits')?.rows ?? []
	const prompts = reviewConfig(setup, 'reflection')?.prompts ?? []
	const reviewed = weeks.filter((week) => plans[week]?.reviewed).length
	return (
		<div className="lb-daily lb-week">
			<header className="lb-daily__top">
				<JournalSwitch at="week" onGo={onNavigate} />
				<div className="lb-daily__when">
					<strong>Weekly reviews</strong>
					<span className="lb-daily-faint">
						{weeks.length} week{weeks.length === 1 ? '' : 's'} · {reviewed} reviewed
					</span>
				</div>
				<div className="lb-daily__actions">
					<button type="button" className="lb-daily-btn lb-daily-btn--primary" onClick={() => onNavigate({ day: weekOf(now), page: 'week' })}>
						This week’s review
					</button>
				</div>
			</header>
			<div className="lb-week__body">
				<main className="lb-week__page">
					<ul className="lb-week-list">
						{weeks.map((week) => {
							const plan = plans[week]
							const days = daysOfWeek(week).map((d) => pages[d])
							const rate = habitRate(habits, days)
							const state = reviewState(plan, week, now)
							const line = prompts.map((p) => plan?.reflection[p.id]?.trim()).find(Boolean)
							const cycle = cycleOf(setup, plan)
							return (
								<li key={week}>
									<button type="button" className="lb-week-row" data-state={state} onClick={() => onNavigate({ day: week, page: 'week' })}>
										<span className="lb-week-row__when">
											<strong>Week {weekNumber(week)}</strong>
											<span className="lb-daily-faint">{weekRange(week)}</span>
										</span>
										<span className="lb-week-row__what">
											<span>{cycle ? cycleLabel(setup, cycle) : <span className="lb-daily-faint">No cycle set</span>}</span>
											<span className="lb-daily-faint lb-week-row__line">{line ?? `${days.filter(Boolean).length} of 7 days written`}</span>
										</span>
										<span className="lb-week-row__rate">
											{rate !== null && days.some(Boolean) && (
												<>
													<strong>{Math.round(rate * 100)}%</strong>
													<span className="lb-daily-faint">habits</span>
												</>
											)}
										</span>
										<span className="lb-week-state" data-state={state}>
											{state === 'done' ? (
												<>
													<Check size={12} aria-hidden="true" /> Reviewed {shortDay(plan!.reviewed!)}
												</>
											) : state === 'open' ? (
												`Open · due ${WEEKDAYS[setup.reviewDay]}`
											) : (
												'Not reviewed'
											)}
										</span>
									</button>
								</li>
							)
						})}
					</ul>
				</main>
			</div>
		</div>
	)
}
