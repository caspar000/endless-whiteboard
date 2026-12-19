import { Star, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useDaily } from './context'
import { JOURNAL_SETTINGS_HASH } from './extension'
import {
	WEEKDAYS,
	WEEKDAY_LETTERS,
	addDays,
	cycleOf,
	daysOfWeek,
	eveningCounts,
	habitRate,
	metricTotal,
	monthOf,
	newId,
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
	type LogRow,
	type WeekPlan,
	type WeekTask,
	type Widget,
} from './model'
import { updatePage, updateWeek } from './store'
import { Block, Cover, widgetTitle } from './widgets'

/** The review's widgets, by type. The review is of the week its day is in; it plans the week after. */
export function ReviewWidget({ widget }: { widget: Widget }) {
	switch (widget.type) {
		case 'nextWeek':
			return <NextWeek widget={widget} />
		case 'weeklyTasks':
			return <WeeklyTasks widget={widget} />
		case 'logs':
			return <Logs widget={widget} />
		case 'habits':
			return <Habits widget={widget} />
		case 'numbers':
			return <Numbers widget={widget} />
		case 'creative':
			return <Creative widget={widget} />
		case 'reflection':
			return <Reflection widget={widget} />
		case 'picks':
			return <Picks widget={widget} />
		default:
			return null
	}
}

function useWeeks() {
	const { day, plans } = useDaily()
	const week = weekOf(day)
	const next = addDays(week, 7)
	return { week, next, plan: plans[week], nextPlan: plans[next] }
}

/* ------------------------------------------------------------------------------------ next week */

/** How many weeks back the planner looks for an area squeezed out of the evenings. */
const SQUEEZE_WEEKS = 4

function NextWeek({ widget }: { widget: Widget }) {
	const { setup, plans } = useDaily()
	const { next, nextPlan } = useWeeks()
	const cycle = cycleOf(setup, nextPlan)
	const set = (change: (w: WeekPlan) => WeekPlan) => updateWeek(next, change)
	// The four weeks up to this one and the one being planned. The monthly review has the whole check.
	const counts = eveningCounts([...Array.from({ length: SQUEEZE_WEEKS }, (_, i) => plans[addDays(next, -7 * (i + 1))]), nextPlan])
	const thin = squeezed(setup.areas, counts)
	const setEvening = (i: number, areaId: string) =>
		set((w) => {
			const evenings = [...w.evenings]
			evenings[i] = areaId
			return { ...w, evenings }
		})
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`Week ${weekNumber(next)} · ${weekRange(next)}`}>
			<div className="lb-review-next">
				<div className="lb-review-next__cycle">
					<span className="lb-daily-label">Cycle focus</span>
					<div className="lb-daily-chips" role="group" aria-label="Next week's cycle">
						{setup.cycles.map((c) => (
							<button key={c.id} type="button" className="lb-daily-chip" aria-pressed={nextPlan?.cycleId === c.id} onClick={() => set((w) => ({ ...w, cycleId: w.cycleId === c.id ? '' : c.id }))}>
								{c.name}
							</button>
						))}
						<a className="lb-daily-chip lb-daily-noprint" href={JOURNAL_SETTINGS_HASH} title="Edit areas and cycles">
							{setup.cycles.length ? 'Edit…' : 'Add cycles…'}
						</a>
					</div>
					<div className="lb-daily-chips">
						{cycle?.areaIds.map((id) => {
							const area = setup.areas.find((a) => a.id === id)
							return area ? <AreaChip key={id} name={area.name} color={area.color} /> : null
						})}
					</div>
				</div>
				<div className="lb-review-next__evenings">
					<span className="lb-daily-label">Evenings</span>
					<div className="lb-review-next__days">
						{daysOfWeek(next).map((d, i) => {
							const area = setup.areas.find((a) => a.id === nextPlan?.evenings[i])
							return (
								<div key={d} className="lb-review-next__day">
									<span className="lb-daily-faint">
										{WEEKDAY_LETTERS[i]} {shortDay(d).split(' ')[1]}
									</span>
									<select
										className="lb-daily-select lb-daily-select--tiny lb-review-next__area"
										style={area ? ({ '--chip': area.color } as React.CSSProperties) : undefined}
										data-set={area ? '' : undefined}
										aria-label={`${WEEKDAYS[i]} evening`}
										value={area?.id ?? ''}
										onChange={(e) => setEvening(i, e.target.value)}
									>
										<option value="">—</option>
										{setup.areas.map((a) => (
											<option key={a.id} value={a.id}>
												{a.name}
											</option>
										))}
									</select>
									{widget.config.notes !== false && (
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
				</div>
			</div>
			{thin.map((a) => {
				const n = counts.get(a.id) ?? 0
				return (
					<p key={a.id} className="lb-review-warn">
						<TriangleAlert size={12} aria-hidden="true" /> {a.name} has had {n} evening{n === 1 ? '' : 's'} in the last {SQUEEZE_WEEKS} weeks and next.
					</p>
				)
			})}
		</Block>
	)
}

function AreaChip({ name, color }: { name: string; color: string }) {
	return (
		<span className="lb-daily-chip lb-daily-chip--static" style={{ '--chip': color } as React.CSSProperties} aria-pressed="true">
			{name}
		</span>
	)
}

/* ---------------------------------------------------------------------------------- weekly tasks */

/** A carried task shows in the review once it is this many days old. */
const STALE_DAYS = 7

/**
 * Next week's tasks, and under them what this week leaves behind, each to keep or drop: its own tasks
 * not done, and day tasks carried from page to page for a week or more. Only the newest weeks show
 * carried tasks, since they are today's.
 */
function WeeklyTasks({ widget }: { widget: Widget }) {
	const { setup, pages } = useDaily()
	const { week, next, plan, nextPlan } = useWeeks()
	const tasks = nextPlan?.tasks ?? []
	const left = (plan?.tasks ?? []).filter((t) => !t.done)
	const now = today()
	const stale = setup.carryTasks && week >= addDays(weekOf(now), -7) ? staleTasks(pages, now, STALE_DAYS) : []
	const drop = (id: string) => updateWeek(week, (w) => ({ ...w, tasks: w.tasks.filter((t) => t.id !== id) }))
	const keep = ({ day: _, ...task }: WeekTask) => {
		updateWeek(next, (w) => ({ ...w, tasks: [...w.tasks, { ...task, id: newId('w') }] }))
		drop(task.id)
	}
	const [text, setText] = useState('')
	const set = (change: (tasks: WeekTask[]) => WeekTask[]) => updateWeek(next, (w) => ({ ...w, tasks: change(w.tasks) }))
	const add = () => {
		if (!text.trim()) return
		set((list) => [...list, { id: newId('w'), text: text.trim(), done: false }])
		setText('')
	}
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${tasks.filter((t) => t.done).length}/${tasks.length} done · ${tasks.filter((t) => t.day).length} put on a day`}>
			<ul className="lb-daily-checks">
				{tasks.map((t) => (
					<li key={t.id} className="lb-daily-check" data-done={t.done || undefined}>
						<label>
							<input type="checkbox" checked={t.done} onChange={() => set((list) => list.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} />
							<span className="lb-daily-check__text">{t.text}</span>
						</label>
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
							<option value="">→ day</option>
							{daysOfWeek(next).map((d, i) => (
								<option key={d} value={d}>
									{WEEKDAYS[i]!.slice(0, 3)}
								</option>
							))}
						</select>
						<button type="button" className="lb-daily-iconbtn lb-daily-check__remove lb-daily-noprint" aria-label={`Remove ${t.text}`} onClick={() => set((list) => list.filter((x) => x.id !== t.id))}>
							<X size={12} aria-hidden="true" />
						</button>
					</li>
				))}
			</ul>
			<div className="lb-daily-addrow lb-daily-noprint">
				<input className="lb-daily-input" placeholder="New weekly task, press Enter" aria-label="New weekly task" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
			</div>
			{(left.length > 0 || stale.length > 0) && (
				<div className="lb-review-left lb-daily-noprint">
					<span className="lb-daily-label">Left over · keep it for next week, or drop it</span>
					<ul>
						{left.map((t) => (
							<li key={t.id}>
								<span>{t.text}</span>
								<button type="button" className="lb-daily-linkbtn" aria-label={`Keep ${t.text}`} onClick={() => keep(t)}>
									Keep
								</button>
								<button type="button" className="lb-daily-linkbtn" aria-label={`Drop ${t.text}`} onClick={() => drop(t.id)}>
									Drop
								</button>
							</li>
						))}
						{stale.map(({ listId, date, task, days }) => (
							<li key={`${listId}:${task.id}`}>
								<span>
									{task.text} <span className="lb-daily-faint">· carried {days} days</span>
								</span>
								<button
									type="button"
									className="lb-daily-linkbtn"
									aria-label={`Drop ${task.text}`}
									onClick={() => updatePage(date, (p) => ({ ...p, lists: { ...p.lists, [listId]: (p.lists[listId] ?? []).filter((t) => t.id !== task.id) } }))}
								>
									Drop
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
		</Block>
	)
}

/* ------------------------------------------------------------------------------------------ logs */

function Logs({ widget }: { widget: Widget }) {
	const { setup } = useDaily()
	const { week, plan } = useWeeks()
	const lists = (widget.config.listIds ?? setup.logLists.map((l) => l.id)).flatMap((id) => setup.logLists.find((l) => l.id === id) ?? [])
	const set = (listId: string, change: (rows: LogRow[]) => LogRow[]) => updateWeek(week, (w) => ({ ...w, logs: { ...w.logs, [listId]: change(w.logs[listId] ?? []) } }))
	return (
		<Block title={widgetTitle(widget, setup.templates)}>
			{!lists.length && <p className="lb-daily-empty">No log lists: add one in the page settings.</p>}
			<div className="lb-review-logs">
				{lists.map((list) => {
					const rows = plan?.logs[list.id] ?? []
					return (
						<div key={list.id} className="lb-review-log">
							<span className="lb-daily-label">{list.name}</span>
							<ul>
								{rows.map((row) => (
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
										<button type="button" className="lb-daily-iconbtn lb-daily-noprint" aria-label={`Remove ${row.title}`} onClick={() => set(list.id, (r) => r.filter((x) => x.id !== row.id))}>
											<X size={11} aria-hidden="true" />
										</button>
									</li>
								))}
							</ul>
							<LogAdd name={list.name} onAdd={(title) => set(list.id, (r) => [...r, { id: newId('l'), title }])} />
						</div>
					)
				})}
			</div>
		</Block>
	)
}

function LogAdd({ name, onAdd }: { name: string; onAdd: (title: string) => void }) {
	const [text, setText] = useState('')
	return (
		<input
			className="lb-daily-input lb-daily-noprint"
			placeholder={`Add to ${name}, press Enter`}
			aria-label={`Add to ${name}`}
			value={text}
			onChange={(e) => setText(e.target.value)}
			onKeyDown={(e) => {
				if (e.key === 'Enter' && text.trim()) {
					onAdd(text.trim())
					setText('')
				}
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

/* -------------------------------------------------------------------------------- habits, numbers */

/** How many weeks a row's trend covers, this one included. */
const TREND_WEEKS = 4

function Habits({ widget }: { widget: Widget }) {
	const { setup, pages } = useDaily()
	const { week } = useWeeks()
	const days = daysOfWeek(week)
	const now = today()
	const rows = widget.config.rows ?? []
	const written = days.filter((d) => pages[d]).length
	// How much of the ticks was done, each row against its target.
	const rate = habitRate(rows, days.map((d) => pages[d]))
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${rate === null ? '' : `${Math.round(rate * 100)}% done · `}${written} of 7 days from daily pages`}>
			{!rows.length ? (
				<p className="lb-daily-empty">No rows yet: add them in the Inspector.</p>
			) : (
				<table className="lb-review-grid">
					<thead>
						<tr>
							<th scope="col">Habit</th>
							{days.map((d, i) => (
								<th key={d} scope="col" aria-current={d === now ? 'date' : undefined}>
									{WEEKDAY_LETTERS[i]} {shortDay(d).split(' ')[1]}
								</th>
							))}
							<th scope="col">Total</th>
							<th scope="col">{TREND_WEEKS} weeks</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const cells = days.map((d) => trackCell(row, pages[d]))
							const ref = row.ref
							const average = ref.kind === 'metric' && setup.metrics.find((m) => m.id === ref.id)?.total === 'avg'
							return (
								<tr key={row.id}>
									<th scope="row">{row.label || rowName(setup, row)}</th>
									{cells.map((c, i) => (
										<td key={days[i]}>
											{c.kind === 'tick' ? <span className="lb-review-tick" data-done={c.done || undefined} role="img" aria-label={c.done ? 'Done' : 'Not done'} /> : c.kind === 'number' ? c.value : '·'}
										</td>
									))}
									<td className="lb-review-grid__total">{trackTotal(setup, row, cells).text}</td>
									<td>
										<Trend values={trackTrend(setup, row, pages, week, TREND_WEEKS)} line={average} />
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			)}
		</Block>
	)
}

/**
 * A row's last weeks, the newest on the right and marked. Counts and sums are bars from zero; an
 * average is a line between its lowest and highest, since a kilo's change is nothing against a bar of 78.
 */
function Trend({ values, line }: { values: readonly (number | null)[]; line: boolean }) {
	const known = values.filter((v): v is number => v !== null)
	if (!known.length) return <span className="lb-daily-faint">—</span>
	const step = 12
	const width = values.length * step
	const last = values.length - 1
	const label = values.map((v) => v ?? 'nothing').join(', ')
	if (line) {
		const lo = Math.min(...known)
		const hi = Math.max(...known)
		const points = values.flatMap((v, i) => (v === null ? [] : [{ i, x: i * step + step / 2, y: 11 - ((v - lo) / (hi - lo || 1)) * 8 }]))
		const end = points.find((p) => p.i === last)
		return (
			<svg className="lb-review-trend" width={width} height={14} role="img" aria-label={label}>
				<polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
				{end && <circle cx={end.x} cy={end.y} r={2.5} />}
			</svg>
		)
	}
	const max = Math.max(...known, 1)
	return (
		<svg className="lb-review-trend" width={width} height={14} role="img" aria-label={label}>
			{values.map((v, i) => {
				if (v === null) return null
				const h = Math.max(2, Math.round((v / max) * 13))
				return <rect key={i} x={i * step + 2} y={14 - h} width={step - 4} height={h} rx={2} data-now={i === last || undefined} />
			})}
		</svg>
	)
}

function Numbers({ widget }: { widget: Widget }) {
	const { setup, pages } = useDaily()
	const { week } = useWeeks()
	const days = daysOfWeek(week)
	const lastWeek = daysOfWeek(addDays(week, -7))
	const rows = widget.config.rows ?? []
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta="from the daily pages">
			{!rows.length && <p className="lb-daily-empty">No numbers yet: add them in the Inspector.</p>}
			<ul className="lb-review-numbers">
				{rows.map((row) => {
					const label = row.label || rowName(setup, row)
					if (row.ref.kind === 'metric') {
						const id = row.ref.id
						const metric = setup.metrics.find((m) => m.id === id)
						if (!metric) return null
						const now = metricTotal(metric, days.map((d) => pages[d]))
						const before = metricTotal(metric, lastWeek.map((d) => pages[d]))
						const change = now !== null && before !== null ? Math.round((now - before) * 10) / 10 : null
						return (
							<li key={row.id}>
								<strong>
									{now ?? '—'} <small>{metric.unit}</small>
									{metric.total === 'avg' && <small> avg</small>}
								</strong>
								<span>
									{label}
									{change !== null && (
										<span className="lb-daily-faint">
											{' '}
											{change > 0 ? '↑' : change < 0 ? '↓' : '='}
											{Math.abs(change)} vs {before} last week
										</span>
									)}
								</span>
							</li>
						)
					}
					const total = trackTotal(setup, row, days.map((d) => trackCell(row, pages[d])))
					return (
						<li key={row.id}>
							<strong>{total.text}</strong>
							<span>{label}</span>
						</li>
					)
				})}
			</ul>
		</Block>
	)
}

/* ----------------------------------------------------------------------------- creative, reflection */

function Creative({ widget }: { widget: Widget }) {
	const { setup, plans, months } = useDaily()
	const { week, plan } = useWeeks()
	const before = plans[addDays(week, -7)]
	// The goals of the month the week belongs to, set in the review of the month before.
	const goals = months[monthOf(addDays(week, 3))]?.goals ?? {}
	const areas = (widget.config.areaIds ?? setup.areas.map((a) => a.id)).flatMap((id) => setup.areas.find((a) => a.id === id) ?? [])
	const cycle = cycleOf(setup, plan)
	return (
		<Block title={widgetTitle(widget, setup.templates)}>
			<div className="lb-review-creative">
				{areas.map((area) => {
					const note = plan?.creative[area.id] ?? { goal: '', done: '', next: '' }
					return (
						<div key={area.id} className="lb-review-creative__card">
							<span className="lb-daily-label" style={{ color: area.color }}>
								{area.name}
								{cycle?.areaIds.includes(area.id) && <span className="lb-daily-faint"> · this week</span>}
							</span>
							{goals[area.id] && <span className="lb-review-creative__month">This month: {goals[area.id]}</span>}
							{(['goal', 'done', 'next'] as const).map((field) => (
								<label key={field} className="lb-review-creative__line">
									<span>{field[0]!.toUpperCase() + field.slice(1)}</span>
									<input
										className="lb-daily-input"
										value={note[field]}
										placeholder={field === 'goal' ? before?.creative[area.id]?.next : undefined}
										aria-label={`${area.name} ${field}`}
										onChange={(e) => updateWeek(week, (w) => ({ ...w, creative: { ...w.creative, [area.id]: { ...note, ...w.creative[area.id], [field]: e.target.value } } }))}
									/>
								</label>
							))}
						</div>
					)
				})}
			</div>
		</Block>
	)
}

const FOLLOWED = ['Did it', 'Partly', 'No'] as const

/**
 * Your questions for the week. The answer to the last one a week ago is shown back first, with whether
 * it was done: a change written down and never looked at again changes nothing.
 */
function Reflection({ widget }: { widget: Widget }) {
	const { setup, plans } = useDaily()
	const { week, plan } = useWeeks()
	const prompts = widget.config.prompts ?? []
	const last = prompts.at(-1)
	const promised = last ? plans[addDays(week, -7)]?.reflection[last.id]?.trim() : ''
	return (
		<Block title={widgetTitle(widget, setup.templates)}>
			{last && promised && (
				<div className="lb-review-promised">
					<p>
						<span className="lb-daily-faint">Last week, under {last.text}: </span>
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
			<div className="lb-review-reflection">
				{prompts.map((p) => (
					<label key={p.id}>
						<span className="lb-daily-label">{p.text}</span>
						<textarea className="lb-daily-notes" value={plan?.reflection[p.id] ?? ''} onChange={(e) => updateWeek(week, (w) => ({ ...w, reflection: { ...w.reflection, [p.id]: e.target.value } }))} />
					</label>
				))}
			</div>
		</Block>
	)
}

/* ----------------------------------------------------------------------------------------- picks */

function Picks({ widget }: { widget: Widget }) {
	const { setup, pages, openDay } = useDaily()
	const { week } = useWeeks()
	const days = daysOfWeek(week)
	const drawn = days.filter((d) => Object.keys(pages[d]?.picks ?? {}).length).length
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={`${drawn} of 7 drawn`}>
			<ol className="lb-review-picks">
				{days.map((d, i) => {
					const pick = Object.values(pages[d]?.picks ?? {})[0]
					return (
						<li key={d}>
							<button type="button" className="lb-review-picks__day" onClick={() => openDay(d)} aria-label={`Open ${WEEKDAYS[i]}'s page`}>
								{pick ? <Cover src={pick.cover} alt="" /> : <span className="lb-daily-cover lb-daily-cover--empty" />}
							</button>
							<span className="lb-review-picks__text">
								<span className="lb-daily-faint">
									{WEEKDAY_LETTERS[i]} {shortDay(d).split(' ')[1]}
								</span>
								{pick ? (
									<>
										<strong>{pick.title}</strong>
										<span className="lb-daily-faint">{[pick.creator, pick.year].filter(Boolean).join(' · ')}</span>
										{pick.stamp && <span className={`lb-review-stamp lb-review-stamp--${pick.stamp}`}>{pick.stamp}</span>}
										<span className="lb-review-picks__impression">{pick.impression || 'No impression yet'}</span>
									</>
								) : (
									<span className="lb-daily-faint">Not drawn</span>
								)}
							</span>
						</li>
					)
				})}
			</ol>
		</Block>
	)
}
