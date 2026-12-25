import { useValue } from '@lifeboard/canvas'
import { getItemStamps, offeredItemSources, resolveItemSource, sourceEntries, sourceKey } from '@lifeboard/node-kit'
import {
	ArrowDown,
	ArrowLeft,
	ArrowRight,
	ArrowUp,
	BookmarkPlus,
	CalendarDays,
	ChartColumn,
	Check,
	ChevronDown,
	ChevronRight,
	CircleDot,
	GripHorizontal,
	LayoutGrid,
	Link2,
	ListChecks,
	Minus,
	Move,
	Palette,
	PencilLine,
	Plus,
	RotateCcw,
	Trash2,
	Unlink,
	X,
} from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { BoardSummary } from '@lifeboard/node-kit'
import { move } from './fields'
import { Arrows, BadgeTag, ChecklistEditor, Rail, Sec, Square, Strip, TaskTile, WIDGET_ICONS, widgetName, type RailTab } from './Library'
import { placeOf, templateSummary, widgetTone } from './libraryParts'
import {
	MONTH_WIDGETS,
	REVIEW_WIDGETS,
	GRID_MAX,
	WEEKDAYS,
	checklistItems,
	longDay,
	newId,
	rowName,
	templateOf,
	templateUse,
	type BlockContents,
	type DailySetup,
	type LogColumn,
	type LogList,
	type MonthWidgetType,
	type ReviewWidgetType,
	type SheetKind,
	type TrackRef,
	type TrackRow,
	type Widget,
} from './model'
import { updateSetup } from './store'
import { useDaily } from './context'
import { MAX_GOAL_HOURS, goalOf } from './fasting'
import { useQuest } from './questWidgets'
import { PickSearch, widgetTitle } from './widgets'

/*
 * The Inspector (DARK-21): drawn as the Library is, with the Library's rail of three tabs, so the two
 * panels read as a pair. A widget's settings are split into Contents, Layout and Look, each short enough
 * to fit without scrolling, and Remove stays in a footer at the bottom. With nothing selected the same
 * rail holds the page settings: Areas, Week and Numbers. The reviews' widgets are set here too.
 */

type Tab = 'contents' | 'layout' | 'look'

const TABS: Record<Tab, RailTab<Tab>> = {
	contents: { id: 'contents', label: 'Contents', icon: ListChecks },
	layout: { id: 'layout', label: 'Layout', icon: LayoutGrid },
	look: { id: 'look', label: 'Look', icon: Palette },
}

type ReviewType = ReviewWidgetType | MonthWidgetType

/** The reviews' widgets that have something to choose: what the others show is all from the pages. */
const REVIEW_CONTENTS: readonly Widget['type'][] = ['habits', 'numbers', 'creative', 'logs', 'reflection', 'nextWeek', 'monthHabits', 'monthNumbers', 'monthGoals', 'monthLogs', 'monthReflection']

const isReviewWidget = (widget: Widget): widget is Widget & { type: ReviewType } => ([...REVIEW_WIDGETS, ...MONTH_WIDGETS] as readonly string[]).includes(widget.type)

/** The tabs a widget has: one with nothing to set is left out. */
function tabsOf(widget: Widget): RailTab<Tab>[] {
	const contents =
		widget.type === 'block' || widget.type === 'physical' || widget.type === 'pick' || widget.type === 'focus' || widget.type === 'tasks' || widget.type === 'fasting' || widget.type === 'questObjectives' || REVIEW_CONTENTS.includes(widget.type)
	const look = widget.type !== 'header' && widget.type !== 'questTitle'
	return [contents && TABS.contents, TABS.layout, look && TABS.look].filter((t): t is RailTab<Tab> => !!t)
}

export type PageTab = 'areas' | 'week' | 'numbers'

const PAGE_TABS: readonly RailTab<PageTab>[] = [
	{ id: 'areas', label: 'Areas', icon: CircleDot },
	{ id: 'week', label: 'Week', icon: CalendarDays },
	{ id: 'numbers', label: 'Numbers', icon: ChartColumn },
]

export function Inspector({
	mode = 'daily',
	setup,
	widget,
	widgets,
	focus,
	boards,
	grid,
	onChange,
	onMove,
	onRemove,
	onClose,
	onEditTemplate,
}: {
	/** What sheet it is for: a quest has no page settings. */
	mode?: SheetKind
	setup: DailySetup
	widget: Widget | null
	/** Every widget on the page, for the Layout tab's map. */
	widgets: readonly Widget[]
	/** The day's focus, for a focus widget's tasks. */
	focus: string
	boards: readonly BoardSummary[]
	grid: { cols: number; rows: number }
	onChange: (widget: Widget) => void
	/** Moves a widget to another cell, if it fits there. */
	onMove: (id: string, cell: { col: number; row: number }) => void
	onRemove: (id: string) => void
	onClose: () => void
	/** Opens a template in the Library, where it is edited for every block that follows it. */
	onEditTemplate: (id: string) => void
}) {
	// The tab stays as it was from one widget to the next, unless the next has no such tab.
	const [tab, setTab] = useState<Tab>('contents')
	const [pageTab, setPageTab] = useState<PageTab>('areas')

	if (!widget && mode === 'quest') {
		return (
			<aside className="lb-daily-panel lb-daily-inspector lb-daily-lib" aria-label="Inspector">
				<header className="lb-daily-panel__head lb-daily-lib__head">
					<h2>Inspector</h2>
				</header>
				<div className="lb-daily-lib__scroll lb-daily-insp__scroll">
					<p className="lb-daily-lib__explain lb-daily-insp__explain">Select a widget on the page to change it. The layout is this quest’s alone.</p>
				</div>
			</aside>
		)
	}
	if (!widget) {
		return (
			<aside className="lb-daily-panel lb-daily-inspector lb-daily-lib" aria-label="Inspector">
				<header className="lb-daily-panel__head lb-daily-lib__head">
					<h2>Inspector</h2>
					<span className="lb-daily-lib__hint lb-daily-insp__where">Page settings</span>
				</header>
				<Rail tabs={PAGE_TABS} value={pageTab} onChange={setPageTab} label="Page settings sections" idBase="lb-daily-insp-page" />
				<div className="lb-daily-lib__scroll lb-daily-insp__scroll" role="tabpanel" id="lb-daily-insp-page-panel" aria-labelledby={`lb-daily-insp-page-tab-${pageTab}`}>
					<PageSettings setup={setup} tab={pageTab} />
				</div>
			</aside>
		)
	}

	const tabs = tabsOf(widget)
	const shown = tabs.find((t) => t.id === tab)?.id ?? tabs[0]!.id
	const set = (config: Partial<Widget['config']>) => onChange({ ...widget, config: { ...widget.config, ...config } })
	return (
		<aside className="lb-daily-panel lb-daily-inspector lb-daily-lib" aria-label="Inspector">
			<header className="lb-daily-panel__head lb-daily-lib__head">
				<h2>Inspector</h2>
				<button type="button" className="lb-daily-lib__add" onClick={onClose}>
					Page settings
				</button>
			</header>
			<Identity setup={setup} widget={widget} />
			<Rail tabs={tabs} value={shown} onChange={setTab} label="Widget sections" idBase="lb-daily-insp" />
			<div key={`${widget.id}:${shown}`} className="lb-daily-lib__scroll lb-daily-insp__scroll" role="tabpanel" id="lb-daily-insp-panel" aria-labelledby={`lb-daily-insp-tab-${shown}`}>
				{shown === 'contents' && (
					<>
						{(widget.type === 'block' || widget.type === 'physical') && <ContentsSection setup={setup} widget={widget} onChange={onChange} onEditTemplate={onEditTemplate} />}
						{widget.type === 'physical' && <PhysicalSection setup={setup} widget={widget} set={set} />}
						{widget.type === 'fasting' && <FastingSection widget={widget} set={set} />}
						{widget.type === 'pick' && <PickSection widget={widget} boards={boards} set={set} />}
						{widget.type === 'focus' && <FocusSection setup={setup} focus={focus} />}
						{widget.type === 'tasks' && (
							<Sec title="Tasks">
								<SwitchRow label="Carry unticked tasks" desc="They move to the next page. This is every page’s setting." checked={setup.carryTasks} onChange={(carryTasks) => updateSetup((s) => ({ ...s, carryTasks }))} />
							</Sec>
						)}
						{widget.type === 'questObjectives' && <ObjectivesSection />}
						{isReviewWidget(widget) && <ReviewSection setup={setup} widget={widget} set={set} />}
					</>
				)}
				{shown === 'layout' && <LayoutSection setup={setup} widget={widget} widgets={widgets} grid={grid} onChange={onChange} onMove={onMove} />}
				{shown === 'look' && <LookSection setup={setup} widget={widget} onChange={onChange} set={set} />}
			</div>
			<RemoveFooter key={widget.id} widget={widget} back={mode === 'quest' ? 'What you wrote in it stays, and the Library brings it back.' : templateOf(setup, widget) ? 'Its template stays in the Library.' : 'Discard the page’s changes to bring it back.'} onRemove={() => onRemove(widget.id)} />
		</aside>
	)
}

/** The widget selected: its colour and icon, its name, where it sits and what it follows. */
function Identity({ setup, widget }: { setup: DailySetup; widget: Widget }) {
	const Icon = WIDGET_ICONS[widget.type]
	const template = templateOf(setup, widget)
	const own = widget.config.contents
	const follows =
		widget.type === 'block' || widget.type === 'physical'
			? template
				? own
					? `changed from ${template.name || 'its template'}`
					: `follows ${template.name || 'its template'}`
				: own && (own.iconTaskIds.length || own.items.length)
					? 'its own tasks'
					: ''
			: ''
	return (
		<div className="lb-daily-insp__ident">
			<Square tone={widgetTone(widget.type)}>
				<Icon size={17} strokeWidth={1.75} aria-hidden="true" />
			</Square>
			<span className="lb-daily-lib__text">
				<span className="lb-daily-lib__name">
					<span className="lb-daily-insp__identname">{widgetTitle(widget, setup.templates)}</span>
					<span className="lb-daily-lib__badge lb-daily-insp__place">
						<Check size={12} aria-hidden="true" />
						{placeOf(widget)}
					</span>
				</span>
				<span className="lb-daily-lib__desc">
					{widgetName(widget.type)}
					{follows && ` · ${follows}`}
				</span>
			</span>
		</div>
	)
}

/** Remove, which asks first, in a footer that stays at the bottom of the panel. */
function RemoveFooter({ widget, back, onRemove }: { widget: Widget; /** How to get it back. */ back: string; onRemove: () => void }) {
	const [confirming, setConfirming] = useState(false)
	return (
		<footer className="lb-daily-insp__foot">
			{confirming ? (
				<div
					className="lb-daily-insp__confirm"
					role="group"
					aria-label="Remove from this layout?"
					onKeyDown={(e) => {
						if (e.key === 'Escape') setConfirming(false)
					}}
				>
					<span className="lb-daily-lib__text">
						<span className="lb-daily-lib__name">Remove from this layout?</span>
						<span className="lb-daily-lib__desc">{back}</span>
					</span>
					<div className="lb-daily-lib__dangeractions">
						{/* eslint-disable-next-line jsx-a11y/no-autofocus -- the question takes focus from the button that asked it */}
						<button type="button" className="lb-daily-lib__ghost" autoFocus onClick={() => setConfirming(false)}>
							Cancel
						</button>
						<button type="button" className="lb-daily-lib__delete" onClick={onRemove}>
							<Trash2 size={14} aria-hidden="true" /> Remove
						</button>
					</div>
				</div>
			) : (
				<button type="button" className="lb-daily-lib__deleteghost lb-daily-insp__remove" aria-label={`Remove ${widget.title || widgetName(widget.type)} from layout`} onClick={() => setConfirming(true)}>
					<Trash2 size={14} aria-hidden="true" /> Remove from layout
				</button>
			)}
		</footer>
	)
}

/** A quest's objectives, to put in order and to mark as optional. */
function ObjectivesSection() {
	const { quest, update } = useQuest()
	const named = quest.objectives.filter((o) => o.text.trim())
	return (
		<>
			<Sec title="Objectives" count={quest.objectives.length}>
				<ChecklistEditor
					idBase="lb-quest-objective"
					items={quest.objectives}
					// An editor of lines knows their words and their order; the rest of each stays as it is.
					onChange={(items) => update((q) => ({ ...q, objectives: items.map((i) => ({ ...q.objectives.find((o) => o.id === i.id), id: i.id, text: i.text })) }))}
					empty="No objectives yet. Add the first one below."
					label="Objective"
					newLabel="New objective"
					placeholder="For example, See five flats"
				/>
			</Sec>
			{named.length > 0 && (
				<Sec title="Optional">
					<ChipPicks
						options={named.map((o) => ({ id: o.id, label: o.text }))}
						selected={named.filter((o) => o.optional).map((o) => o.id)}
						onChange={(ids) => update((q) => ({ ...q, objectives: q.objectives.map(({ optional: _, ...o }) => (ids.includes(o.id) ? { ...o, optional: true as const } : o)) }))}
					/>
				</Sec>
			)}
		</>
	)
}

/** A setting switched on or off, its name and what it does beside the switch. */
function SwitchRow({ label, desc, checked, onChange }: { label: string; desc?: string; checked: boolean; onChange: (checked: boolean) => void }) {
	const id = useId()
	return (
		<div className="lb-daily-insp__srow">
			<span className="lb-daily-lib__text">
				<label className="lb-daily-lib__name" htmlFor={id}>
					{label}
				</label>
				{desc && <span className="lb-daily-lib__desc">{desc}</span>}
			</span>
			<input id={id} type="checkbox" role="switch" className="lb-daily-insp__switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
		</div>
	)
}

/** Several of a list, as the Library's chips that switch on and off. */
function ChipPicks({ options, selected, onChange }: { options: { id: string; label: string; color?: string }[]; selected: readonly string[]; onChange: (ids: string[]) => void }) {
	return (
		<div className="lb-daily-insp__chips">
			{options.map((o) => {
				const on = selected.includes(o.id)
				return (
					<button key={o.id} type="button" className="lb-daily-lib__chip lb-daily-insp__chip" aria-pressed={on} onClick={() => onChange(on ? selected.filter((id) => id !== o.id) : [...selected, o.id])}>
						{o.color && <span className="lb-daily-insp__dot" style={{ background: o.color }} aria-hidden="true" />}
						<span className="lb-daily-lib__chipname">{o.label}</span>
						{on && <Check className="lb-daily-lib__chipcheck" size={14} aria-hidden="true" />}
					</button>
				)
			})}
		</div>
	)
}

/* -------------------------------------------------------------------------------------- contents */

const layoutsText = (n: number) => `In ${n} layout${n === 1 ? '' : 's'}`

/**
 * A block's template and what it holds. Changed here, the contents are this block's own and its
 * template stays as it was; the template itself is changed in the Library.
 */
function ContentsSection({ setup, widget, onChange, onEditTemplate }: { setup: DailySetup; widget: Widget; onChange: (widget: Widget) => void; onEditTemplate: (id: string) => void }) {
	const template = templateOf(setup, widget)
	const own = widget.config.contents
	const contents = own ?? template ?? { iconTaskIds: [], items: [] }
	const setConfig = (config: Widget['config']) => onChange({ ...widget, config })
	const { contents: _, templateId: __, ...rest } = widget.config
	const setContents = (next: BlockContents) => setConfig({ ...widget.config, contents: next })
	return (
		<>
			<TemplateCard
				setup={setup}
				widget={widget}
				// Picking a template starts following it; picking none keeps what the block shows, as its own.
				onPick={(id) => setConfig(id ? { ...rest, templateId: id } : contents.iconTaskIds.length || contents.items.length ? { ...rest, contents } : rest)}
				onReset={() => template && setConfig({ ...rest, templateId: template.id })}
				onSave={() => {
					if (!own) return
					const id = newId('b')
					const name = widget.title || (widget.type === 'physical' ? 'PHYSICAL' : 'NEW BLOCK')
					updateSetup((s) => ({ ...s, templates: [...s.templates, { id, name, iconTaskIds: [...own.iconTaskIds], items: own.items.map((i) => ({ ...i })) }] }))
					setConfig({ ...rest, templateId: id })
				}}
				onEditTemplate={onEditTemplate}
			/>
			<IconTasksSection setup={setup} contents={contents} onChange={setContents} />
			<Sec title="Checklist" count={contents.items.length}>
				<ChecklistEditor
					idBase={`lb-daily-insp-new-${widget.id}`}
					items={contents.items}
					onChange={(items) => setContents({ iconTaskIds: contents.iconTaskIds, items })}
					empty="No checklist items. Add one below; it shows under the icon tasks."
					placeholder="For example, Fill water bottle"
				/>
			</Sec>
		</>
	)
}

/** The template a block follows, as the Library's template card, which opens a choice of the others. */
function TemplateCard({
	setup,
	widget,
	onPick,
	onReset,
	onSave,
	onEditTemplate,
}: {
	setup: DailySetup
	widget: Widget
	onPick: (id: string) => void
	onReset: () => void
	onSave: () => void
	onEditTemplate: (id: string) => void
}) {
	const [open, setOpen] = useState(false)
	const template = templateOf(setup, widget)
	const own = widget.config.contents
	const shown = template ?? own ?? { iconTaskIds: [], items: [] }
	const name = template?.name || 'Untitled'
	const listId = useId()
	const choices = [
		...setup.templates.map((t) => ({ id: t.id, name: t.name || 'Untitled', sub: layoutsText(templateUse(setup, t.id)) })),
		{ id: '', name: 'None', sub: widget.type === 'physical' && !own ? 'No icon tasks' : 'Its own tasks' },
	]
	const current = widget.config.templateId ?? ''
	const editTemplate = template && (
		<button type="button" className="lb-daily-lib__add" title="Change the template, for every block that follows it" onClick={() => onEditTemplate(template.id)}>
			Edit template <ChevronRight size={14} aria-hidden="true" />
		</button>
	)
	return (
		<Sec title="Template">
			<div
				className="lb-daily-insp__card"
				onKeyDown={(e) => {
					if (e.key === 'Escape' && open) {
						e.stopPropagation()
						setOpen(false)
					}
				}}
			>
				<button type="button" className="lb-daily-lib__open lb-daily-insp__tplbtn" aria-expanded={open} aria-controls={listId} aria-label={`Template: ${template ? name : 'none'}. Change template`} onClick={() => setOpen(!open)}>
					<span className="lb-daily-lib__cardtop">
						<span className="lb-daily-lib__tname">{template ? name : 'No template'}</span>
						{template ? <BadgeTag badge={{ text: layoutsText(templateUse(setup, template.id)), tone: 'used' }} /> : <BadgeTag badge={{ text: 'Own tasks', tone: 'none' }} />}
						<ChevronDown className="lb-daily-lib__chev lb-daily-insp__chevdown" size={16} aria-hidden="true" />
					</span>
					<Strip setup={setup} template={shown} />
					<span className="lb-daily-lib__meta">{templateSummary(shown)}</span>
				</button>
				{open && (
					<div className="lb-daily-insp__choices" id={listId} role="group" aria-label="Choose a template">
						{choices.map((c) => (
							<button
								key={c.id || 'none'}
								type="button"
								className="lb-daily-insp__choice"
								aria-pressed={current === c.id}
								onClick={() => {
									onPick(c.id)
									setOpen(false)
								}}
							>
								<span className="lb-daily-lib__text">
									<span className="lb-daily-lib__tname">{c.name}</span>
									<span className="lb-daily-lib__desc">{c.sub}</span>
								</span>
								{current === c.id && <Check size={14} aria-hidden="true" />}
							</button>
						))}
					</div>
				)}
				<div className="lb-daily-insp__status" aria-live="polite">
					{template && !own && (
						<>
							<span className="lb-daily-insp__line">
								<Link2 size={14} aria-hidden="true" />
								<span>Follows {name}. Changes below are this block’s own.</span>
							</span>
							<span className="lb-daily-insp__actions">{editTemplate}</span>
						</>
					)}
					{template && own && (
						<>
							<span className="lb-daily-insp__line" data-tone="changed">
								<PencilLine size={14} aria-hidden="true" />
								<span>Changed from {name} on this page.</span>
							</span>
							<span className="lb-daily-insp__actions">
								<button type="button" className="lb-daily-lib__add" title="Show the template’s tasks again" onClick={onReset}>
									<RotateCcw size={14} aria-hidden="true" /> Reset to template
								</button>
								{editTemplate}
							</span>
						</>
					)}
					{!template && (
						<>
							<span className="lb-daily-insp__line">
								<Unlink size={14} aria-hidden="true" />
								<span>Its own tasks. Nothing links it to the Library.</span>
							</span>
							{own && (own.iconTaskIds.length > 0 || own.items.length > 0) && (
								<span className="lb-daily-insp__actions">
									<button type="button" className="lb-daily-lib__add" title="Make a template of these tasks, to put on other pages" onClick={onSave}>
										<BookmarkPlus size={14} aria-hidden="true" /> Save as template
									</button>
								</span>
							)}
						</>
					)}
				</div>
			</div>
		</Sec>
	)
}

/** A block's icon tasks in order, and the ones not in it to add. */
function IconTasksSection({ setup, contents, onChange }: { setup: DailySetup; contents: BlockContents; onChange: (contents: BlockContents) => void }) {
	const [adding, setAdding] = useState(false)
	const { iconTaskIds, items } = contents
	const setIcons = (next: string[]) => onChange({ iconTaskIds: next, items })
	const rest = setup.iconTasks.filter((t) => !iconTaskIds.includes(t.id))
	return (
		<Sec title="Icon tasks" count={iconTaskIds.length}>
			{iconTaskIds.length ? (
				<ol className="lb-daily-lib__order">
					{iconTaskIds.map((id, i) => {
						const task = setup.iconTasks.find((t) => t.id === id) ?? { id, name: 'Deleted', icon: '' }
						return (
							<li key={id} className="lb-daily-lib__orow">
								<span className="lb-daily-lib__num">{i + 1}</span>
								<TaskTile task={task} size="xs" />
								<span className="lb-daily-lib__oname">{task.name}</span>
								<Arrows name={task.name} i={i} n={iconTaskIds.length} onMove={(to) => setIcons(move(iconTaskIds, i, to))} />
								<button type="button" className="lb-daily-lib__ibtn" aria-label={`Take ${task.name} out`} onClick={() => setIcons(iconTaskIds.filter((x) => x !== id))}>
									<X size={14} aria-hidden="true" />
								</button>
							</li>
						)
					})}
				</ol>
			) : (
				<p className="lb-daily-lib__empty">No icon tasks yet. Add one below.</p>
			)}
			<button type="button" className="lb-daily-lib__dashed" aria-expanded={adding && rest.length > 0} disabled={!rest.length} onClick={() => setAdding(!adding)}>
				<Plus size={15} aria-hidden="true" /> {rest.length ? 'Add icon task' : 'Every icon task is in'}
			</button>
			{adding && rest.length > 0 && (
				<>
					<span className="lb-daily-lib__sublabel">Not in this block</span>
					<div className="lb-daily-lib__chips">
						{rest.map((t) => (
							<button key={t.id} type="button" className="lb-daily-lib__chip" aria-label={`Add ${t.name || 'Untitled'}`} onClick={() => setIcons([...iconTaskIds, t.id])}>
								<TaskTile task={t} size="xs" />
								<span className="lb-daily-lib__chipname">{t.name || 'Untitled'}</span>
								<Plus className="lb-daily-lib__chipcheck" size={14} aria-hidden="true" />
							</button>
						))}
					</div>
					<p className="lb-daily-lib__hint lb-daily-insp__hint">Make new icon tasks in the Library’s Icon tasks section.</p>
				</>
			)}
		</Sec>
	)
}

/* ---------------------------------------------------------------------------------------- layout */

/** Where the widget sits: a map of the page's grid, its height, and a pad to move it a cell at a time. */
function LayoutSection({
	setup,
	widget,
	widgets,
	grid,
	onChange,
	onMove,
}: {
	setup: DailySetup
	widget: Widget
	widgets: readonly Widget[]
	grid: { cols: number; rows: number }
	onChange: (widget: Widget) => void
	onMove: (id: string, cell: { col: number; row: number }) => void
}) {
	const title = widgetTitle(widget, setup.templates)
	const area = (w: Widget) => ({ gridColumn: `${w.col + 1} / span ${w.w}`, gridRow: `${w.row + 1} / span ${w.h}` })
	const moves = [
		['up', ArrowUp, 0, -1, widget.row <= 0],
		['left', ArrowLeft, -1, 0, widget.col <= 0],
		['right', ArrowRight, 1, 0, widget.col + widget.w >= grid.cols],
		['down', ArrowDown, 0, 1, widget.row + widget.h >= grid.rows],
	] as const
	const moveButton = ([name, Icon, dc, dr, edge]: (typeof moves)[number]) => (
		<button key={name} type="button" className="lb-daily-insp__ib" aria-label={`Move ${name} one cell`} disabled={edge} onClick={() => onMove(widget.id, { col: widget.col + dc, row: widget.row + dr })}>
			<Icon size={15} aria-hidden="true" />
		</button>
	)
	return (
		<>
			<section className="lb-daily-lib__sec" aria-label="Place on the page">
				<div className="lb-daily-insp__sechead">
					<h4 className="lb-daily-lib__seclabel">Place on the page</h4>
					<span className="lb-daily-lib__badge">{placeOf(widget)}</span>
				</div>
				<div
					className="lb-daily-insp__map"
					role="img"
					aria-label={`Page grid, ${grid.cols} columns by ${grid.rows} rows. ${title} sits at ${placeOf(widget)}.`}
					style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }}
				>
					{widgets
						.filter((w) => w.id !== widget.id)
						.map((w) => (
							<span key={w.id} className="lb-daily-insp__mw" style={area(w)}>
								{widgetTitle(w, setup.templates)}
							</span>
						))}
					<span className="lb-daily-insp__mw is-selected" style={area(widget)}>
						<GripHorizontal size={12} aria-hidden="true" />
						<span>{title}</span>
					</span>
				</div>
			</section>
			<section className="lb-daily-lib__sec" aria-label="Size and position">
				<div className="lb-daily-insp__controls">
					<div className="lb-daily-insp__ctl">
						<span className="lb-daily-lib__seclabel">Height</span>
						<div className="lb-daily-insp__stepper" role="group" aria-label="Height">
							<button type="button" className="lb-daily-insp__ib" aria-label="One row shorter" disabled={widget.h <= 1} onClick={() => onChange({ ...widget, h: widget.h - 1 })}>
								<Minus size={15} aria-hidden="true" />
							</button>
							<output aria-live="polite">
								{widget.h} row{widget.h === 1 ? '' : 's'}
							</output>
							<button type="button" className="lb-daily-insp__ib" aria-label="One row taller" disabled={widget.row + widget.h >= grid.rows} onClick={() => onChange({ ...widget, h: widget.h + 1 })}>
								<Plus size={15} aria-hidden="true" />
							</button>
						</div>
					</div>
					{/* Dragging the grip needs a mouse; these work under a finger too. */}
					<div className="lb-daily-insp__ctl">
						<span className="lb-daily-lib__seclabel">Move</span>
						<div className="lb-daily-insp__pad" role="group" aria-label="Move">
							<span />
							{moveButton(moves[0])}
							<span />
							{moveButton(moves[1])}
							<span className="lb-daily-insp__paddot" aria-hidden="true">
								<Move size={14} />
							</span>
							{moveButton(moves[2])}
							<span />
							{moveButton(moves[3])}
							<span />
						</div>
					</div>
				</div>
				<p className="lb-daily-lib__hint lb-daily-insp__hint">On the page, drag its grip to move it and its bottom edge to resize.</p>
			</section>
		</>
	)
}

/* ------------------------------------------------------------------------------------------ look */

/** The widget's name, and for a block its icon grid and heading. */
function LookSection({ setup, widget, onChange, set }: { setup: DailySetup; widget: Widget; onChange: (widget: Widget) => void; set: (config: Partial<Widget['config']>) => void }) {
	const template = templateOf(setup, widget)
	const title = widgetTitle(widget, setup.templates)
	const id = useId()
	const block = widget.type === 'block'
	const side = (value: number | undefined, unit: string, onPick: (n: number | undefined) => void) => (
		<select className="lb-daily-lib__field lb-daily-insp__select" aria-label={`${unit[0]!.toUpperCase()}${unit.slice(1)}s`} value={value ?? ''} onChange={(e) => onPick(e.target.value ? Number(e.target.value) : undefined)}>
			<option value="">Auto {unit}s</option>
			{Array.from({ length: GRID_MAX }, (_, i) => i + 1).map((n) => (
				<option key={n} value={n}>
					{n} {unit}
					{n === 1 ? '' : 's'}
				</option>
			))}
		</select>
	)
	return (
		<>
			<section className="lb-daily-lib__sec" aria-label={block ? 'Name' : 'Title'}>
				<label className="lb-daily-lib__seclabel" htmlFor={id}>
					{block ? 'Name' : 'Title'}
				</label>
				<input
					id={id}
					className="lb-daily-lib__field lb-daily-insp__wide"
					value={widget.title ?? ''}
					placeholder={block && template ? template.name : title}
					autoComplete="off"
					onChange={(e) => {
						const { title: _, ...rest } = widget
						onChange(e.target.value ? { ...rest, title: e.target.value } : rest)
					}}
				/>
				<p className="lb-daily-lib__hint lb-daily-insp__hint">{block && template ? 'Leave it empty to use the template’s name.' : 'Leave it empty to use the widget’s own name.'}</p>
			</section>
			{block && (
				<>
					<section className="lb-daily-lib__sec" aria-label="Icon grid">
						<span className="lb-daily-lib__seclabel">Icon grid</span>
						<div className="lb-daily-insp__gridsel">
							{side(widget.config.iconRows, 'row', (iconRows) => set({ iconRows }))}
							<span aria-hidden="true">×</span>
							{side(widget.config.iconCols, 'column', (iconCols) => set({ iconCols }))}
						</div>
						<p className="lb-daily-lib__hint lb-daily-insp__hint">The icons grow or shrink to fill the grid. The checklist takes the room under it.</p>
					</section>
					<section className="lb-daily-lib__sec" aria-label="Heading">
						<SwitchRow label="Show the heading" desc="The name above the icons." checked={!widget.config.hideTitle} onChange={(shown) => set({ hideTitle: !shown })} />
					</section>
				</>
			)}
		</>
	)
}

/* --------------------------------------------------------------------------------- the others' */

function PhysicalSection({ setup, widget, set }: { setup: DailySetup; widget: Widget; set: (config: Partial<Widget['config']>) => void }) {
	return (
		<>
			<Sec title="Numbers to write down" count={(widget.config.metricIds ?? []).length}>
				{setup.metrics.length ? (
					<ChipPicks options={setup.metrics.map((m) => ({ id: m.id, label: m.name }))} selected={widget.config.metricIds ?? []} onChange={(metricIds) => set({ metricIds })} />
				) : (
					<p className="lb-daily-lib__empty">No numbers yet. Add them under Page settings, Numbers.</p>
				)}
			</Sec>
			<Sec title="Also on the block">
				<SwitchRow label="Fasting" desc="The kind of fast, ticked each day." checked={widget.config.fasting !== false} onChange={(fasting) => set({ fasting })} />
				<SwitchRow label="Food log" desc="Photos of what was eaten." checked={widget.config.food !== false} onChange={(food) => set({ food })} />
			</Sec>
		</>
	)
}

/** The goals the fasting app offers, to pick with one press. */
const GOAL_PRESETS = [12, 16, 18, 20, 24, 36, 48, 72] as const

function FastingSection({ widget, set }: { widget: Widget; set: (config: Partial<Widget['config']>) => void }) {
	const goal = goalOf(widget.config.goalHours)
	return (
		<Sec title="Goal" count={`${goal}h`}>
			<div className="lb-daily-insp__chips" role="group" aria-label="Goal">
				{GOAL_PRESETS.map((hours) => (
					<button key={hours} type="button" className="lb-daily-lib__chip lb-daily-insp__chip" aria-pressed={goal === hours} onClick={() => set({ goalHours: hours })}>
						{hours}h
					</button>
				))}
			</div>
			<label className="lb-daily-row">
				<input
					className="lb-daily-input lb-daily-input--number"
					type="number"
					inputMode="decimal"
					min={1}
					max={MAX_GOAL_HOURS}
					step="any"
					aria-label="Goal in hours"
					value={goal}
					onChange={(e) => {
						const hours = Number(e.target.value)
						if (Number.isFinite(hours) && hours > 0) set({ goalHours: Math.min(MAX_GOAL_HOURS, hours) })
					}}
				/>
				<span className="lb-daily-lib__desc">hours. The ring fills once over the goal, or once a day for a longer one.</span>
			</label>
		</Sec>
	)
}

function PickSection({ widget, boards, set }: { widget: Widget; boards: readonly BoardSummary[]; set: (config: Partial<Widget['config']>) => void }) {
	// Every list any board offers, under its board's name: a source's lists can belong to boards (DARK-14).
	const groups = useValue(
		'lifeboard:daily-pick-lists',
		() => {
			const seen = new Set<string>()
			const out: { board: string; boardId: string; options: { key: string; label: string }[] }[] = []
			for (const board of [{ id: '', name: 'Anywhere' }, ...boards]) {
				const options: { key: string; label: string }[] = []
				for (const source of offeredItemSources()) {
					// Read whole to pick the day's one, which a list of every game there is can't be.
					if (source.drawOnly) continue
					for (const choice of source.choices(board.id)) {
						const key = sourceKey(source.id, choice.id)
						if (seen.has(key)) continue
						seen.add(key)
						options.push({ key, label: `${source.label}: ${choice.label}` })
					}
				}
				if (options.length) out.push({ board: board.name, boardId: board.id, options })
			}
			return out
		},
		[boards]
	)
	const sourceId = useId()
	const boardId = useId()
	return (
		<>
			<section className="lb-daily-lib__sec" aria-label="Draw from">
				<label className="lb-daily-lib__seclabel" htmlFor={sourceId}>
					Draw from
				</label>
				<select
					id={sourceId}
					className="lb-daily-lib__field lb-daily-insp__wide"
					value={widget.config.source ?? ''}
					onChange={(e) => {
						const source = e.target.value
						// A list of one board's: its stamps go to that board unless another was chosen.
						const board = groups.find((g) => g.options.some((o) => o.key === source))?.boardId
						set(!widget.config.board && board ? { source, board } : { source })
					}}
				>
					<option value="">Choose a list</option>
					{groups.map((g) => (
						<optgroup key={g.board} label={g.board}>
							{g.options.map((o) => (
								<option key={o.key} value={o.key}>
									{o.label}
								</option>
							))}
						</optgroup>
					))}
				</select>
				<p className="lb-daily-lib__hint lb-daily-insp__hint">A new draw each day. Another one never repeats a draw from the last 30 days, and skips what the board below has stamped.</p>
			</section>
			<section className="lb-daily-lib__sec" aria-label="Save stamps to">
				<label className="lb-daily-lib__seclabel" htmlFor={boardId}>
					Save stamps to
				</label>
				<select id={boardId} className="lb-daily-lib__field lb-daily-insp__wide" value={widget.config.board ?? ''} onChange={(e) => set({ board: e.target.value })}>
					<option value="">Choose a board</option>
					{boards.map((b) => (
						<option key={b.id} value={b.id}>
							{b.name}
						</option>
					))}
				</select>
				<p className="lb-daily-lib__hint lb-daily-insp__hint">Liked, Disliked and Unsure are filed on this board, as a randomizer’s stamps there are.</p>
				<PickBoardStatus widget={widget} boards={boards} />
			</section>
			<PickChooser widget={widget} />
		</>
	)
}

/** Where the pick's stamps end up, and the way to the board they are filed on. */
function PickBoardStatus({ widget, boards }: { widget: Widget; boards: readonly BoardSummary[] }) {
	const { openBoard } = useDaily()
	const stamps = useValue('lifeboard:daily-pick-stamps', () => getItemStamps(), [])
	const board = boards.find((b) => b.id === widget.config.board)
	const note = (text: ReactNode) => <p className="lb-daily-lib__empty">{text}</p>
	if (!stamps?.stamp) return note('The Randomizer is off, so stamps stay on the page.')
	if (!widget.config.board) return note('With no board chosen, stamps stay on the page.')
	if (!board) return note('That board is gone: stamps stay on the page until another is chosen.')
	return (
		<span>
			<button type="button" className="lb-daily-lib__add" onClick={() => openBoard(board)}>
				Open {board.name} <ChevronRight size={14} aria-hidden="true" />
			</button>
		</span>
	)
}

/** The day's pick chosen by hand from its list, say an album heard apart from the draw. */
function PickChooser({ widget }: { widget: Widget }) {
	const { day, page, updatePage } = useDaily()
	const source = widget.config.source ?? ''
	const resolved = useValue('lifeboard:daily-pick-source', () => resolveItemSource(source), [source])
	const entries = useValue('lifeboard:daily-pick-entries', () => (source ? sourceEntries(source) : []), [source])
	if (!source || resolved.type !== 'source' || !entries.length) return null
	const current = page.picks[widget.id]
	return (
		<Sec title={`Pick for ${longDay(day)}`}>
			{current && <p className="lb-daily-lib__hint lb-daily-insp__hint">Now: {[current.title, current.creator].filter(Boolean).join(' · ')}</p>}
			<PickSearch
				entries={entries}
				listName={resolved.name}
				onChoose={({ id, title, creator, year, cover, url }) =>
					updatePage((p) => ({
						...p,
						picks: { ...p.picks, [widget.id]: { source, id, title, creator, year, cover, url, draws: current?.draws ?? 0, stamp: '', impression: '' } },
					}))
				}
			/>
			<p className="lb-daily-lib__hint lb-daily-insp__hint">Choose one to make it this day’s pick instead of the draw.</p>
		</Sec>
	)
}

function FocusSection({ setup, focus }: { setup: DailySetup; focus: string }) {
	const area = setup.areas.find((a) => a.id === focus)
	if (!area) return <p className="lb-daily-lib__empty">No focus today. Set the week’s cycle beside the pages, or the day’s focus in the header.</p>
	return (
		<Sec title={`${area.name} tasks`} count={area.tasks.length}>
			<p className="lb-daily-lib__hint lb-daily-insp__hint">Shown on every {area.name} day.</p>
			<ChecklistEditor
				idBase="lb-daily-insp-new-focus"
				items={area.tasks}
				label={`${area.name} task`}
				newLabel="New task"
				placeholder={`A ${area.name} task`}
				empty={`No ${area.name} tasks yet.`}
				onChange={(tasks) => updateSetup((s) => ({ ...s, areas: s.areas.map((a) => (a.id === area.id ? { ...a, tasks } : a)) }))}
			/>
		</Sec>
	)
}


/** What a habit row or a number can count, as options. */
function refOptions(setup: DailySetup): { value: string; label: string; ref: TrackRef }[] {
	return [
		...setup.iconTasks.map((t) => ({ value: `tick:${t.id}`, label: `Ticked: ${t.name}`, ref: { kind: 'tick', id: t.id } as TrackRef })),
		...checklistItems(setup).map((i) => ({ value: `tick:${i.id}`, label: `Ticked: ${i.text || 'item'}${itemTemplateName(setup, i.id)}`, ref: { kind: 'tick', id: i.id } as TrackRef })),
		...setup.metrics.map((m) => ({ value: `metric:${m.id}`, label: `Number: ${m.name}`, ref: { kind: 'metric', id: m.id } as TrackRef })),
		{ value: 'fasting', label: 'Fasted', ref: { kind: 'fasting' } },
		{ value: 'pick', label: 'Daily pick stamped or noted', ref: { kind: 'pick' } },
	]
}

const itemTemplateName = (setup: DailySetup, id: string) => {
	const t = setup.templates.find((x) => x.items.some((i) => i.id === id))
	return t ? ` (${t.name})` : ''
}

const refValue = (ref: TrackRef) => (ref.kind === 'tick' || ref.kind === 'metric' ? `${ref.kind}:${ref.id}` : ref.kind)

/** The rows of a habit grid or of the week's numbers: what each counts, and out of how many. */
function RowsSection({ setup, rows, onRows }: { setup: DailySetup; rows: readonly TrackRow[]; onRows: (rows: TrackRow[]) => void }) {
	const options = refOptions(setup)
	const update = (id: string, change: Partial<TrackRow>) => onRows(rows.map((r) => (r.id === id ? { ...r, ...change } : r)))
	return (
		<Sec title="Rows" count={rows.length}>
			{!rows.length && <p className="lb-daily-lib__empty">No rows yet. Add one, and the daily pages fill it in.</p>}
			{rows.map((row, i) => {
				const name = row.label || rowName(setup, row)
				return (
					<div key={row.id} className="lb-daily-insp__cycle">
						<div className="lb-daily-insp__row">
							<input className="lb-daily-lib__cinput" value={row.label} placeholder={rowName(setup, row)} aria-label="Row name" autoComplete="off" onChange={(e) => update(row.id, { label: e.target.value })} />
							<Arrows name={name} i={i} n={rows.length} onMove={(to) => onRows(move(rows, i, to))} />
							<button type="button" className="lb-daily-lib__ibtn" aria-label={`Remove ${name}`} onClick={() => onRows(rows.filter((r) => r.id !== row.id))}>
								<X size={14} aria-hidden="true" />
							</button>
						</div>
						<div className="lb-daily-insp__counts">
							<select className="lb-daily-lib__field" aria-label={`What ${name} counts`} value={refValue(row.ref)} onChange={(e) => update(row.id, { ref: options.find((o) => o.value === e.target.value)?.ref ?? row.ref })}>
								{options.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
							<input
								className="lb-daily-lib__field lb-daily-insp__unit"
								type="number"
								min={0}
								placeholder="Target"
								aria-label={`Weekly target for ${name}`}
								value={row.target ?? ''}
								onChange={(e) => {
									const { target: _, ...rest } = row
									const n = Number(e.target.value)
									onRows(rows.map((r) => (r.id === row.id ? (e.target.value && n > 0 ? { ...rest, target: n } : rest) : r)))
								}}
							/>
						</div>
					</div>
				)
			})}
			<button type="button" className="lb-daily-lib__dashed" disabled={!options.length} onClick={() => onRows([...rows, { id: newId('r'), label: '', ref: options[0]!.ref }])}>
				<Plus size={15} aria-hidden="true" /> Add row
			</button>
			<p className="lb-daily-lib__hint lb-daily-insp__hint">A target is out of how many a week, so Swim with 5 reads 3/5.</p>
		</Sec>
	)
}

/* ------------------------------------------------------------------------------------- the review */

const LOG_COLUMN_NAMES: Record<LogColumn, string> = { rating: 'Rating', pages: 'Pages', done: 'Done' }

/** What a widget of the weekly or the monthly review shows. */
function ReviewSection({ setup, widget, set }: { setup: DailySetup; widget: Widget & { type: ReviewType }; set: (config: Partial<Widget['config']>) => void }) {
	// Chips are picked in any order; what they pick is kept in the order of the list they are from.
	const inOrder = (all: readonly { id: string }[], ids: readonly string[]) => all.map((x) => x.id).filter((id) => ids.includes(id))
	switch (widget.type) {
		case 'habits':
		case 'numbers':
		case 'monthHabits':
		case 'monthNumbers':
			return <RowsSection setup={setup} rows={widget.config.rows ?? []} onRows={(rows) => set({ rows })} />
		case 'creative':
		case 'monthGoals': {
			const selected = widget.config.areaIds ?? setup.areas.map((a) => a.id)
			return (
				<Sec title="Areas" count={selected.length}>
					{setup.areas.length ? (
						<ChipPicks options={setup.areas.map((a) => ({ id: a.id, label: a.name, color: a.color }))} selected={selected} onChange={(ids) => set({ areaIds: inOrder(setup.areas, ids) })} />
					) : (
						<p className="lb-daily-lib__empty">No areas yet. Add them under Page settings, Areas.</p>
					)}
				</Sec>
			)
		}
		case 'logs':
		case 'monthLogs': {
			const selected = widget.config.listIds ?? setup.logLists.map((l) => l.id)
			const setLists = (logLists: LogList[]) => updateSetup((s) => ({ ...s, logLists }))
			return (
				<>
					<Sec title="Lists shown" count={selected.length}>
						{setup.logLists.length ? (
							<ChipPicks options={setup.logLists.map((l) => ({ id: l.id, label: l.name || 'Untitled' }))} selected={selected} onChange={(ids) => set({ listIds: inOrder(setup.logLists, ids) })} />
						) : (
							<p className="lb-daily-lib__empty">No log lists yet. Add one below.</p>
						)}
					</Sec>
					<Sec title="Log lists" count={setup.logLists.length}>
						{setup.logLists.map((l, i) => (
							<div key={l.id} className="lb-daily-insp__cycle">
								<div className="lb-daily-insp__row">
									<input className="lb-daily-lib__cinput" value={l.name} aria-label="List name" autoComplete="off" onChange={(e) => setLists(setup.logLists.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))} />
									<Arrows name={l.name} i={i} n={setup.logLists.length} onMove={(to) => setLists(move(setup.logLists, i, to))} />
									<button type="button" className="lb-daily-lib__ibtn" aria-label={`Delete ${l.name}`} onClick={() => setLists(setup.logLists.filter((x) => x.id !== l.id))}>
										<X size={14} aria-hidden="true" />
									</button>
								</div>
								<ChipPicks
									options={(Object.keys(LOG_COLUMN_NAMES) as LogColumn[]).map((c) => ({ id: c, label: LOG_COLUMN_NAMES[c] }))}
									selected={l.columns}
									onChange={(ids) => setLists(setup.logLists.map((x) => (x.id === l.id ? { ...x, columns: (Object.keys(LOG_COLUMN_NAMES) as LogColumn[]).filter((c) => ids.includes(c)) } : x)))}
								/>
							</div>
						))}
						<button type="button" className="lb-daily-lib__dashed" onClick={() => setLists([...setup.logLists, { id: newId('l'), name: 'New list', columns: ['rating'] }])}>
							<Plus size={15} aria-hidden="true" /> Add list
						</button>
						<p className="lb-daily-lib__hint lb-daily-insp__hint">What a line in a list takes beside its title: a rating, a page count, a Done box.</p>
					</Sec>
				</>
			)
		}
		case 'reflection':
		case 'monthReflection':
			return (
				<Sec title="Questions" count={(widget.config.prompts ?? []).length}>
					<ChecklistEditor
						idBase={`lb-daily-insp-new-${widget.id}`}
						box={false}
						items={widget.config.prompts ?? []}
						label="Question"
						newLabel="New question"
						placeholder="For example, Went well"
						empty="No questions yet."
						onChange={(prompts) => set({ prompts })}
					/>
					{widget.type === 'reflection' && <p className="lb-daily-lib__hint lb-daily-insp__hint">The answer to the last one is shown back in the next week’s review.</p>}
				</Sec>
			)
		case 'nextWeek':
			return (
				<Sec title="Evenings">
					<SwitchRow label="A note under each evening" desc="A line for what the evening holds, say Kendo." checked={widget.config.notes !== false} onChange={(notes) => set({ notes })} />
				</Sec>
			)
		default:
			return null
	}
}

/* -------------------------------------------------------------------------------- page settings */

const AREA_COLORS = ['#6c8cff', '#3dd68c', '#e5484d', '#f5c451', '#b06cff', '#ff8c42', '#4cc9f0', '#9a9aa4']

const PAGE_HINTS: Record<PageTab, string> = {
	areas: 'These settings are every page’s, and apply straight away.',
	week: 'Each week takes a cycle of areas, chosen by hand. A week’s days take its areas in turn, unless its evenings are planned in the review.',
	numbers: 'Numbers you write down each day. Avg or sum sets how a week adds them up.',
}

/**
 * The journal's settings: areas, cycles, numbers. In the Inspector while nothing is selected, and on the
 * journal's page in Settings → Extensions (`JournalSettings.tsx`), where `inSettings` drops the line
 * about selecting a widget.
 */
export function PageSettings({ setup, tab, inSettings = false }: { setup: DailySetup; tab: PageTab; inSettings?: boolean }) {
	const set = (change: Partial<DailySetup>) => updateSetup((s) => ({ ...s, ...change }))
	const reviewDayId = useId()
	return (
		<>
			<p className="lb-daily-lib__explain lb-daily-insp__explain">
				{PAGE_HINTS[tab]}
				{tab === 'areas' && !inSettings && ' Select a widget on the page to change it.'}
			</p>
			{tab === 'areas' && (
				<>
					<Sec title="Areas you rotate through" count={setup.areas.length}>
						{setup.areas.length ? (
							<ul className="lb-daily-insp__box">
								{setup.areas.map((a, i) => (
									<li key={a.id} className="lb-daily-insp__row">
										<input
											type="color"
											className="lb-daily-insp__color"
											value={a.color}
											aria-label={`${a.name}'s colour`}
											onChange={(e) => set({ areas: setup.areas.map((x) => (x.id === a.id ? { ...x, color: e.target.value } : x)) })}
										/>
										<input className="lb-daily-lib__cinput" value={a.name} aria-label="Area name" autoComplete="off" onChange={(e) => set({ areas: setup.areas.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)) })} />
										<Arrows name={a.name} i={i} n={setup.areas.length} onMove={(to) => set({ areas: move(setup.areas, i, to) })} />
										<button
											type="button"
											className="lb-daily-lib__ibtn"
											aria-label={`Delete ${a.name}`}
											onClick={() => set({ areas: setup.areas.filter((x) => x.id !== a.id), cycles: setup.cycles.map((c) => ({ ...c, areaIds: c.areaIds.filter((id) => id !== a.id) })) })}
										>
											<X size={14} aria-hidden="true" />
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="lb-daily-lib__empty">No areas yet. Add the parts of life you give your evenings to.</p>
						)}
						<button
							type="button"
							className="lb-daily-lib__dashed"
							onClick={() => set({ areas: [...setup.areas, { id: newId('a'), name: 'New area', color: AREA_COLORS[setup.areas.length % AREA_COLORS.length]!, tasks: [] }] })}
						>
							<Plus size={15} aria-hidden="true" /> Add area
						</button>
					</Sec>
					<Sec title="Kinds of fast" count={setup.fasting.length}>
						<ChecklistEditor
							idBase="lb-daily-insp-new-fast"
							box={false}
							items={setup.fasting.map((f) => ({ id: f.id, text: f.name }))}
							label="Kind of fast"
							newLabel="New kind"
							placeholder="For example, 18:6"
							empty="No kinds of fast yet."
							onChange={(items) => set({ fasting: items.map((i) => ({ id: i.id, name: i.text })) })}
						/>
					</Sec>
				</>
			)}
			{tab === 'week' && (
				<>
					<Sec title="Week cycles" count={setup.cycles.length}>
						{setup.cycles.map((c, i) => (
							<div key={c.id} className="lb-daily-insp__cycle">
								<div className="lb-daily-insp__row">
									<input className="lb-daily-lib__cinput" value={c.name} aria-label="Cycle name" autoComplete="off" onChange={(e) => set({ cycles: setup.cycles.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) })} />
									<Arrows name={c.name} i={i} n={setup.cycles.length} onMove={(to) => set({ cycles: move(setup.cycles, i, to) })} />
									<button type="button" className="lb-daily-lib__ibtn" aria-label={`Delete ${c.name}`} onClick={() => set({ cycles: setup.cycles.filter((x) => x.id !== c.id) })}>
										<X size={14} aria-hidden="true" />
									</button>
								</div>
								{setup.areas.length ? (
									<ChipPicks
										options={setup.areas.map((a) => ({ id: a.id, label: a.name, color: a.color }))}
										selected={c.areaIds}
										onChange={(areaIds) => set({ cycles: setup.cycles.map((x) => (x.id === c.id ? { ...x, areaIds: setup.areas.map((a) => a.id).filter((id) => areaIds.includes(id)) } : x)) })}
									/>
								) : (
									<span className="lb-daily-lib__desc">Add areas first, under Areas.</span>
								)}
							</div>
						))}
						<button type="button" className="lb-daily-lib__dashed" onClick={() => set({ cycles: [...setup.cycles, { id: newId('c'), name: `W${setup.cycles.length + 1}`, areaIds: [] }] })}>
							<Plus size={15} aria-hidden="true" /> Add cycle
						</button>
					</Sec>
					<Sec title="Tasks">
						<SwitchRow label="Carry unticked tasks" desc="They move to the next page." checked={setup.carryTasks} onChange={(carryTasks) => set({ carryTasks })} />
					</Sec>
					<section className="lb-daily-lib__sec" aria-label="Review day">
						<label className="lb-daily-lib__seclabel" htmlFor={reviewDayId}>
							Review day
						</label>
						<select id={reviewDayId} className="lb-daily-lib__field lb-daily-insp__wide" value={setup.reviewDay} onChange={(e) => set({ reviewDay: Number(e.target.value) })}>
							{WEEKDAYS.map((d, i) => (
								<option key={d} value={i}>
									{d}
								</option>
							))}
						</select>
						<p className="lb-daily-lib__hint lb-daily-insp__hint">The day the week’s review is due. It has a star on its tab.</p>
					</section>
				</>
			)}
			{tab === 'numbers' && (
				<Sec title="Numbers you track" count={setup.metrics.length}>
					{setup.metrics.length ? (
						<ul className="lb-daily-insp__box">
							{setup.metrics.map((m) => (
								<li key={m.id} className="lb-daily-insp__row">
									<input className="lb-daily-lib__cinput" value={m.name} aria-label="Number name" autoComplete="off" onChange={(e) => set({ metrics: setup.metrics.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) })} />
									<input
										className="lb-daily-lib__field lb-daily-insp__unit"
										value={m.unit}
										placeholder="unit"
										aria-label="Unit"
										autoComplete="off"
										onChange={(e) => set({ metrics: setup.metrics.map((x) => (x.id === m.id ? { ...x, unit: e.target.value } : x)) })}
									/>
									<select
										className="lb-daily-lib__field lb-daily-insp__total"
										aria-label="Weekly total"
										value={m.total}
										onChange={(e) => set({ metrics: setup.metrics.map((x) => (x.id === m.id ? { ...x, total: e.target.value === 'sum' ? 'sum' : 'avg' } : x)) })}
									>
										<option value="avg">avg</option>
										<option value="sum">sum</option>
									</select>
									<button type="button" className="lb-daily-lib__ibtn" aria-label={`Delete ${m.name}`} onClick={() => set({ metrics: setup.metrics.filter((x) => x.id !== m.id) })}>
										<X size={14} aria-hidden="true" />
									</button>
								</li>
							))}
						</ul>
					) : (
						<p className="lb-daily-lib__empty">No numbers yet. Add one to write it down each day.</p>
					)}
					<button type="button" className="lb-daily-lib__dashed" onClick={() => set({ metrics: [...setup.metrics, { id: newId('m'), name: 'New number', unit: '', total: 'sum' }] })}>
						<Plus size={15} aria-hidden="true" /> Add number
					</button>
				</Sec>
			)}
		</>
	)
}
