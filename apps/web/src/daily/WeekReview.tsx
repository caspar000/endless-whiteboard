import { Check, ChevronLeft, ChevronRight, Settings2, Star, TriangleAlert, X } from 'lucide-react'
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { JournalSwitch, useJournalData, type JournalTarget } from './journalNav'
import {
	WEEKDAYS,
	WEEKDAY_LETTERS,
	addDays,
	cycleLabel,
	cycleOf,
	dayProgress,
	daysOfWeek,
	eveningCounts,
	focusOf,
	habitRate,
	newId,
	reviewConfig,
	reviewState,
	rowName,
	shortDay,
	squeezed,
	staleTasks,
	today,
	trackCell,
	trackTotal,
	trackTrend,
	weekNumber,
	weekOf,
	weekRange,
	type DailySetup,
	type Day,
	type DayPage,
	type LogRow,
	type ReviewWidgetType,
	type TrackRow,
	type WeekPlan,
	type WeekTask,
	type WidgetConfig,
} from './model'
import { ReviewSettings } from './ReviewSettings'
import { updatePage, updateWeek } from './store'
import { Cover } from './widgets'
import './daily.css'

/** What every part of the review reads: the setup, the stored pages and plans, and the week reviewed. */
interface Data {
	setup: DailySetup
	pages: Readonly<Record<string, DayPage>>
	plans: Readonly<Record<string, WeekPlan>>
	week: Day
}

const STEPS = ['Look back', 'Reflect', 'Plan next week'] as const

/** A carried task shows in the review once it is this many days old. */
const STALE_DAYS = 7

/**
 * A week's review: a page read from top to bottom in the order the review is done. First what the
 * daily pages recorded, then what you write about it, then next week's plan. Finishing it marks the
 * week as reviewed.
 */
export function WeekReview({ day, onNavigate }: { day: Day; onNavigate: (to: JournalTarget) => void }) {
	const { setup, pages, plans } = useJournalData()
	const [settings, setSettings] = useState(false)
	const steps = useRef<(HTMLElement | null)[]>([])
	const week = weekOf(day)
	const now = today()
	const plan = plans[week]
	const state = reviewState(plan, week, now)
	const data: Data = { setup, pages, plans, week }
	const part = (type: ReviewWidgetType) => reviewConfig(setup, type)
	const habits = part('habits')?.rows ?? []
	const tiles = part('numbers')?.rows ?? []
	const reflection = part('reflection')
	const creative = part('creative')
	const logs = part('logs')
	const nextWeek = part('nextWeek')
	const rotation = part('rotation')
	const openDay = (d: Day) => onNavigate({ day: d })
	const step = (i: number) => (el: HTMLElement | null) => {
		steps.current[i] = el
	}
	return (
		<div className="lb-daily lb-week" data-settings={settings ? '' : undefined}>
			<header className="lb-daily__top">
				<JournalSwitch at="week" onGo={onNavigate} />
				<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label="Previous week" onClick={() => onNavigate({ day: addDays(week, -7), page: 'week' })}>
					<ChevronLeft size={16} aria-hidden="true" />
				</button>
				<div className="lb-daily__when">
					<strong>
						Week {weekNumber(week)} · {weekRange(week)}
					</strong>
					<span className="lb-daily-faint">{cycleLabel(setup, cycleOf(setup, plan))}</span>
				</div>
				<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label="Next week" disabled={week >= weekOf(now)} onClick={() => onNavigate({ day: addDays(week, 7), page: 'week' })}>
					<ChevronRight size={16} aria-hidden="true" />
				</button>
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
				<div className="lb-daily__actions">
					<button type="button" className="lb-daily-btn" onClick={() => onNavigate({ page: 'weeks' })}>
						All weeks
					</button>
					<button type="button" className="lb-daily-btn" aria-pressed={settings} onClick={() => setSettings(!settings)}>
						<Settings2 size={14} aria-hidden="true" /> Settings
					</button>
				</div>
			</header>
			<div className="lb-week__body">
				<main className="lb-week__page">
					<nav className="lb-week-steps" aria-label="Steps of the review">
						{STEPS.map((label, i) => (
							<button key={label} type="button" onClick={() => steps.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
								{i + 1} · {label}
							</button>
						))}
					</nav>

					<Step n={1} title={STEPS[0]} hint="Filled in from the daily pages, nothing to type." innerRef={step(0)}>
						<Tiles data={data} rows={tiles} habits={habits} />
						<Days data={data} picks={!!part('picks')} onDay={openDay} />
						{habits.length > 0 && <HabitGrid data={data} rows={habits} onDay={openDay} />}
						<ThisWeekTasks data={data} />
					</Step>

					<Step n={2} title={STEPS[1]} hint="The only part you write." innerRef={step(1)}>
						{reflection && <Reflection data={data} config={reflection} />}
						{creative && <Creative data={data} config={creative} />}
						{logs && <Logs data={data} config={logs} />}
					</Step>

					<Step n={3} title={STEPS[2]} hint={`Week ${weekNumber(addDays(week, 7))} · ${weekRange(addDays(week, 7))}`} innerRef={step(2)}>
						{nextWeek && <NextWeek data={data} config={nextWeek} rotation={rotation} />}
						<LeftOver data={data} />
						{part('weeklyTasks') && <NextTasks data={data} />}
					</Step>

					<footer className="lb-week-finish">
						{plan?.reviewed ? (
							<>
								<span className="lb-daily-faint">Reviewed on {shortDay(plan.reviewed)}. It can still be changed.</span>
								<button type="button" className="lb-daily-btn" onClick={() => updateWeek(week, ({ reviewed: _, ...w }) => w)}>
									Reopen
								</button>
							</>
						) : (
							<>
								<span className="lb-daily-faint">Finishing marks the week as reviewed in the list. It can still be changed.</span>
								<button type="button" className="lb-daily-btn lb-daily-btn--primary" onClick={() => updateWeek(week, (w) => ({ ...w, reviewed: now }))}>
									Finish review
								</button>
							</>
						)}
					</footer>
				</main>
				{settings && <ReviewSettings setup={setup} onClose={() => setSettings(false)} />}
			</div>
		</div>
	)
}

function Step({ n, title, hint, innerRef, children }: { n: number; title: string; hint: string; innerRef: (el: HTMLElement | null) => void; children: ReactNode }) {
	return (
		<section className="lb-week-step" ref={innerRef} aria-label={title}>
			<h2>
				<span className="lb-week-step__n">{n}</span>
				{title}
				<small>{hint}</small>
			</h2>
			{children}
		</section>
	)
}

/** A part of the review: a heading, a note on its right, and what it holds. */
function Card({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
	return (
		<section className="lb-week-card" aria-label={title}>
			<header>
				<h3 className="lb-daily-label">{title}</h3>
				{meta !== undefined && <span className="lb-daily-faint">{meta}</span>}
			</header>
			{children}
		</section>
	)
}

const percent = (rate: number) => `${Math.round(rate * 100)}%`

/* ------------------------------------------------------------------------------------- look back */

/** The week's headline numbers, each against the week before. */
function Tiles({ data: { setup, pages, week }, rows, habits }: { data: Data; rows: readonly TrackRow[]; habits: readonly TrackRow[] }) {
	const now = daysOfWeek(week).map((d) => pages[d])
	const before = daysOfWeek(addDays(week, -7)).map((d) => pages[d])
	const hadBefore = before.some(Boolean)
	const rate = habitRate(habits, now)
	const rateBefore = habitRate(habits, before)
	const total = (row: TrackRow, days: readonly (DayPage | undefined)[]) => trackTotal(setup, row, days.map((p) => trackCell(row, p)))
	if (rate === null && !rows.length) return null
	return (
		<ul className="lb-week-tiles">
			{rate !== null && (
				<li>
					<span className="lb-daily-label">Habits done</span>
					<strong>{percent(rate)}</strong>
					{hadBefore && rateBefore !== null && <span className="lb-daily-faint">{percent(rateBefore)} last week</span>}
				</li>
			)}
			{rows.map((row) => {
				const last = total(row, before)
				return (
					<li key={row.id}>
						<span className="lb-daily-label">{row.label || rowName(setup, row)}</span>
						<strong>{total(row, now).text}</strong>
						{hadBefore && last.value !== null && <span className="lb-daily-faint">{last.text} last week</span>}
					</li>
				)
			})}
		</ul>
	)
}

/** The seven days: each one's focus, how much of it was done, and its pick. A day opens its page. */
function Days({ data: { setup, pages, plans, week }, picks, onDay }: { data: Data; picks: boolean; onDay: (day: Day) => void }) {
	const now = today()
	return (
		<Card title="The days" meta="A day opens its page">
			<div className="lb-week-days">
				{daysOfWeek(week).map((d, i) => {
					const page = pages[d]
					const area = setup.areas.find((a) => a.id === focusOf(setup, plans[week], page, d))
					const progress = d > now ? null : dayProgress(setup, page, d, area?.id ?? '')
					const pick = Object.values(page?.picks ?? {})[0]
					return (
						<button key={d} type="button" className="lb-week-day" onClick={() => onDay(d)} aria-label={`Open ${WEEKDAYS[i]} ${shortDay(d)}`}>
							<span className="lb-week-day__head">
								<span>
									{WEEKDAY_LETTERS[i]} {Number(d.slice(8))}
								</span>
								<span className="lb-daily-faint">{progress === null ? '—' : percent(progress)}</span>
							</span>
							<span className="lb-week-bar">
								<span style={{ width: percent(progress ?? 0) }} />
							</span>
							<span className="lb-week-area">
								{area ? (
									<>
										<i style={{ background: area.color }} />
										{area.name}
									</>
								) : (
									<span className="lb-daily-faint">No focus</span>
								)}
							</span>
							{picks && pick && (
								<>
									<Cover src={pick.cover} alt="" />
									<span className="lb-week-day__pick">{pick.title}</span>
									{pick.stamp && <span className={`lb-review-stamp lb-review-stamp--${pick.stamp}`}>{pick.stamp}</span>}
									{pick.impression && <span className="lb-week-day__note">{pick.impression}</span>}
								</>
							)}
						</button>
					)
				})}
			</div>
		</Card>
	)
}

/** How many weeks a habit row's trend covers, this one included. */
const TREND_WEEKS = 4

function HabitGrid({ data: { setup, pages, week }, rows, onDay }: { data: Data; rows: readonly TrackRow[]; onDay: (day: Day) => void }) {
	const days = daysOfWeek(week)
	return (
		<Card title="Habits and numbers" meta={`The last column is the ${TREND_WEEKS} weeks up to this one`}>
			<div className="lb-week-scroll">
				<table className="lb-week-grid">
					<thead>
						<tr>
							<th scope="col">
								<span className="lb-week-sr">Habit</span>
							</th>
							{days.map((d, i) => (
								<th key={d} scope="col">
									<button type="button" className="lb-daily-linkbtn" onClick={() => onDay(d)} aria-label={`Open ${WEEKDAYS[i]} ${shortDay(d)}`}>
										{WEEKDAY_LETTERS[i]}
									</button>
								</th>
							))}
							<th scope="col" className="lb-week-grid__total">
								Week
							</th>
							<th scope="col" className="lb-week-grid__trend">
								{TREND_WEEKS} weeks
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const cells = days.map((d) => trackCell(row, pages[d]))
							const metric = row.ref.kind === 'metric' ? setup.metrics.find((m) => row.ref.kind === 'metric' && m.id === row.ref.id) : undefined
							return (
								<tr key={row.id}>
									<th scope="row">{row.label || rowName(setup, row)}</th>
									{cells.map((c, i) => (
										<td key={days[i]}>
											{c.kind === 'tick' ? (
												<span className="lb-week-tick" data-done={c.done || undefined} role="img" aria-label={c.done ? 'Done' : 'Not done'} />
											) : c.kind === 'number' ? (
												c.value
											) : (
												<span className="lb-daily-faint">·</span>
											)}
										</td>
									))}
									<td className="lb-week-grid__total">{trackTotal(setup, row, cells).text}</td>
									<td className="lb-week-grid__trend">
										<Trend values={trackTrend(setup, row, pages, week, TREND_WEEKS)} line={metric?.total === 'avg'} />
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			</div>
		</Card>
	)
}

/**
 * A row's last weeks, the newest on the right and marked. Counts and sums are bars from zero; an
 * average is a line between its lowest and highest, since a kilo's change is nothing against a bar of 78.
 */
function Trend({ values, line }: { values: readonly (number | null)[]; line: boolean }) {
	const known = values.filter((v): v is number => v !== null)
	if (!known.length) return <span className="lb-daily-faint">—</span>
	const step = 14
	const width = values.length * step
	const last = values.length - 1
	const label = values.map((v) => v ?? 'nothing').join(', ')
	if (line) {
		const lo = Math.min(...known)
		const hi = Math.max(...known)
		const points = values.flatMap((v, i) => (v === null ? [] : [{ i, x: i * step + step / 2, y: 15 - ((v - lo) / (hi - lo || 1)) * 12 }]))
		const end = points.find((p) => p.i === last)
		return (
			<svg className="lb-week-trend" width={width} height={18} role="img" aria-label={label}>
				<polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
				{end && <circle cx={end.x} cy={end.y} r={3} />}
			</svg>
		)
	}
	const max = Math.max(...known, 1)
	return (
		<svg className="lb-week-trend" width={width} height={18} role="img" aria-label={label}>
			{values.map((v, i) => {
				if (v === null) return null
				const h = Math.max(2, Math.round((v / max) * 16))
				return <rect key={i} x={i * step + 2} y={18 - h} width={step - 4} height={h} rx={2} data-now={i === last || undefined} />
			})}
		</svg>
	)
}

/** The tasks set for this week, to tick off. What is left is kept or dropped in the plan below. */
function ThisWeekTasks({ data: { plans, week } }: { data: Data }) {
	const tasks = plans[week]?.tasks ?? []
	if (!tasks.length) return null
	return (
		<Card title="This week’s tasks" meta={`${tasks.filter((t) => t.done).length} of ${tasks.length} done`}>
			<ul className="lb-daily-checks">
				{tasks.map((t) => (
					<li key={t.id} className="lb-daily-check" data-done={t.done || undefined}>
						<label>
							<input type="checkbox" checked={t.done} onChange={() => updateWeek(week, (w) => ({ ...w, tasks: w.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) }))} />
							<span className="lb-daily-check__text">{t.text}</span>
						</label>
					</li>
				))}
			</ul>
		</Card>
	)
}

/* --------------------------------------------------------------------------------------- reflect */

const FOLLOWED = ['Did it', 'Partly', 'No'] as const

/**
 * Your questions for the week. The answer to the last one a week ago is shown back first, with whether
 * it was done: a change written down and never looked at again changes nothing.
 */
function Reflection({ data: { plans, week }, config }: { data: Data; config: WidgetConfig }) {
	const prompts = config.prompts ?? []
	const plan = plans[week]
	const last = prompts.at(-1)
	const promised = last ? plans[addDays(week, -7)]?.reflection[last.id]?.trim() : ''
	if (!prompts.length) return null
	return (
		<>
			{last && promised && (
				<div className="lb-week-callout">
					<p>
						<span className="lb-daily-label">Last week, under {last.text}</span>
						{promised}
					</p>
					<div className="lb-daily-seg" role="group" aria-label="Was it done?">
						{FOLLOWED.map((v) => (
							<button key={v} type="button" aria-pressed={plan?.answers.followed === v} onClick={() => updateWeek(week, (w) => ({ ...w, answers: { ...w.answers, followed: w.answers.followed === v ? '' : v } }))}>
								{v}
							</button>
						))}
					</div>
				</div>
			)}
			<Card title="Reflection">
				<div className="lb-week-fields">
					{prompts.map((p) => (
						<label key={p.id}>
							<span className="lb-daily-label">{p.text}</span>
							<textarea
								className="lb-week-text"
								value={plan?.reflection[p.id] ?? ''}
								placeholder={p === last ? 'Shown back to you in next week’s review' : undefined}
								onChange={(e) => updateWeek(week, (w) => ({ ...w, reflection: { ...w.reflection, [p.id]: e.target.value } }))}
							/>
						</label>
					))}
				</div>
			</Card>
		</>
	)
}

/** Each area's goal, what was done and what is next. A week's goal is what the week before wrote as next. */
function Creative({ data: { setup, plans, week }, config }: { data: Data; config: WidgetConfig }) {
	const areas = (config.areaIds ?? setup.areas.map((a) => a.id)).flatMap((id) => setup.areas.find((a) => a.id === id) ?? [])
	const plan = plans[week]
	const before = plans[addDays(week, -7)]
	const cycle = cycleOf(setup, plan)
	if (!areas.length) return null
	return (
		<Card title="Creative progress" meta="A goal left empty is what you wrote as next a week ago">
			<div className="lb-week-creative">
				{areas.map((area) => {
					const note = plan?.creative[area.id] ?? { goal: '', done: '', next: '' }
					const set = (field: 'goal' | 'done' | 'next', value: string) => updateWeek(week, (w) => ({ ...w, creative: { ...w.creative, [area.id]: { ...note, ...w.creative[area.id], [field]: value } } }))
					return (
						<div key={area.id} className="lb-week-creative__card">
							<span className="lb-week-area lb-week-area--head">
								<i style={{ background: area.color }} />
								{area.name}
								{cycle?.areaIds.includes(area.id) && <span className="lb-daily-faint"> · this week</span>}
							</span>
							{(['goal', 'done', 'next'] as const).map((field) => (
								<label key={field}>
									<span className="lb-daily-faint">{field[0]!.toUpperCase() + field.slice(1)}</span>
									<input className="lb-daily-input" value={note[field]} placeholder={field === 'goal' ? before?.creative[area.id]?.next : undefined} aria-label={`${area.name} ${field}`} onChange={(e) => set(field, e.target.value)} />
								</label>
							))}
						</div>
					)
				})}
			</div>
		</Card>
	)
}

function Logs({ data: { setup, plans, week }, config }: { data: Data; config: WidgetConfig }) {
	const lists = (config.listIds ?? setup.logLists.map((l) => l.id)).flatMap((id) => setup.logLists.find((l) => l.id === id) ?? [])
	const plan = plans[week]
	const set = (listId: string, change: (rows: LogRow[]) => LogRow[]) => updateWeek(week, (w) => ({ ...w, logs: { ...w.logs, [listId]: change(w.logs[listId] ?? []) } }))
	if (!lists.length) return null
	return (
		<Card title="Logs">
			<div className="lb-review-logs">
				{lists.map((list) => (
					<div key={list.id} className="lb-review-log">
						<span className="lb-daily-label">{list.name}</span>
						<ul>
							{(plan?.logs[list.id] ?? []).map((row) => (
								<li key={row.id}>
									<span className="lb-review-log__title">{row.title}</span>
									{list.columns.includes('rating') && <Stars value={row.rating ?? 0} onChange={(rating) => set(list.id, (r) => r.map((x) => (x.id === row.id ? { ...x, rating } : x)))} />}
									{list.columns.includes('pages') && (
										<input
											className="lb-daily-input lb-daily-input--number"
											type="number"
											aria-label={`Pages of ${row.title}`}
											placeholder="pp"
											value={row.pages ?? ''}
											onChange={(e) => set(list.id, (r) => r.map((x) => (x.id === row.id ? { ...x, pages: e.target.value === '' ? undefined : Number(e.target.value) } : x)))}
										/>
									)}
									{list.columns.includes('done') && (
										<label className="lb-daily-faint">
											<input type="checkbox" checked={!!row.done} onChange={() => set(list.id, (r) => r.map((x) => (x.id === row.id ? { ...x, done: !x.done } : x)))} /> Done
										</label>
									)}
									<button type="button" className="lb-daily-iconbtn" aria-label={`Remove ${row.title}`} onClick={() => set(list.id, (r) => r.filter((x) => x.id !== row.id))}>
										<X size={11} aria-hidden="true" />
									</button>
								</li>
							))}
						</ul>
						<AddRow label={`Add to ${list.name}`} onAdd={(title) => set(list.id, (r) => [...r, { id: newId('l'), title }])} />
					</div>
				))}
			</div>
		</Card>
	)
}

/** A line to type and press Enter on. */
function AddRow({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
	const [text, setText] = useState('')
	return (
		<input
			className="lb-daily-input"
			placeholder={`${label}, press Enter`}
			aria-label={label}
			value={text}
			onChange={(e) => setText(e.target.value)}
			onKeyDown={(e) => {
				if (e.key !== 'Enter' || !text.trim()) return
				onAdd(text.trim())
				setText('')
			}}
		/>
	)
}

function Stars({ value, onChange }: { value: number; onChange: (value: number) => void }) {
	return (
		<span className="lb-review-stars" role="group" aria-label="Rating">
			{[1, 2, 3, 4, 5].map((n) => (
				<button key={n} type="button" aria-label={`${n} star${n === 1 ? '' : 's'}`} aria-pressed={value >= n} onClick={() => onChange(value === n ? 0 : n)}>
					<Star size={11} aria-hidden="true" fill={value >= n ? 'currentColor' : 'none'} />
				</button>
			))}
		</span>
	)
}

/* ------------------------------------------------------------------------------------------ plan */

/** Next week's cycle and what each evening goes to, with a warning for an area the weeks have squeezed out. */
function NextWeek({ data: { setup, plans, week }, config, rotation }: { data: Data; config: WidgetConfig; rotation: WidgetConfig | undefined }) {
	const next = addDays(week, 7)
	const nextPlan = plans[next]
	const cycle = cycleOf(setup, nextPlan)
	const set = (change: (w: WeekPlan) => WeekPlan) => updateWeek(next, change)
	// A click moves an evening on to the next area, and past the last back to nothing planned.
	const cycleEvening = (i: number) =>
		set((w) => {
			const ids = ['', ...setup.areas.map((a) => a.id)]
			const evenings = [...w.evenings]
			evenings[i] = ids[(ids.indexOf(evenings[i] ?? '') + 1) % ids.length]!
			return { ...w, evenings }
		})
	const weeks = rotation?.weeks ?? 4
	const counts = eveningCounts([...Array.from({ length: weeks }, (_, i) => plans[addDays(week, -7 * i)]), nextPlan])
	const thin = rotation ? squeezed(setup.areas, counts) : []
	return (
		<Card title="Cycle and evenings" meta="Click an evening to change it">
			<div className="lb-daily-chips" role="group" aria-label="Next week's cycle">
				{setup.cycles.map((c) => (
					<button key={c.id} type="button" className="lb-daily-chip" aria-pressed={nextPlan?.cycleId === c.id} onClick={() => set((w) => ({ ...w, cycleId: w.cycleId === c.id ? '' : c.id }))}>
						{c.name}
					</button>
				))}
				{cycle && <span className="lb-daily-faint">{cycleLabel(setup, cycle)}</span>}
				{!setup.cycles.length && <span className="lb-daily-faint">No cycles yet: add them in the daily page’s settings.</span>}
			</div>
			<div className="lb-week-evenings">
				{daysOfWeek(next).map((d, i) => {
					const area = setup.areas.find((a) => a.id === nextPlan?.evenings[i])
					return (
						<div key={d}>
							<span className="lb-daily-faint">
								{WEEKDAY_LETTERS[i]} {Number(d.slice(8))}
							</span>
							<button
								type="button"
								className="lb-daily-chip"
								style={area ? ({ '--chip': area.color } as CSSProperties) : undefined}
								aria-pressed={!!area}
								aria-label={`${WEEKDAYS[i]} evening: ${area?.name ?? 'nothing planned'}. Change it`}
								onClick={() => cycleEvening(i)}
							>
								{area?.name ?? '—'}
							</button>
							{config.notes !== false && (
								<input
									className="lb-daily-input lb-review-next__note"
									aria-label={`${WEEKDAYS[i]} note`}
									placeholder="Note"
									value={nextPlan?.eveningNotes[i] ?? ''}
									onChange={(e) =>
										set((w) => {
											const eveningNotes = [...w.eveningNotes]
											eveningNotes[i] = e.target.value
											return { ...w, eveningNotes }
										})
									}
								/>
							)}
						</div>
					)
				})}
			</div>
			{thin.map((a) => {
				const n = counts.get(a.id) ?? 0
				return (
					<p key={a.id} className="lb-review-warn">
						<TriangleAlert size={12} aria-hidden="true" /> {a.name} has had {n} evening{n === 1 ? '' : 's'} in the last {weeks} week{weeks === 1 ? '' : 's'} and next.
					</p>
				)
			})}
		</Card>
	)
}

/**
 * What the week leaves behind, each to keep or drop: its own tasks not done, and day tasks carried from
 * page to page for a week or more. Only the newest weeks show carried tasks, since they are today's.
 */
function LeftOver({ data: { setup, pages, plans, week } }: { data: Data }) {
	const now = today()
	const next = addDays(week, 7)
	const left = (plans[week]?.tasks ?? []).filter((t) => !t.done)
	const stale = setup.carryTasks && week >= addDays(weekOf(now), -7) ? staleTasks(pages, now, STALE_DAYS) : []
	if (!left.length && !stale.length) return null
	const drop = (id: string) => updateWeek(week, (w) => ({ ...w, tasks: w.tasks.filter((t) => t.id !== id) }))
	const keep = ({ day: _, ...task }: WeekTask) => {
		updateWeek(next, (w) => ({ ...w, tasks: [...w.tasks, { ...task, id: newId('w') }] }))
		drop(task.id)
	}
	return (
		<Card title="Left over" meta="Keep it for next week, or drop it">
			<ul className="lb-week-rows">
				{left.map((t) => (
					<li key={t.id}>
						<span>
							{t.text} <span className="lb-daily-faint">· this week’s task</span>
						</span>
						<button type="button" className="lb-daily-btn" onClick={() => keep(t)}>
							Keep
						</button>
						<button type="button" className="lb-daily-btn" onClick={() => drop(t.id)}>
							Drop
						</button>
					</li>
				))}
				{stale.map(({ listId, date, task, days }) => (
					<li key={`${listId}:${task.id}`}>
						<span>
							{task.text}{' '}
							<span className="lb-daily-faint">
								· first written {shortDay(task.from ?? date)}, carried {days} days
							</span>
						</span>
						<span className="lb-daily-faint">It stays on the daily page unless you</span>
						<button type="button" className="lb-daily-btn" onClick={() => updatePage(date, (p) => ({ ...p, lists: { ...p.lists, [listId]: (p.lists[listId] ?? []).filter((t) => t.id !== task.id) } }))}>
							Drop
						</button>
					</li>
				))}
			</ul>
		</Card>
	)
}

/** Next week's tasks, each one put on a day or left for any day. */
function NextTasks({ data: { plans, week } }: { data: Data }) {
	const next = addDays(week, 7)
	const tasks = plans[next]?.tasks ?? []
	const set = (change: (tasks: WeekTask[]) => WeekTask[]) => updateWeek(next, (w) => ({ ...w, tasks: change(w.tasks) }))
	return (
		<Card title={`Tasks for week ${weekNumber(next)}`} meta={tasks.length ? `${tasks.filter((t) => t.day).length} of ${tasks.length} put on a day` : undefined}>
			<ul className="lb-week-rows">
				{tasks.map((t) => (
					<li key={t.id}>
						<span>{t.text}</span>
						<select
							className="lb-daily-select lb-daily-select--tiny"
							aria-label={`Day for ${t.text}`}
							value={t.day ?? ''}
							onChange={(e) =>
								set((list) =>
									list.map((x) => {
										if (x.id !== t.id) return x
										const { day: _, ...rest } = x
										return e.target.value ? { ...rest, day: e.target.value } : rest
									})
								)
							}
						>
							<option value="">Any day</option>
							{daysOfWeek(next).map((d, i) => (
								<option key={d} value={d}>
									{WEEKDAYS[i]!.slice(0, 3)}
								</option>
							))}
						</select>
						<button type="button" className="lb-daily-iconbtn" aria-label={`Remove ${t.text}`} onClick={() => set((list) => list.filter((x) => x.id !== t.id))}>
							<X size={12} aria-hidden="true" />
						</button>
					</li>
				))}
			</ul>
			<AddRow label="New task for next week" onAdd={(text) => set((list) => [...list, { id: newId('w'), text, done: false }])} />
		</Card>
	)
}
