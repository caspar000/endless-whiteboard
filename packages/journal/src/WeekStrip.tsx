import { useValue } from '@lifeboard/canvas'
import { ChevronDown, Settings2, Star } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { JOURNAL_SETTINGS_HASH } from './extension'
import { WEEKDAYS, WEEKDAY_LETTERS, cycleLabel, cycleOf, dayProgress, daysOfWeek, focusOf, today, weekNumber, weekRange, type DailySetup, type Day, type DayPage } from './model'
import { dailyWeeks, updateWeek } from './store'

/** A week's seven days, each with its area and how much of it is done, and the week's cycle. */
export function WeekStrip({
	setup,
	week,
	day,
	pages,
	onDay,
}: {
	setup: DailySetup
	week: Day
	/** The day whose page is open, or none on the week's review. */
	day: Day | undefined
	pages: Readonly<Record<string, DayPage>>
	onDay: (day: Day) => void
}) {
	const plans = useValue('lifeboard:daily-weeks-strip', () => dailyWeeks.get(), [])
	const plan = plans[week]
	const cycle = cycleOf(setup, plan)
	const [open, setOpen] = useState(false)
	const now = today()
	return (
		<section className="lb-daily-week" aria-label="Week overview">
			<div className="lb-daily-week__cycle">
				<button type="button" className="lb-daily-week__cyclebtn" aria-expanded={open} aria-label={`Week ${weekNumber(week)}, ${cycleLabel(setup, cycle)}. Change the week's cycle`} onClick={() => setOpen(!open)}>
					<strong>Week {weekNumber(week)}</strong>
					<span className="lb-daily-faint">·</span>
					<span>{cycle ? cycleLabel(setup, cycle) : 'Set the cycle'}</span>
					<ChevronDown size={14} aria-hidden="true" />
				</button>
				<span className="lb-daily-faint">{weekRange(week)}</span>
				{open && (
					<div className="lb-daily-pop" role="dialog" aria-label="Week cycle">
						<p className="lb-daily-faint">Pick this week’s cycle by hand. Its days take its areas in turn.</p>
						{setup.cycles.map((c) => (
							<button
								key={c.id}
								type="button"
								className="lb-daily-pop__item"
								aria-pressed={plan?.cycleId === c.id}
								onClick={() => {
									updateWeek(week, (w) => ({ ...w, cycleId: c.id }))
									setOpen(false)
								}}
							>
								{cycleLabel(setup, c)}
							</button>
						))}
						<button
							type="button"
							className="lb-daily-pop__item"
							aria-pressed={!plan?.cycleId}
							onClick={() => {
								updateWeek(week, (w) => ({ ...w, cycleId: '' }))
								setOpen(false)
							}}
						>
							No cycle this week
						</button>
						{!setup.cycles.length && <p className="lb-daily-faint">No cycles yet.</p>}
						<a className="lb-daily-pop__item lb-daily-pop__link" href={JOURNAL_SETTINGS_HASH}>
							<Settings2 size={14} aria-hidden="true" /> Edit areas and cycles
						</a>
					</div>
				)}
			</div>
			<div className="lb-daily-week__days" role="group" aria-label="Days of this week">
				{daysOfWeek(week).map((d, i) => {
					const area = setup.areas.find((a) => a.id === focusOf(setup, plan, pages[d], d))
					// A day still to come has nothing done, even when its page is there already (its pick is drawn the day before).
					const progress = d > now ? null : dayProgress(setup, pages[d], d, area?.id ?? '')
					return (
						<button
							key={d}
							type="button"
							className="lb-daily-day"
							data-today={d === now ? '' : undefined}
							aria-pressed={d === day}
							style={area ? ({ '--area': area.color } as CSSProperties) : undefined}
							aria-label={`${WEEKDAYS[i]} ${d}${d === now ? ', today' : ''}${i === setup.reviewDay ? ', review day' : ''}${area ? `, focus ${area.name}` : ''}${progress === null ? ', no page yet' : `, ${Math.round(progress * 100)}% done`}`}
							onClick={() => onDay(d)}
						>
							<span className="lb-daily-day__top">
								<span>
									{WEEKDAY_LETTERS[i]}
									{d === now && <span className="lb-daily-day__today"> · Today</span>}
									{i === setup.reviewDay && <Star className="lb-daily-day__star" size={10} aria-hidden="true" fill="currentColor" />}
								</span>
								{area && <span style={{ color: area.color }}>{area.name.toUpperCase()}</span>}
							</span>
							<span className="lb-daily-day__bottom">
								<span className="lb-daily-day__num">{Number(d.slice(8))}</span>
								<Ring value={progress} />
							</span>
						</button>
					)
				})}
			</div>
		</section>
	)
}

function Ring({ value }: { value: number | null }) {
	const r = 7
	const c = 2 * Math.PI * r
	return (
		<span className="lb-daily-ring">
			<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
				<circle cx="10" cy="10" r={r} className="lb-daily-ring__track" />
				{value !== null && <circle cx="10" cy="10" r={r} className="lb-daily-ring__value" strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 10 10)" />}
			</svg>
			<span className="lb-daily-faint">{value === null ? '—' : `${Math.round(value * 100)}%`}</span>
		</span>
	)
}
