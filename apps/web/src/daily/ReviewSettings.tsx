import { Plus, X } from 'lucide-react'
import { Field, TextList, Toggle } from './fields'
import { Picks, TrackSection } from './Inspector'
import { REVIEW_WIDGETS, WEEKDAYS, newId, withReviewConfig, type DailySetup, type LogColumn, type ReviewWidgetType, type WidgetConfig } from './model'
import { updateSetup } from './store'

/** The review's parts by what they are on the page, in the order they come. */
const PARTS: Record<ReviewWidgetType, string> = {
	numbers: 'Headline numbers',
	picks: 'Picks on the days',
	habits: 'Habits and numbers',
	reflection: 'Reflection',
	creative: 'Creative progress',
	logs: 'Logs',
	nextWeek: 'Cycle and evenings',
	rotation: 'Squeezed-area warning',
	weeklyTasks: 'Tasks for next week',
}

/**
 * What the weekly review shows, for every week at once: which parts, and each part's own settings. A
 * part switched off keeps its settings.
 */
export function ReviewSettings({ setup, onClose }: { setup: DailySetup; onClose: () => void }) {
	const stored = (type: ReviewWidgetType): WidgetConfig | undefined => setup.review.find((w) => w.type === type)?.config
	const on = (type: ReviewWidgetType) => !!stored(type) && !stored(type)!.hidden
	const set = (type: ReviewWidgetType, change: Partial<WidgetConfig>) => updateSetup((s) => withReviewConfig(s, type, change))
	const setSetup = (change: Partial<DailySetup>) => updateSetup((s) => ({ ...s, ...change }))
	const shown = REVIEW_WIDGETS.filter(on)
	return (
		<aside className="lb-daily-panel lb-week-settings" aria-label="Review settings">
			<header className="lb-daily-panel__head">
				<h2>Review settings</h2>
				<button type="button" className="lb-daily-linkbtn" onClick={onClose}>
					Done
				</button>
			</header>
			<div className="lb-daily-panel__body">
				<p className="lb-daily-faint">These are every week’s, and apply straight away.</p>
				<Field label="Parts shown">
					<Picks
						options={(Object.keys(PARTS) as ReviewWidgetType[]).map((type) => ({ id: type, label: PARTS[type] }))}
						selected={shown}
						onChange={(types) => {
							for (const type of REVIEW_WIDGETS) if (on(type) !== types.includes(type)) set(type, { hidden: !types.includes(type) })
						}}
					/>
				</Field>
				{on('numbers') && <TrackSection setup={setup} label={PARTS.numbers} rows={stored('numbers')?.rows ?? []} onRows={(rows) => set('numbers', { rows })} />}
				{on('habits') && <TrackSection setup={setup} label={PARTS.habits} rows={stored('habits')?.rows ?? []} onRows={(rows) => set('habits', { rows })} />}
				{on('reflection') && (
					<Field label="Reflection questions">
						<TextList items={stored('reflection')?.prompts ?? []} placeholder="A question for the week" onChange={(prompts) => set('reflection', { prompts })} />
						<span className="lb-daily-faint">The answer to the last one is shown back in the next week’s review.</span>
					</Field>
				)}
				{on('creative') && (
					<Field label="Areas with creative progress">
						<Picks options={setup.areas.map((a) => ({ id: a.id, label: a.name }))} selected={stored('creative')?.areaIds ?? setup.areas.map((a) => a.id)} onChange={(areaIds) => set('creative', { areaIds })} />
					</Field>
				)}
				{on('logs') && (
					<>
						<Field label="Log lists shown">
							<Picks options={setup.logLists.map((l) => ({ id: l.id, label: l.name }))} selected={stored('logs')?.listIds ?? setup.logLists.map((l) => l.id)} onChange={(listIds) => set('logs', { listIds })} />
						</Field>
						<Field label="Log lists">
							<div className="lb-daily-textlist">
								{setup.logLists.map((l) => (
									<div key={l.id} className="lb-daily-track">
										<div className="lb-daily-textlist__row">
											<input className="lb-daily-input" value={l.name} aria-label="List name" onChange={(e) => setSetup({ logLists: setup.logLists.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)) })} />
											<button type="button" className="lb-daily-iconbtn" aria-label={`Delete ${l.name}`} onClick={() => setSetup({ logLists: setup.logLists.filter((x) => x.id !== l.id) })}>
												<X size={12} aria-hidden="true" />
											</button>
										</div>
										<Picks
											options={(['rating', 'pages', 'done'] as LogColumn[]).map((c) => ({ id: c, label: c[0]!.toUpperCase() + c.slice(1) }))}
											selected={l.columns}
											onChange={(columns) => setSetup({ logLists: setup.logLists.map((x) => (x.id === l.id ? { ...x, columns: columns as LogColumn[] } : x)) })}
										/>
									</div>
								))}
								<button type="button" className="lb-daily-dashed" onClick={() => setSetup({ logLists: [...setup.logLists, { id: newId('l'), name: 'New list', columns: ['rating'] }] })}>
									<Plus size={13} aria-hidden="true" /> Add list
								</button>
							</div>
						</Field>
					</>
				)}
				{on('nextWeek') && <Toggle label="A note under each evening" checked={stored('nextWeek')?.notes !== false} onChange={(notes) => set('nextWeek', { notes })} />}
				{on('rotation') && (
					<Field label="Weeks the warning looks back over">
						<input
							className="lb-daily-input lb-daily-input--number"
							type="number"
							min={1}
							max={12}
							value={stored('rotation')?.weeks ?? 4}
							onChange={(e) => set('rotation', { weeks: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })}
						/>
					</Field>
				)}
				<Field label="Review day">
					<select className="lb-daily-select" value={setup.reviewDay} onChange={(e) => setSetup({ reviewDay: Number(e.target.value) })}>
						{WEEKDAYS.map((d, i) => (
							<option key={d} value={i}>
								{d}
							</option>
						))}
					</select>
				</Field>
			</div>
		</aside>
	)
}
