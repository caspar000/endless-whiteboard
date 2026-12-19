import { Check, TriangleAlert } from 'lucide-react'
import { useDaily } from './context'
import { JOURNAL_SETTINGS_HASH } from './extension'
import {
	addMonths,
	cycleLabel,
	cycleOf,
	daysOfMonth,
	daysOfWeek,
	eveningCounts,
	habitRate,
	layoutFor,
	monthName,
	monthOf,
	reviewState,
	rowName,
	shortDay,
	squeezed,
	today,
	trackCell,
	trackTotal,
	weekNumber,
	weekRange,
	weekday,
	weeksOfMonth,
	type Day,
	type TrackRow,
	type Widget,
} from './model'
import { updateMonth, updateWeek } from './store'
import { Block, Cover, widgetTitle } from './widgets'

/** The monthly review's widgets, by type. The review is of the month its day is in; it plans the month after. */
export function MonthWidget({ widget }: { widget: Widget }) {
	switch (widget.type) {
		case 'monthPlan':
			return <NextMonth widget={widget} />
		case 'monthGoals':
			return <Goals widget={widget} />
		case 'monthWeeks':
			return <Weeks widget={widget} />
		case 'rotation':
			return <Rotation widget={widget} />
		case 'monthHabits':
			return <HabitCalendar widget={widget} />
		case 'monthNumbers':
			return <NumbersByWeek widget={widget} />
		case 'monthLogs':
			return <Logs widget={widget} />
		case 'monthPicks':
			return <Picks widget={widget} />
		case 'monthReflection':
			return <Reflection widget={widget} />
		default:
			return null
	}
}

function useMonth() {
	const { day, months } = useDaily()
	const month = monthOf(day)
	const next = addMonths(month, 1)
	return { month, next, weeks: weeksOfMonth(month), plan: months[month], nextPlan: months[next] }
}

/**
 * A row over a month. A habit's target is a week's, so a month's is that many times its weeks; a number
 * has no target here, since an average's is no bigger over a month and a sum's is not ours to guess.
 */
function monthRow(row: TrackRow, days: number): TrackRow {
	const { target, ...rest } = row
	return row.ref.kind === 'metric' ? rest : { ...rest, target: Math.round(((target ?? 7) * days) / 7) }
}

/* ------------------------------------------------------------------------------------ plan ahead */

/** The coming month's weeks, each given its cycle from a list. */
function NextMonth({ widget }: { widget: Widget }) {
	const { setup, plans } = useDaily()
	const { next } = useMonth()
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={monthName(next)}>
			{!setup.cycles.length && (
				<p className="lb-daily-empty">
					No cycles yet: <a href={JOURNAL_SETTINGS_HASH}>add them in the journal’s settings</a>.
				</p>
			)}
			<ul className="lb-month-plan">
				{weeksOfMonth(next).map((week) => (
					<li key={week}>
						<span>
							W{weekNumber(week)} <span className="lb-daily-faint">{weekRange(week)}</span>
						</span>
						<select
							className="lb-daily-select lb-daily-select--tiny"
							aria-label={`Cycle for week ${weekNumber(week)}`}
							value={plans[week]?.cycleId ?? ''}
							onChange={(e) => updateWeek(week, (w) => ({ ...w, cycleId: e.target.value }))}
						>
							<option value="">—</option>
							{setup.cycles.map((c) => (
								<option key={c.id} value={c.id}>
									{cycleLabel(setup, c)}
								</option>
							))}
						</select>
					</li>
				))}
			</ul>
		</Block>
	)
}

/**
 * One goal per area for the coming month, under the one set for this month a month ago. A month's goals
 * are shown on the creative cards of its weekly reviews.
 */
function Goals({ widget }: { widget: Widget }) {
	const { setup } = useDaily()
	const { next, plan, nextPlan } = useMonth()
	const areas = (widget.config.areaIds ?? setup.areas.map((a) => a.id)).flatMap((id) => setup.areas.find((a) => a.id === id) ?? [])
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`for ${monthName(next)}`}>
			{!areas.length && <p className="lb-daily-empty">No areas chosen: pick them in the Inspector.</p>}
			<div className="lb-month-goals">
				{areas.map((area) => (
					<label key={area.id}>
						<span className="lb-daily-label" style={{ color: area.color }}>
							{area.name}
						</span>
						<span className="lb-daily-faint">This month: {plan?.goals[area.id] || 'no goal set'}</span>
						<input
							className="lb-daily-input"
							value={nextPlan?.goals[area.id] ?? ''}
							placeholder="Next month’s goal"
							aria-label={`${area.name}: next month’s goal`}
							onChange={(e) => updateMonth(next, (m) => ({ ...m, goals: { ...m.goals, [area.id]: e.target.value } }))}
						/>
					</label>
				))}
			</div>
		</Block>
	)
}

/* ------------------------------------------------------------------------------------- look back */

/** The month's weekly reviews side by side: each week's cycle, whether it was reviewed, and what it wrote. */
function Weeks({ widget }: { widget: Widget }) {
	const { setup, plans, openReview } = useDaily()
	const { weeks } = useMonth()
	const now = today()
	const reviewed = weeks.filter((w) => plans[w]?.reviewed).length
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${reviewed} of ${weeks.length} reviewed · a week opens its review`}>
			<ol className="lb-month-weeks" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
				{weeks.map((week) => {
					const plan = plans[week]
					const state = reviewState(plan, week, now)
					// The questions the week was asked, as its own layout had them.
					const prompts = layoutFor(setup, week, 'review').find((w) => w.type === 'reflection')?.config.prompts ?? []
					const answers = prompts.flatMap((p) => {
						const text = plan?.reflection[p.id]?.trim()
						return text ? [{ id: p.id, question: p.text, text }] : []
					})
					return (
						<li key={week}>
							<button type="button" className="lb-month-week" onClick={() => openReview(week)} aria-label={`Open the review of week ${weekNumber(week)}`}>
								<strong>W{weekNumber(week)}</strong>
								<span className="lb-daily-faint">{weekRange(week)}</span>
							</button>
							<span className="lb-month-week__meta">
								<span>{cycleLabel(setup, cycleOf(setup, plan)) || 'No cycle set'}</span>
								<span className="lb-week-state" data-state={state}>
									{state === 'done' ? (
										<>
											<Check size={11} aria-hidden="true" /> Reviewed
										</>
									) : state === 'open' ? (
										'Open'
									) : (
										'Not reviewed'
									)}
								</span>
							</span>
							{answers.map((a) => (
								<p key={a.id}>
									<span className="lb-daily-label">{a.question}</span>
									{a.text}
								</p>
							))}
							{!answers.length && <p className="lb-daily-faint">Nothing written.</p>}
						</li>
					)
				})}
			</ol>
		</Block>
	)
}

/** How the month's evenings were shared between the areas, and whether that is working. */
function Rotation({ widget }: { widget: Widget }) {
	const { setup, plans } = useDaily()
	const { month, weeks, plan } = useMonth()
	const counts = eveningCounts(weeks.map((w) => plans[w]))
	const max = Math.max(1, ...setup.areas.map((a) => counts.get(a.id) ?? 0))
	const thin = squeezed(setup.areas, counts)
	const answer = (key: string, value: string) => updateMonth(month, (m) => ({ ...m, answers: { ...m.answers, [key]: m.answers[key] === value ? '' : value } }))
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={weeks.length ? `W${weekNumber(weeks[0]!)}–W${weekNumber(weeks.at(-1)!)}` : undefined}>
			<ul className="lb-review-bars">
				{setup.areas.map((a) => {
					const n = counts.get(a.id) ?? 0
					return (
						<li key={a.id}>
							<span>{a.name}</span>
							<span className="lb-review-bars__track">
								<span style={{ width: `${(n / max) * 100}%`, background: a.color }} />
							</span>
							<span className="lb-review-bars__n">{n}</span>
						</li>
					)
				})}
			</ul>
			{thin.map((a) => {
				const n = counts.get(a.id) ?? 0
				return (
					<p key={a.id} className="lb-review-warn">
						<TriangleAlert size={12} aria-hidden="true" /> {a.name} is getting squeezed: {n} evening{n === 1 ? '' : 's'} this month.
					</p>
				)
			})}
			<div className="lb-review-q">
				<span>Is the rotation working?</span>
				<div className="lb-daily-seg">
					{['Yes', 'Mostly', 'No'].map((v) => (
						<button key={v} type="button" aria-pressed={plan?.answers.working === v} onClick={() => answer('working', v)}>
							{v}
						</button>
					))}
				</div>
			</div>
			<div className="lb-review-q">
				<span>Is an area getting squeezed out?</span>
				<select className="lb-daily-select lb-daily-select--tiny" aria-label="Area getting squeezed out" value={plan?.answers.squeezed ?? ''} onChange={(e) => updateMonth(month, (m) => ({ ...m, answers: { ...m.answers, squeezed: e.target.value } }))}>
					<option value="">—</option>
					{['None', ...setup.areas.map((a) => a.name)].map((v) => (
						<option key={v} value={v}>
							{v}
						</option>
					))}
				</select>
			</div>
		</Block>
	)
}

/** Every day of the month, a row for each habit: a dot filled when it was done or written down. */
function HabitCalendar({ widget }: { widget: Widget }) {
	const { setup, pages, openDay } = useDaily()
	const { month } = useMonth()
	const days = daysOfMonth(month)
	const now = today()
	const rows = (widget.config.rows ?? []).map((row) => monthRow(row, days.length))
	const rate = habitRate(rows, days.map((d) => pages[d]))
	const written = days.filter((d) => pages[d]).length
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${rate === null ? '' : `${Math.round(rate * 100)}% done · `}${written} of ${days.length} days written`}>
			{!rows.length ? (
				<p className="lb-daily-empty">No rows yet: add them in the Inspector.</p>
			) : (
				<table className="lb-review-grid lb-month-grid">
					<thead>
						<tr>
							<th scope="col">Habit</th>
							{days.map((d) => (
								<th key={d} scope="col" data-monday={weekday(d) === 0 || undefined} aria-current={d === now ? 'date' : undefined}>
									<button type="button" onClick={() => openDay(d)} aria-label={`Open ${shortDay(d)}`}>
										{Number(d.slice(8))}
									</button>
								</th>
							))}
							<th scope="col">Total</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const cells = days.map((d) => trackCell(row, pages[d]))
							return (
								<tr key={row.id}>
									<th scope="row">{row.label || rowName(setup, row)}</th>
									{cells.map((c, i) => {
										const done = c.kind === 'number' || (c.kind === 'tick' && c.done)
										return (
											<td key={days[i]} data-monday={weekday(days[i]!) === 0 || undefined}>
												{c.kind === 'empty' ? '·' : <span className="lb-review-tick" data-done={done || undefined} role="img" aria-label={c.kind === 'number' ? String(c.value) : done ? 'Done' : 'Not done'} />}
											</td>
										)
									})}
									<td className="lb-review-grid__total">{trackTotal(setup, row, cells).text}</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			)}
		</Block>
	)
}

/** Each row's total week by week, and over the month's weeks together. */
function NumbersByWeek({ widget }: { widget: Widget }) {
	const { setup, pages } = useDaily()
	const { weeks } = useMonth()
	const rows = widget.config.rows ?? []
	const cells = (row: TrackRow, days: readonly Day[]) => days.map((d) => trackCell(row, pages[d]))
	const all = weeks.flatMap(daysOfWeek)
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta="from the daily pages">
			{!rows.length ? (
				<p className="lb-daily-empty">No rows yet: add them in the Inspector.</p>
			) : (
				<table className="lb-review-grid">
					<thead>
						<tr>
							<th scope="col">Number</th>
							{weeks.map((week) => (
								<th key={week} scope="col">
									W{weekNumber(week)}
								</th>
							))}
							<th scope="col">Month</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr key={row.id}>
								<th scope="row">{row.label || rowName(setup, row)}</th>
								{weeks.map((week) => (
									<td key={week}>{trackTotal(setup, row, cells(row, daysOfWeek(week))).text}</td>
								))}
								<td className="lb-review-grid__total">{trackTotal(setup, monthRow(row, all.length), cells(row, all)).text}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</Block>
	)
}

/** What the month's weeks logged, list by list. They are written in the weekly reviews. */
function Logs({ widget }: { widget: Widget }) {
	const { setup, plans } = useDaily()
	const { weeks } = useMonth()
	const lists = (widget.config.listIds ?? setup.logLists.map((l) => l.id)).flatMap((id) => setup.logLists.find((l) => l.id === id) ?? [])
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta="from the weekly reviews">
			{!lists.length && <p className="lb-daily-empty">No log lists: add one in a weekly review’s Logs.</p>}
			<div className="lb-review-logs">
				{lists.map((list) => {
					const rows = weeks.flatMap((week) => plans[week]?.logs[list.id] ?? [])
					return (
						<div key={list.id} className="lb-review-log">
							<span className="lb-daily-label">
								{list.name} · {rows.length}
							</span>
							<ul>
								{rows.map((row) => (
									<li key={row.id}>
										<span className="lb-review-log__title">{row.title}</span>
										<span className="lb-daily-faint">
											{[
												list.columns.includes('rating') && row.rating ? '★'.repeat(row.rating) : '',
												list.columns.includes('pages') && row.pages !== undefined ? `${row.pages} pp` : '',
												list.columns.includes('done') && row.done ? 'done' : '',
											]
												.filter(Boolean)
												.join(' · ')}
										</span>
									</li>
								))}
							</ul>
							{!rows.length && <span className="lb-daily-faint">Nothing logged.</span>}
						</div>
					)
				})}
			</div>
		</Block>
	)
}

/* --------------------------------------------------------------------------------------- reflect */

/** The month's daily picks: each one's cover, edged in its stamp's colour. A cover opens its day. */
function Picks({ widget }: { widget: Widget }) {
	const { setup, pages, openDay } = useDaily()
	const { month } = useMonth()
	const picks = daysOfMonth(month).flatMap((day) => Object.values(pages[day]?.picks ?? {}).map((pick) => ({ day, pick })))
	const liked = picks.filter((p) => p.pick.stamp === 'liked').length
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${picks.length} drawn${liked ? ` · ${liked} liked` : ''}`}>
			{!picks.length && <p className="lb-daily-empty">No picks drawn this month.</p>}
			<ul className="lb-month-picks">
				{picks.map(({ day, pick }) => (
					<li key={`${day}:${pick.source}:${pick.id}`}>
						<button
							type="button"
							className={pick.stamp ? `lb-review-stamp--${pick.stamp}` : undefined}
							data-stamped={pick.stamp ? '' : undefined}
							title={[pick.title, pick.creator, pick.stamp, pick.impression].filter(Boolean).join(' · ')}
							aria-label={`${pick.title}, ${shortDay(day)}${pick.stamp ? `, ${pick.stamp}` : ''}. Open the day`}
							onClick={() => openDay(day)}
						>
							<Cover src={pick.cover} alt="" />
						</button>
					</li>
				))}
			</ul>
		</Block>
	)
}

function Reflection({ widget }: { widget: Widget }) {
	const { setup } = useDaily()
	const { month, plan } = useMonth()
	const prompts = widget.config.prompts ?? []
	return (
		<Block title={widgetTitle(widget, setup.templates)}>
			{!prompts.length && <p className="lb-daily-empty">No questions yet: add them in the Inspector.</p>}
			<div className="lb-review-reflection">
				{prompts.map((p) => (
					<label key={p.id}>
						<span className="lb-daily-label">{p.text}</span>
						<textarea className="lb-daily-notes" value={plan?.reflection[p.id] ?? ''} onChange={(e) => updateMonth(month, (m) => ({ ...m, reflection: { ...m.reflection, [p.id]: e.target.value } }))} />
					</label>
				))}
			</div>
		</Block>
	)
}
