import {
	Activity,
	ArrowDown,
	ArrowLeft,
	ArrowUp,
	Blocks,
	CalendarCheck,
	CalendarClock,
	CalendarDays,
	CalendarRange,
	ChartColumn,
	Check,
	ChevronRight,
	Columns3,
	Dices,
	Goal,
	History,
	Layers,
	LayoutDashboard,
	ListChecks,
	ListTodo,
	MessageCircleQuestion,
	Move,
	NotebookText,
	PenLine,
	Plus,
	RotateCw,
	SquareCheck,
	SquareCheckBig,
	StickyNote,
	Table2,
	Target,
	Timer,
	Trash2,
	X,
	type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { CatalogueIcon, InlineIconPicker } from '../app/boardLook/iconBridge'
import { move } from './fields'
import { WIDGET_GROUPS, previewColumns, repeats, templateBadge, templateSummary, templatesWith, toggleIconTask, toneOf, type Badge, type Tone } from './libraryParts'
import { newId, withoutTemplate, type BlockContents, type BlockTemplate, type DailySetup, type IconTask, type PageKind, type TaskText, type Widget, type WidgetType } from './model'
import { updateSetup } from './store'
import { WIDGET_NAMES } from './widgets'

/** What a drag from the Library, or of a widget's grip, carries. */
export const DRAG_TYPE = 'application/x-lifeboard-daily'

export type DragPayload = { kind: 'new'; type: WidgetType; templateId?: string } | { kind: 'move'; id: string }

const DESCRIPTIONS: Record<WidgetType, string> = {
	header: 'Date, weekday strip, week and cycle',
	block: 'A new block of icon tasks to cross out',
	tasks: 'The day’s checklist, with an add row',
	physical: 'Icon tasks, numbers, fasting, food photos',
	fasting: 'A fasting timer on a ring that fills',
	pick: 'A daily draw from any list, with stamps',
	focus: 'Follows the week cycle',
	notes: 'Free text for the day',
	reviewLink: 'Opens the weekly review',
	nextWeek: 'Next week’s cycle and evenings',
	weeklyTasks: 'Next week’s tasks, each put on a day',
	rotation: 'Evenings per area over the month’s weeks',
	logs: 'Your log lists: watched, read…',
	habits: 'Filled from the daily pages',
	numbers: 'Totals and averages from the pages',
	creative: 'Goal, done and next per area',
	reflection: 'Your own questions for the week',
	picks: 'The week’s draws, stamps and impressions',
	monthPlan: 'A cycle for each week of next month',
	monthGoals: 'One goal per area, shown in the weekly reviews',
	monthWeeks: 'The weekly reviews side by side',
	monthHabits: 'Every day of the month, row by row',
	monthNumbers: 'Each week’s totals, and the month’s',
	monthLogs: 'What the weeks logged, in one place',
	monthPicks: 'The month’s draws and their stamps',
	monthReflection: 'Your own questions for the month',
}

export const WIDGET_ICONS: Record<WidgetType, LucideIcon> = {
	header: CalendarDays,
	focus: Target,
	reviewLink: History,
	block: Blocks,
	tasks: ListChecks,
	physical: Activity,
	fasting: Timer,
	notes: StickyNote,
	pick: Dices,
	nextWeek: CalendarClock,
	weeklyTasks: ListTodo,
	rotation: RotateCw,
	logs: NotebookText,
	habits: SquareCheckBig,
	numbers: ChartColumn,
	creative: PenLine,
	reflection: MessageCircleQuestion,
	picks: Dices,
	monthPlan: CalendarRange,
	monthGoals: Goal,
	monthWeeks: Columns3,
	monthHabits: CalendarCheck,
	monthNumbers: Table2,
	monthLogs: NotebookText,
	monthPicks: Dices,
	monthReflection: MessageCircleQuestion,
}

type Section = 'widgets' | 'templates' | 'icons'

const SECTIONS: readonly RailTab<Section>[] = [
	{ id: 'widgets', label: 'Widgets', icon: LayoutDashboard },
	{ id: 'templates', label: 'Templates', icon: Layers },
	{ id: 'icons', label: 'Icon tasks', icon: SquareCheck },
]

/** What the Library has drilled into: a template or an icon task, edited on a level of its own. */
type Detail = { kind: 'template' | 'icon'; id: string; fresh?: boolean }

/** How long an Add button says Added. */
const ADDED_MS = 1200

/**
 * The Library (DARK-18): the widgets, the block templates and the icon tasks, each a section to browse.
 * A template or an icon task opens its editor over the list, with a way back, so editing never crowds
 * what is being browsed.
 */
export function Library({
	mode,
	setup,
	widgets,
	onAdd,
	onSelect,
	reveal,
}: {
	mode: PageKind
	setup: DailySetup
	widgets: readonly Widget[]
	onAdd: (payload: DragPayload & { kind: 'new' }) => boolean
	onSelect: (id: string) => void
	/** A template to open in the Templates section (the Inspector's Edit template), with a count so asking twice opens it twice. */
	reveal: { id: string; n: number } | null
}) {
	const [section, setSection] = useState<Section>('widgets')
	const [stack, setStack] = useState<Detail[]>([])
	/** Which way the editor's content came in: deeper, or back from deeper. */
	const [direction, setDirection] = useState<'in' | 'back'>('in')
	/** What had focus in the list before drilling in, to go back to. */
	const trigger = useRef<HTMLElement | null>(null)
	const root = useRef<HTMLElement>(null)

	// A template or icon task deleted from under its editor (another tab, another device) closes it.
	const live = stack.filter((d) => (d.kind === 'template' ? setup.templates.some((t) => t.id === d.id) : setup.iconTasks.some((t) => t.id === d.id)))
	const current = live[live.length - 1] ?? null
	/** The editor last open, still drawn while it slides away. */
	const shown = useRef<Detail | null>(null)
	if (current) shown.current = current
	const drawn = current ?? (shown.current && live.length === 0 ? shown.current : null)

	const drill = (detail: Detail) => {
		if (!live.length && document.activeElement instanceof HTMLElement && root.current?.contains(document.activeElement)) trigger.current = document.activeElement
		setDirection('in')
		setStack([...live, detail])
	}
	const back = () => {
		setDirection('back')
		setStack(live.slice(0, -1))
	}

	useEffect(() => {
		if (!reveal) return
		setSection('templates')
		setDirection('in')
		trigger.current = null
		setStack([{ kind: 'template', id: reveal.id }])
	}, [reveal])

	// Focus follows the level: the new editor's first field or its back arrow, or what opened it.
	const depth = live.length
	const top = current ? `${current.kind}:${current.id}` : ''
	const first = useRef(true)
	useLayoutEffect(() => {
		if (first.current) {
			first.current = false
			return
		}
		const panel = root.current
		if (!panel) return
		if (depth) {
			const target = current?.fresh ? panel.querySelector<HTMLInputElement>('.lb-daily-lib__l2 .lb-daily-lib__title') : panel.querySelector<HTMLElement>('.lb-daily-lib__l2 .lb-daily-lib__back')
			target?.focus({ preventScroll: true })
			if (current?.fresh && target instanceof HTMLInputElement) target.select()
		} else {
			const back = trigger.current?.isConnected ? trigger.current : panel.querySelector<HTMLElement>('.lb-daily-lib__rail [aria-selected="true"]')
			back?.focus({ preventScroll: true })
			trigger.current = null
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the level changes, not on every edit
	}, [depth, top])

	const backLabel = live.length > 1 ? nameOf(setup, live[live.length - 2]!) : drawn?.kind === 'icon' ? 'Icon tasks' : 'Templates'

	return (
		<aside className="lb-daily-panel lb-daily-library lb-daily-lib" aria-label="Library" ref={root}>
			<div className={`lb-daily-lib__viewport${current ? ' is-drilled' : ''}`}>
				<div className="lb-daily-lib__level lb-daily-lib__l1" inert={!!current}>
					<header className="lb-daily-panel__head lb-daily-lib__head">
						<h2>Library</h2>
						<span className="lb-daily-faint lb-daily-lib__hint">
							<Move size={13} aria-hidden="true" /> Drag to the page
						</span>
					</header>
					<Rail tabs={SECTIONS} value={section} onChange={setSection} label="Library sections" idBase="lb-daily-lib" />
					<div className="lb-daily-lib__scroll" role="tabpanel" id="lb-daily-lib-panel" aria-labelledby={`lb-daily-lib-tab-${section}`}>
						{section === 'widgets' && <WidgetList mode={mode} widgets={widgets} onAdd={onAdd} onSelect={onSelect} />}
						{section === 'templates' && <TemplateList setup={setup} widgets={widgets} mode={mode} onAdd={onAdd} onOpen={drill} />}
						{section === 'icons' && <IconTaskList setup={setup} onOpen={drill} />}
					</div>
				</div>
				<div className="lb-daily-lib__level lb-daily-lib__l2" role="region" aria-label="Editor" inert={!current}>
					{drawn && (
						<>
							<div className="lb-daily-lib__bar">
								<button type="button" className="lb-daily-lib__back" onClick={back}>
									<ArrowLeft size={16} aria-hidden="true" />
									<span>{backLabel}</span>
								</button>
								{drawn.kind === 'template' && (
									<AddButton
										primary
										label="Add to page"
										aria-label="Add a block of this template to the page"
										disabled={mode !== 'daily'}
										title={mode !== 'daily' ? 'Blocks go on the daily page' : 'Put it in the first gap'}
										onAdd={() => onAdd({ kind: 'new', type: 'block', templateId: drawn.id })}
									/>
								)}
							</div>
							<div key={`${drawn.kind}:${drawn.id}`} className={`lb-daily-lib__scroll lb-daily-lib__l2scroll${current && (live.length > 1 || direction === 'back') ? ` is-swap-${direction}` : ''}`}>
								{drawn.kind === 'template' ? (
									<TemplateEditor setup={setup} widgets={widgets} id={drawn.id} onDeleted={back} />
								) : (
									<IconTaskEditor setup={setup} id={drawn.id} onDeleted={back} onOpenTemplate={(id) => drill({ kind: 'template', id })} />
								)}
							</div>
						</>
					)}
				</div>
			</div>
		</aside>
	)
}

function nameOf(setup: DailySetup, detail: Detail): string {
	const item = detail.kind === 'template' ? setup.templates.find((t) => t.id === detail.id) : setup.iconTasks.find((t) => t.id === detail.id)
	return item?.name || 'Back'
}

/** `FOCUS OF THE DAY` as `Focus of the day`. */
export function sentence(name: string): string {
	return name === name.toUpperCase() ? name.slice(0, 1) + name.slice(1).toLowerCase() : name
}

export function widgetName(type: WidgetType): string {
	return type === 'block' ? 'Icon-task block' : sentence(WIDGET_NAMES[type])
}

/* ------------------------------------------------------------------------------------- level 1 */

/** One of a rail's tabs: an icon over its name. */
export interface RailTab<T extends string> {
	id: T
	label: string
	icon: LucideIcon
}

/**
 * Tabs as the Library draws them, an icon over each name and a bar under the one shown, which slides
 * to the next. The Inspector uses it too, so the two panels read as a pair (DARK-21).
 */
export function Rail<T extends string>({ tabs, value, onChange, label, idBase }: { tabs: readonly RailTab<T>[]; value: T; onChange: (id: T) => void; label: string; idBase: string }) {
	const index = Math.max(0, tabs.findIndex((s) => s.id === value))
	// Arrows move between the tabs, as in any tab list.
	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
		if (!step) return
		e.preventDefault()
		const next = tabs[(index + step + tabs.length) % tabs.length]!
		onChange(next.id)
		e.currentTarget.querySelector<HTMLElement>(`#${idBase}-tab-${next.id}`)?.focus()
	}
	return (
		<div className="lb-daily-lib__rail" role="tablist" aria-label={label} onKeyDown={onKeyDown} style={{ '--i': index, '--n': tabs.length } as CSSProperties}>
			{tabs.map(({ id, label: name, icon: Icon }) => (
				<button
					key={id}
					type="button"
					role="tab"
					id={`${idBase}-tab-${id}`}
					aria-selected={value === id}
					aria-controls={`${idBase}-panel`}
					tabIndex={value === id ? 0 : -1}
					onClick={() => onChange(id)}
				>
					<Icon size={18} strokeWidth={1.75} aria-hidden="true" />
					<span>{name}</span>
				</button>
			))}
			<span className="lb-daily-lib__ind" aria-hidden="true" />
		</div>
	)
}

/** Add, which says Added for a moment once the widget is on the page, and nothing when there was no room. */
function AddButton({
	label = 'Add',
	primary,
	disabled,
	title,
	onAdd,
	...rest
}: {
	label?: string
	primary?: boolean
	disabled?: boolean
	title?: string
	/** True once the widget is on the page. */
	onAdd: () => boolean
	'aria-label': string
}) {
	const [added, setAdded] = useState(false)
	useEffect(() => {
		if (!added) return
		const timer = setTimeout(() => setAdded(false), ADDED_MS)
		return () => clearTimeout(timer)
	}, [added])
	return (
		<button
			type="button"
			className={`${primary ? 'lb-daily-lib__primary' : 'lb-daily-lib__add'}${added ? ' is-added' : ''}`}
			aria-label={rest['aria-label']}
			title={title ?? 'Put it in the first gap'}
			disabled={disabled}
			onClick={() => {
				if (onAdd()) setAdded(true)
			}}
		>
			{added ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
			<span>{added ? 'Added' : label}</span>
		</button>
	)
}

function OnPage({ name, onSelect }: { name: string; onSelect: () => void }) {
	return (
		<button type="button" className="lb-daily-lib__onpage" aria-label={`${name} is on the page. Select it`} title="On the page: select it" onClick={onSelect}>
			<Check size={12} aria-hidden="true" />
			<span>On page</span>
		</button>
	)
}

function dragProps(payload: DragPayload, enabled: boolean) {
	return {
		draggable: enabled,
		onDragStart: (e: DragEvent) => {
			e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload))
			e.dataTransfer.effectAllowed = 'copy'
		},
	}
}

function WidgetList({
	mode,
	widgets,
	onAdd,
	onSelect,
}: {
	mode: PageKind
	widgets: readonly Widget[]
	onAdd: (payload: DragPayload & { kind: 'new' }) => boolean
	onSelect: (id: string) => void
}) {
	return (
		<>
			{WIDGET_GROUPS[mode].map((group) => (
				<section key={group.name} className="lb-daily-lib__group" aria-label={group.name}>
					<h3 className="lb-daily-lib__grouplabel">{group.name}</h3>
					<ul className="lb-daily-lib__rows">
						{group.types.map((type) => {
							const name = widgetName(type)
							const placed = repeats(type) ? undefined : widgets.find((w) => w.type === type)
							const Icon = WIDGET_ICONS[type]
							// One already on the page says so, and pressing that selects it. The daily page can hold
							// a second (two Physicals tracking different numbers), so Add stays; a review holds
							// one of each, so there On page takes Add's place.
							return (
								<li key={type} className="lb-daily-lib__wrow" {...dragProps({ kind: 'new', type }, !(mode !== 'daily' && placed))}>
									<Square tone={toneOf(group, type)}>
										<Icon size={17} strokeWidth={1.75} aria-hidden="true" />
									</Square>
									<span className="lb-daily-lib__text">
										<span className="lb-daily-lib__name">
											{name}
											{placed && mode === 'daily' && <OnPage name={name} onSelect={() => onSelect(placed.id)} />}
										</span>
										<span className="lb-daily-lib__desc">{DESCRIPTIONS[type]}</span>
									</span>
									{placed && mode !== 'daily' ? (
										<OnPage name={name} onSelect={() => onSelect(placed.id)} />
									) : (
										<AddButton aria-label={placed ? `Add another ${name}` : `Add ${name}`} onAdd={() => onAdd({ kind: 'new', type })} />
									)}
								</li>
							)
						})}
					</ul>
				</section>
			))}
		</>
	)
}

export function Square({ tone, children }: { tone: Tone; children: ReactNode }) {
	return (
		<span className="lb-daily-lib__sq" data-tone={tone} aria-hidden="true">
			{children}
		</span>
	)
}

/** An icon task's tile as the Library draws it: its icon, or its name's first letter. */
export function TaskTile({ task, size = 'md' }: { task: IconTask; size?: 'xs' | 'sm' | 'md' | 'xl' }) {
	const px = { xs: 13, sm: 14, md: 17, xl: 34 }[size]
	return (
		<span className={`lb-daily-lib__tile lb-daily-lib__tile--${size}`} aria-hidden="true">
			{task.icon ? <CatalogueIcon name={task.icon} size={px} strokeWidth={1.75} /> : <span className="lb-daily-lib__letter">{task.name.slice(0, 1).toUpperCase()}</span>}
		</span>
	)
}

export function BadgeTag({ badge }: { badge: Badge }) {
	return (
		<span className="lb-daily-lib__badge" data-tone={badge.tone}>
			{badge.text}
		</span>
	)
}

const STRIP_MAX = 6

/** A template card's preview: its first tiles, or its first checklist lines. */
export function Strip({ setup, template }: { setup: DailySetup; template: BlockContents }) {
	const tasks = template.iconTaskIds.flatMap((id) => setup.iconTasks.find((t) => t.id === id) ?? [])
	if (tasks.length)
		return (
			<span className="lb-daily-lib__strip">
				{tasks.slice(0, STRIP_MAX).map((t) => (
					<TaskTile key={t.id} task={t} size="sm" />
				))}
				{tasks.length > STRIP_MAX && <span className="lb-daily-lib__more">+{tasks.length - STRIP_MAX}</span>}
				{template.items.length > 0 && (
					<span className="lb-daily-lib__more">
						<ListChecks size={13} aria-hidden="true" />
						{template.items.length}
					</span>
				)}
			</span>
		)
	if (template.items.length)
		return (
			<span className="lb-daily-lib__lines">
				{template.items.slice(0, 2).map((item) => (
					<span key={item.id} className="lb-daily-lib__line">
						<span className="lb-daily-lib__box" />
						<span>{item.text || 'Untitled item'}</span>
					</span>
				))}
			</span>
		)
	return <span className="lb-daily-lib__desc">Empty: open it to add tasks</span>
}

function TemplateList({
	setup,
	widgets,
	mode,
	onAdd,
	onOpen,
}: {
	setup: DailySetup
	widgets: readonly Widget[]
	mode: PageKind
	onAdd: (payload: DragPayload & { kind: 'new' }) => boolean
	onOpen: (detail: Detail) => void
}) {
	return (
		<>
			<p className="lb-daily-lib__explain">A block made once and put on any page. Changing a template changes every block that follows it.</p>
			<ul className="lb-daily-lib__cards">
				{setup.templates.map((t) => {
					const name = t.name || 'Untitled'
					const badge = templateBadge(setup, widgets, t.id)
					return (
						<li key={t.id} className="lb-daily-lib__card" {...dragProps({ kind: 'new', type: 'block', templateId: t.id }, mode === 'daily')}>
							<button type="button" className="lb-daily-lib__open" aria-label={`Edit template ${name}, ${badge.text}`} onClick={() => onOpen({ kind: 'template', id: t.id })}>
								<span className="lb-daily-lib__cardtop">
									<span className="lb-daily-lib__tname">{name}</span>
									<BadgeTag badge={badge} />
									<ChevronRight className="lb-daily-lib__chev" size={16} aria-hidden="true" />
								</span>
								<Strip setup={setup} template={t} />
								<span className="lb-daily-lib__meta">{templateSummary(t)}</span>
							</button>
							<AddButton
								aria-label={`Add a block of ${name} to the page`}
								disabled={mode !== 'daily'}
								title={mode !== 'daily' ? 'Blocks go on the daily page' : undefined}
								onAdd={() => onAdd({ kind: 'new', type: 'block', templateId: t.id })}
							/>
						</li>
					)
				})}
			</ul>
			<button
				type="button"
				className="lb-daily-lib__dashed"
				onClick={() => {
					const id = newId('b')
					updateSetup((s) => ({ ...s, templates: [...s.templates, { id, name: 'NEW BLOCK', iconTaskIds: [], items: [] }] }))
					onOpen({ kind: 'template', id, fresh: true })
				}}
			>
				<Plus size={15} aria-hidden="true" /> New block template
			</button>
		</>
	)
}

function usage(setup: DailySetup, id: string): string {
	const n = templatesWith(setup, id).length
	return n ? `Used in ${n} template${n === 1 ? '' : 's'}` : 'Not in a template yet'
}

function IconTaskList({ setup, onOpen }: { setup: DailySetup; onOpen: (detail: Detail) => void }) {
	return (
		<>
			<p className="lb-daily-lib__explain">Recurring tasks drawn as tiles you cross out. Put them in a block template to use them.</p>
			<ul className="lb-daily-lib__rows">
				{setup.iconTasks.map((t) => (
					<li key={t.id}>
						<button type="button" className="lb-daily-lib__krow" onClick={() => onOpen({ kind: 'icon', id: t.id })}>
							<TaskTile task={t} />
							<span className="lb-daily-lib__text">
								<span className="lb-daily-lib__name">{t.name || 'Untitled'}</span>
								<span className="lb-daily-lib__desc">{usage(setup, t.id)}</span>
							</span>
							<ChevronRight className="lb-daily-lib__chev" size={16} aria-hidden="true" />
						</button>
					</li>
				))}
			</ul>
			<button
				type="button"
				className="lb-daily-lib__dashed"
				onClick={() => {
					const id = newId('i')
					updateSetup((s) => ({ ...s, iconTasks: [...s.iconTasks, { id, name: 'New task', icon: '' }] }))
					onOpen({ kind: 'icon', id, fresh: true })
				}}
			>
				<Plus size={15} aria-hidden="true" /> Add icon task
			</button>
		</>
	)
}

/* ------------------------------------------------------------------------------------- level 2 */

function updateTemplate(id: string, change: Partial<BlockTemplate>): void {
	updateSetup((s) => ({ ...s, templates: s.templates.map((t) => (t.id === id ? { ...t, ...change } : t)) }))
}

export function Sec({ title, count, children }: { title: string; count?: ReactNode; children: ReactNode }) {
	return (
		<section className="lb-daily-lib__sec" aria-label={title}>
			<h4 className="lb-daily-lib__seclabel">
				{title}
				{count !== undefined && <span className="lb-daily-lib__count">{count}</span>}
			</h4>
			{children}
		</section>
	)
}

/**
 * The block as it prints: ink on paper, one column wide. A block in the Inspector passes its own icon
 * grid, rows and columns as the page lays them out, and whether its heading shows.
 */
export function PrintPreview({
	setup,
	name,
	contents,
	grid = {},
	heading = true,
}: {
	setup: DailySetup
	name: string
	contents: BlockContents
	grid?: { rows?: number; cols?: number }
	heading?: boolean
}) {
	const tasks = contents.iconTaskIds.flatMap((id) => setup.iconTasks.find((t) => t.id === id) ?? [])
	const cols = previewColumns(tasks.length, grid)
	return (
		<div className="lb-daily-lib__print" aria-label="Print preview">
			{heading && <span className="lb-daily-lib__ptitle">{name.trim() || 'Untitled template'}</span>}
			{tasks.length > 0 && (
				<span className="lb-daily-lib__ptiles" style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
					{tasks.map((t) => (
						<span key={t.id} className="lb-daily-lib__ptile">
							<span className="lb-daily-lib__pico">{t.icon ? <CatalogueIcon name={t.icon} size={20} strokeWidth={1.6} /> : t.name.slice(0, 1).toUpperCase()}</span>
							<span className="lb-daily-lib__plab">{t.name}</span>
						</span>
					))}
				</span>
			)}
			{contents.items.length > 0 && (
				<span className="lb-daily-lib__pchecks">
					{contents.items.map((item) => (
						<span key={item.id} className="lb-daily-lib__pcheck">
							<span className="lb-daily-lib__pbox" />
							<span>{item.text}</span>
						</span>
					))}
				</span>
			)}
			{!tasks.length && !contents.items.length && <span className="lb-daily-lib__pempty">Nothing to print yet</span>}
		</div>
	)
}

/** A delete that asks first, set apart at the end of an editor. */
function DangerZone({ idle, question, consequence, confirmLabel, onDelete }: { idle: string; question: string; consequence: string; confirmLabel: string; onDelete: () => void }) {
	const [confirming, setConfirming] = useState(false)
	return (
		<section className="lb-daily-lib__danger" aria-label="Delete">
			{confirming ? (
				<>
					<h4 className="lb-daily-lib__seclabel">{question}</h4>
					<p className="lb-daily-lib__hint">{consequence}</p>
					<div className="lb-daily-lib__dangeractions">
						<button type="button" className="lb-daily-lib__ghost" onClick={() => setConfirming(false)}>
							Cancel
						</button>
						<button type="button" className="lb-daily-lib__delete" onClick={onDelete}>
							{confirmLabel}
						</button>
					</div>
				</>
			) : (
				<>
					<h4 className="lb-daily-lib__seclabel">Danger zone</h4>
					<div className="lb-daily-lib__dangerrow">
						<p className="lb-daily-lib__hint">{idle}</p>
						<button type="button" className="lb-daily-lib__deleteghost" onClick={() => setConfirming(true)}>
							<Trash2 size={14} aria-hidden="true" /> Delete
						</button>
					</div>
				</>
			)}
		</section>
	)
}

/** A template, edited for every block that follows it. */
function TemplateEditor({ setup, widgets, id, onDeleted }: { setup: DailySetup; widgets: readonly Widget[]; id: string; onDeleted: () => void }) {
	const template = setup.templates.find((t) => t.id === id)
	if (!template) return null
	const badge = templateBadge(setup, widgets, template.id)
	const included = template.iconTaskIds.flatMap((x) => setup.iconTasks.find((t) => t.id === x) ?? [])
	const setIcons = (iconTaskIds: string[]) => updateTemplate(template.id, { iconTaskIds })
	const setItems = (items: BlockTemplate['items']) => updateTemplate(template.id, { items })
	return (
		<>
			<div className="lb-daily-lib__l2head">
				<label className="lb-daily-lib__eyebrow" htmlFor={`lb-daily-tpl-${template.id}`}>
					Block template
				</label>
				<input
					id={`lb-daily-tpl-${template.id}`}
					className="lb-daily-lib__title"
					value={template.name}
					autoComplete="off"
					spellCheck={false}
					onChange={(e) => updateTemplate(template.id, { name: e.target.value })}
				/>
				<div className="lb-daily-lib__headmeta">
					<BadgeTag badge={badge} />
					<p className="lb-daily-lib__hint">Edits change every block that follows it.</p>
				</div>
			</div>
			<Sec title="Print preview">
				<PrintPreview setup={setup} name={template.name} contents={template} />
				<p className="lb-daily-lib__hint">As it prints on the A5 page, one column wide.</p>
			</Sec>
			<Sec title="Icon tasks" count={`${included.length} of ${setup.iconTasks.length}`}>
				{setup.iconTasks.length ? (
					<>
						<p className="lb-daily-lib__hint">Switch tasks on to include them in this block.</p>
						<div className="lb-daily-lib__chips">
							{setup.iconTasks.map((t) => {
								const on = included.includes(t)
								return (
									<button key={t.id} type="button" className="lb-daily-lib__chip" aria-pressed={on} title={t.name} onClick={() => setIcons(toggleIconTask(setup, template.iconTaskIds, t.id))}>
										<TaskTile task={t} size="xs" />
										<span className="lb-daily-lib__chipname">{t.name || 'Untitled'}</span>
										{on && <Check className="lb-daily-lib__chipcheck" size={14} aria-hidden="true" />}
									</button>
								)
							})}
						</div>
					</>
				) : (
					<p className="lb-daily-lib__empty">No icon tasks yet. Make them in the Icon tasks section.</p>
				)}
				{included.length > 0 && (
					<>
						<span className="lb-daily-lib__sublabel">Print order</span>
						<ol className="lb-daily-lib__order">
							{included.map((t, i) => (
								<li key={t.id} className="lb-daily-lib__orow">
									<span className="lb-daily-lib__num">{i + 1}</span>
									<TaskTile task={t} size="xs" />
									<span className="lb-daily-lib__oname">{t.name}</span>
									<Arrows
										name={t.name}
										i={i}
										n={included.length}
										onMove={(to) =>
											setIcons(
												move(
													included.map((x) => x.id),
													i,
													to
												)
											)
										}
									/>
								</li>
							))}
						</ol>
					</>
				)}
			</Sec>
			<Sec title="Checklist items" count={template.items.length}>
				<ChecklistEditor
					idBase={`lb-daily-new-${template.id}`}
					items={template.items}
					onChange={setItems}
					empty="No checklist items. Add one to print a short checklist under the tiles."
				/>
			</Sec>
			<DangerZone
				idle="Remove this template from the library."
				question={`Delete ${template.name || 'this template'}?`}
				consequence="The blocks made from it keep their tasks."
				confirmLabel="Delete template"
				onDelete={() => {
					updateSetup((s) => withoutTemplate(s, template.id))
					onDeleted()
				}}
			/>
		</>
	)
}

/**
 * Lines to edit, reorder and take out, with a field under them to add one: a checklist in the Library's
 * template editor and in the Inspector, and the Inspector's other lists of words.
 */
export function ChecklistEditor({
	idBase,
	items,
	onChange,
	empty,
	label = 'Checklist item',
	newLabel = 'New item',
	placeholder = 'e.g. Lay out clothes',
	box = true,
}: {
	idBase: string
	items: readonly TaskText[]
	onChange: (items: TaskText[]) => void
	empty: string
	/** What one line is, for a screen reader: "Checklist item 2". */
	label?: string
	newLabel?: string
	placeholder?: string
	/** The box a checklist line is ticked in; a list of words has none. */
	box?: boolean
}) {
	const [draft, setDraft] = useState('')
	const add = () => {
		const text = draft.trim()
		if (!text) return
		onChange([...items, { id: newId('x'), text }])
		setDraft('')
	}
	return (
		<>
			{items.length ? (
				<ul className="lb-daily-lib__checks">
					{items.map((item, i) => (
						<li key={item.id} className="lb-daily-lib__crow">
							{box && <span className="lb-daily-lib__box" />}
							<input
								className="lb-daily-lib__cinput"
								value={item.text}
								aria-label={`${label} ${i + 1}`}
								autoComplete="off"
								onChange={(e) => onChange(items.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)))}
							/>
							<Arrows name={item.text || 'it'} i={i} n={items.length} onMove={(to) => onChange(move(items, i, to))} />
							<button type="button" className="lb-daily-lib__ibtn" aria-label={`Remove ${item.text || 'the item'}`} onClick={() => onChange(items.filter((x) => x.id !== item.id))}>
								<X size={14} aria-hidden="true" />
							</button>
						</li>
					))}
				</ul>
			) : (
				<p className="lb-daily-lib__empty">{empty}</p>
			)}
			<label className="lb-daily-lib__sublabel" htmlFor={idBase}>
				{newLabel}
			</label>
			<div className="lb-daily-lib__addrow">
				<input
					id={idBase}
					className="lb-daily-lib__field"
					placeholder={placeholder}
					autoComplete="off"
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault()
							add()
						}
					}}
				/>
				<button type="button" className="lb-daily-lib__ghost" disabled={!draft.trim()} onClick={add}>
					<Plus size={14} aria-hidden="true" /> Add
				</button>
			</div>
		</>
	)
}

export function Arrows({ name, i, n, onMove }: { name: string; i: number; n: number; onMove: (to: number) => void }) {
	return (
		<>
			<button type="button" className="lb-daily-lib__ibtn" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => onMove(i - 1)}>
				<ArrowUp size={14} aria-hidden="true" />
			</button>
			<button type="button" className="lb-daily-lib__ibtn" aria-label={`Move ${name} down`} disabled={i === n - 1} onClick={() => onMove(i + 1)}>
				<ArrowDown size={14} aria-hidden="true" />
			</button>
		</>
	)
}

/** An icon task: its name, its icon, and where it is used. */
function IconTaskEditor({ setup, id, onDeleted, onOpenTemplate }: { setup: DailySetup; id: string; onDeleted: () => void; onOpenTemplate: (id: string) => void }) {
	const task = setup.iconTasks.find((t) => t.id === id)
	if (!task) return null
	const update = (change: Partial<IconTask>) => updateSetup((s) => ({ ...s, iconTasks: s.iconTasks.map((t) => (t.id === id ? { ...t, ...change } : t)) }))
	const uses = templatesWith(setup, id)
	return (
		<>
			<div className="lb-daily-lib__hero">
				<TaskTile task={task} size="xl" />
				<div className="lb-daily-lib__herotext">
					<label className="lb-daily-lib__eyebrow" htmlFor={`lb-daily-task-${id}`}>
						Icon task
					</label>
					<input id={`lb-daily-task-${id}`} className="lb-daily-lib__title" value={task.name} autoComplete="off" spellCheck={false} onChange={(e) => update({ name: e.target.value })} />
				</div>
			</div>
			<Sec title="Icon">
				<InlineIconPicker value={task.icon} onPick={(name) => update({ icon: name ?? '' })} />
				<p className="lb-daily-lib__hint">The tile prints in black line on every block that uses it. With no icon it shows the name’s first letter.</p>
			</Sec>
			<Sec title="Used in" count={uses.length}>
				{uses.length ? (
					<ul className="lb-daily-lib__uses">
						{uses.map((t) => (
							<li key={t.id}>
								<button type="button" className="lb-daily-lib__use" onClick={() => onOpenTemplate(t.id)}>
									<span className="lb-daily-lib__tname">{t.name || 'Untitled'}</span>
									<ChevronRight className="lb-daily-lib__chev" size={16} aria-hidden="true" />
								</button>
							</li>
						))}
					</ul>
				) : (
					<p className="lb-daily-lib__empty">Not in any template yet. Open a template and switch this task on under Icon tasks.</p>
				)}
			</Sec>
			<DangerZone
				idle="Removes it from every block."
				question={`Delete ${task.name || 'this task'}?`}
				consequence={uses.length ? `It is taken out of every template that uses it: ${uses.map((t) => t.name || 'Untitled').join(', ')}.` : 'It isn’t in any template yet.'}
				confirmLabel="Delete icon task"
				onDelete={() => {
					updateSetup((s) => ({
						...s,
						iconTasks: s.iconTasks.filter((t) => t.id !== id),
						templates: s.templates.map((t) => ({ ...t, iconTaskIds: t.iconTaskIds.filter((x) => x !== id) })),
					}))
					onDeleted()
				}}
			/>
		</>
	)
}
