import { useMemo } from 'react'
import { Book } from './Book'
import { useJournalData } from './journalData'
import type { SheetNav } from './route'
import { LIFE_WEEKS, LIFE_YEARS, addDays, isDay, lifeWeek, lifeWeekStart, longDay, today, type Day } from './model'
import { Paper, PaperButtons, PaperProvider } from './Paper'
import { LIFE_SHEET } from './sheets'
import { updateSetup } from './store'

const COLUMNS = Array.from({ length: LIFE_WEEKS }, (_, i) => i)
const ROWS = Array.from({ length: LIFE_YEARS }, (_, i) => i)
const TOTAL = LIFE_YEARS * LIFE_WEEKS

/** The week numbers over the grid, as the poster has them: 1, then every fifth. */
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
export function LifeScreen({ at, onAt, onNavigate }: SheetNav) {
	const { setup } = useJournalData()
	const birthday = setup.birthday
	const now = today()
	const age = birthday ? lifeWeek(birthday, now) : null
	const lived = age ? Math.min(TOTAL, age.year * LIFE_WEEKS + age.week) : 0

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
		if (!age) return 'future'
		if (year < age.year || (year === age.year && week < age.week)) return 'past'
		return year === age.year && week === age.week ? 'now' : 'future'
	}

	const grid = (
		<>
			<div className="lb-life__axis lb-daily-faint">Week of the year →</div>
			<div className="lb-life__grid" role="img" aria-label={`A 90-year life in weeks, ${lived.toLocaleString()} of ${TOTAL.toLocaleString()} lived`}>
				<span className="lb-life__label lb-life__label--corner">Age</span>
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
		</>
	)
	const words = (
		<div className="lb-life__words">
			<h2 className="lb-nb__title">Your life in weeks</h2>
			<p>A box for every week of a 90-year life, a row to a year. The ones you have lived are filled in.</p>
			<label className="lb-life__born">
				<span>Born</span>
				<input className="lb-daily-input" type="date" max={now} value={birthday ?? ''} onChange={(e) => setBirthday(e.target.value)} aria-label="Birthday" />
			</label>
			{age ? (
				<dl className="lb-life__facts">
					<div>
						<dt>This week</dt>
						<dd>
							{(lived + 1).toLocaleString()} <span className="lb-daily-faint">of {TOTAL.toLocaleString()}</span>
						</dd>
					</div>
					<div>
						<dt>Age</dt>
						<dd>{age.year}</dd>
					</div>
					<div>
						<dt>Of 90 years</dt>
						<dd>{((lived / TOTAL) * 100).toFixed(1)}%</dd>
					</div>
				</dl>
			) : (
				<p className="lb-life__hint">Enter your birthday, and every week you have lived is filled in.</p>
			)}
		</div>
	)

	const head = (
		<header className="lb-daily__top">
			<div className="lb-daily__when">
				<strong>Your life in weeks</strong>
				<span className="lb-daily-faint">
					{TOTAL.toLocaleString()} weeks in {LIFE_YEARS} years
				</span>
			</div>
			<div className="lb-daily__actions">
				<PaperButtons />
			</div>
		</header>
	)

	return (
		<PaperProvider sheet={LIFE_SHEET} page={at} pages={2} locked={false}>
		<div className="lb-journal lb-daily lb-life">
			<div className="lb-daily__body">
				<Book at="life" head={head} onGo={onNavigate} pages={2} page={at} onPage={onAt}>
					{(page) => <Paper page={page}>{page === 0 ? words : grid}</Paper>}
				</Book>
			</div>
		</div>
		</PaperProvider>
	)
}
