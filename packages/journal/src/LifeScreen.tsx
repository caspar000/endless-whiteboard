import { useMemo } from 'react'
import { JournalSwitch, useJournalData } from './journalNav'
import type { JournalTarget } from './route'
import { LIFE_WEEKS, LIFE_YEARS, addDays, isDay, lifeWeek, lifeWeekStart, longDay, today, type Day } from './model'
import { updateSetup } from './store'
import './daily.css'

const COLUMNS = Array.from({ length: LIFE_WEEKS }, (_, i) => i)
const ROWS = Array.from({ length: LIFE_YEARS }, (_, i) => i)
const TOTAL = LIFE_YEARS * LIFE_WEEKS

/** The week numbers over the grid, as the poster prints them: 1, then every fifth. */
const weekLabel = (week: number) => (week === 0 || (week + 1) % 5 === 0 ? String(week + 1) : '')

function setBirthday(value: string): void {
	updateSetup((setup) => {
		const next = { ...setup }
		if (isDay(value)) next.birthday = value
		else delete next.birthday
		return next
	})
}

/**
 * Your life in weeks: a row for each year of a 90-year life, a box for each week of it, and every week
 * since the day you were born filled in. The birthday is kept in the journal's setup.
 */
export function LifeScreen({ onNavigate }: { onNavigate: (to: JournalTarget) => void }) {
	const { setup } = useJournalData()
	const birthday = setup.birthday
	const now = today()
	const at = birthday ? lifeWeek(birthday, now) : null
	const lived = at ? Math.min(TOTAL, at.year * LIFE_WEEKS + at.week) : 0

	// Each box's dates, for its tooltip. Only redone when the birthday or the day changes.
	const titles = useMemo(() => {
		if (!birthday) return null
		return ROWS.map((year) =>
			COLUMNS.map((week) => {
				const start: Day = lifeWeekStart(birthday, year, week)
				const end = week === LIFE_WEEKS - 1 ? addDays(lifeWeekStart(birthday, year + 1, 0), -1) : addDays(start, 6)
				return `Age ${year}, week ${week + 1}: ${longDay(start)} – ${longDay(end)}`
			})
		)
	}, [birthday])

	const state = (year: number, week: number) => {
		if (!at) return 'future'
		if (year < at.year || (year === at.year && week < at.week)) return 'past'
		return year === at.year && week === at.week ? 'now' : 'future'
	}

	return (
		<div className="lb-daily lb-week lb-life">
			<header className="lb-daily__top">
				<JournalSwitch at="life" onGo={onNavigate} />
				<div className="lb-daily__when">
					<strong>Your life in weeks</strong>
					<span className="lb-daily-faint">
						{at
							? `Week ${(lived + 1).toLocaleString()} of ${TOTAL.toLocaleString()} · age ${at.year} · ${((lived / TOTAL) * 100).toFixed(1)}% of 90 years`
							: `${TOTAL.toLocaleString()} weeks in 90 years`}
					</span>
				</div>
				<div className="lb-daily__actions">
					<label className="lb-life__born">
						<span className="lb-daily-faint">Born</span>
						<input className="lb-daily-input" type="date" max={now} value={birthday ?? ''} onChange={(e) => setBirthday(e.target.value)} aria-label="Birthday" />
					</label>
				</div>
			</header>
			<div className="lb-week__body">
				<main className="lb-week__page lb-life__page">
					{!birthday && <p className="lb-life__hint">Enter your birthday above, and every week you have lived is filled in.</p>}
					<div className="lb-life__axis lb-daily-faint">Week of the year →</div>
					<div className="lb-life__grid" role="img" aria-label={`A 90-year life in weeks, ${lived.toLocaleString()} of ${TOTAL.toLocaleString()} lived`}>
						<span className="lb-life__label lb-life__label--corner">Age ↓</span>
						{COLUMNS.map((week) => (
							<span key={week} className="lb-life__label">
								{weekLabel(week)}
							</span>
						))}
						{ROWS.map((year) => (
							<div key={year} className="lb-life__row">
								<span className="lb-life__label lb-life__label--year">{year % 5 === 0 ? year : ''}</span>
								{COLUMNS.map((week) => (
									<span key={week} className="lb-life__week" data-state={state(year, week)} title={titles?.[year]?.[week]} />
								))}
							</div>
						))}
					</div>
				</main>
			</div>
		</div>
	)
}
