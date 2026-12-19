import { usePhone, type BoardSummary } from '@lifeboard/node-kit'
import { RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Inspector } from './Inspector'
import { Library, type DragPayload } from './Library'
import { WIDGET_SIZE, firstGap, fits, newId, pageAt, placeAt, type DailySetup, type Grid, type SheetKind, type Widget, type WidgetConfig, type WidgetType } from './model'
import type { SheetPageProps } from './SheetPage'

/** Whether the last page was left with its layout being edited. Pages open to be used until then. */
const EDITING_KEY = 'lifeboard:journal:editing'

function readEditing(): boolean {
	try {
		return localStorage.getItem(EDITING_KEY) === 'true'
	} catch {
		return false
	}
}

/** What a new widget starts with. */
function startConfig(type: WidgetType, templateId: string | undefined, setup: DailySetup): WidgetConfig {
	if (type === 'physical') return { metricIds: setup.metrics.slice(0, 1).map((m) => m.id), fasting: true, food: true }
	if (templateId) return { templateId }
	// A new icon-task block starts empty, with tasks of its own to fill in the Inspector.
	if (type === 'block') return { contents: { iconTaskIds: [], items: [] } }
	if (type === 'reflection' || type === 'monthReflection') return { prompts: [{ id: newId('q'), text: 'Went well' }] }
	return {}
}

/** Adding, moving and changing a sheet's widgets, and what of it is selected. The day, the reviews and quests share it. */
export function useLayoutEditor({ setup, widgets, setWidgets, grid, page, onPage }: {
	setup: DailySetup
	widgets: readonly Widget[]
	setWidgets: (next: Widget[]) => void
	grid: Grid
	/** The page in view, which a new widget goes on if it can, and how to show another. */
	page: number
	onPage: (page: number) => void
}) {
	const phone = usePhone()
	const [editing, setEditingState] = useState(readEditing)
	const [selected, setSelected] = useState<string | null>(null)
	/**
	 * Which of the Library and the Inspector is shown where there is room for one only (a tablet, a
	 * narrow window, a phone), and on a phone whether its sheet is up over the page.
	 */
	const [panel, setPanel] = useState<'library' | 'inspector'>('library')
	const [sheet, setSheet] = useState(false)
	/** Why the last thing asked of the layout couldn't be done, for a few seconds. */
	const [notice, setNotice] = useState('')
	useEffect(() => {
		if (!notice) return
		const timer = setTimeout(() => setNotice(''), 4000)
		return () => clearTimeout(timer)
	}, [notice])

	/** Selecting a widget brings up the Inspector, where it is changed, and the page it is on. */
	const show = (widget: Widget) => {
		setSelected(widget.id)
		setPanel('inspector')
		if (phone) setSheet(true)
		const at = pageAt(widget)
		if (phone ? at !== page : Math.floor(at / 2) !== Math.floor(page / 2)) onPage(at)
	}
	const select = (id: string | null) => {
		const widget = widgets.find((w) => w.id === id)
		if (widget) show(widget)
		else setSelected(null)
	}

	const setEditing = (next: boolean) => {
		setEditingState(next)
		if (!next) {
			setSelected(null)
			setSheet(false)
			setNotice('')
		}
		try {
			localStorage.setItem(EDITING_KEY, String(next))
		} catch {
			// The choice is a convenience; without storage it lasts the session.
		}
	}

	/** Puts a new widget on the page: true once it is there, false when there was no room for it. */
	const add = (payload: DragPayload & { kind: 'new' }, cell?: { col: number; row: number }): boolean => {
		const size = WIDGET_SIZE[payload.type]
		const gap = cell ?? firstGap(widgets, size, grid, page) ?? firstGap(widgets, { w: size.w, h: 1 }, grid, page) ?? firstGap(widgets, { w: 1, h: 1 }, grid, page)
		const place = gap && placeAt(widgets, gap, size, grid)
		if (!place) {
			setNotice(cell ? 'That cell is taken: drop it on a free one.' : 'No room left on these pages: remove or shrink a widget first.')
			return false
		}
		const { type, templateId } = payload
		const widget: Widget = { id: newId('wd'), type, ...place, ...(type === 'block' && !templateId ? { title: 'NEW BLOCK' } : {}), config: startConfig(type, templateId, setup) }
		setWidgets([...widgets, widget])
		show(widget)
		return true
	}
	const move = (id: string, cell: { col: number; row: number }) => {
		const widget = widgets.find((w) => w.id === id)
		if (!widget) return
		const place = placeAt(widgets, cell, widget, grid, id)
		if (place) setWidgets(widgets.map((w) => (w.id === id ? { ...w, ...place } : w)))
		else setNotice('It doesn’t fit there: move or shrink what is in the way first.')
	}
	/** One cell over, the same size: from the Inspector's arrows. Over the fold it goes to the page beside it. */
	const nudge = (id: string, cell: { col: number; row: number }) => {
		const widget = widgets.find((w) => w.id === id)
		if (!widget) return
		const right = cell.col > widget.col
		const col = fits([], { ...widget, ...cell }, grid) || cell.col === widget.col ? cell.col : right ? widget.col + widget.w : widget.col - widget.w
		const next = { ...widget, row: cell.row, col }
		if (fits(widgets, next, grid, id)) {
			setWidgets(widgets.map((w) => (w.id === id ? next : w)))
			show(next)
		} else setNotice('Something is in the way: move it or shrink this one first.')
	}
	const change = (next: Widget) => {
		if (fits(widgets, next, grid, next.id)) setWidgets(widgets.map((w) => (w.id === next.id ? next : w)))
		else setNotice('No free row below: move or shrink the block underneath first.')
	}
	const remove = (id: string) => {
		setWidgets(widgets.filter((w) => w.id !== id))
		setSelected(null)
	}
	const resize = (id: string, h: number) => {
		const widget = widgets.find((w) => w.id === id)
		if (widget && widget.h !== h) change({ ...widget, h })
	}
	const showPanel = (which: 'library' | 'inspector') => {
		if (phone && sheet && panel === which) return setSheet(false)
		setPanel(which)
		setSheet(true)
	}

	return {
		phone, editing, setEditing, selected, select, clear: useCallback(() => setSelected(null), []), panel, sheet, showPanel, notice, add, move, nudge, change, remove, resize, setWidgets, widgets, grid,
		/** What a page of widgets takes (`SheetPage`). */
		pageProps: { grid, widgets, editing, selected, onSelect: select, onDropNew: add, onMove: move, onResize: resize } satisfies Omit<SheetPageProps, 'page' | 'render'>,
	}
}

export type LayoutEditor = ReturnType<typeof useLayoutEditor>

/** Keeps the widget being changed in sight on a phone, where the Inspector comes up over the page's lower half. */
export function useSelectedInView({ phone, sheet, selected }: LayoutEditor): RefObject<HTMLDivElement | null> {
	const root = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!phone || !sheet || !selected) return
		const frame = requestAnimationFrame(() => root.current?.querySelector('.lb-daily-slot[data-selected]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
		return () => cancelAnimationFrame(frame)
	}, [phone, sheet, selected])
	return root
}

/** The notebook between the Library and the Inspector while its layout is edited, and alone otherwise. */
export function EditorBody({ editor, mode, setup, focus, boards, changed, onDone, onDiscard, children }: {
	editor: LayoutEditor
	mode: SheetKind
	setup: DailySetup
	focus: string
	boards: readonly BoardSummary[]
	/** Whether there are changes still to be saved. */
	changed: boolean
	onDone: () => void
	onDiscard: () => void
	children: ReactNode
}) {
	const { editing, phone, panel, sheet, selected, widgets } = editor
	const [reveal, setReveal] = useState<{ id: string; n: number } | null>(null)
	const widget = widgets.find((w) => w.id === selected) ?? null
	if (!editing) return <div className="lb-daily__body">{children}</div>
	return (
		<div className="lb-daily__body">
			{/* The switch between the two panels where only one fits, and on a phone the edit bar along the
			    bottom, with Save… in reach of a thumb. */}
			<nav className="lb-daily-dock" aria-label="Layout editing">
				<div className="lb-daily-switch" role="tablist" aria-label="Panel">
					{(
						[
							['library', 'Library'],
							['inspector', widget || mode === 'quest' ? 'Inspector' : 'Page settings'],
						] as const
					).map(([id, label]) => (
						<button key={id} type="button" role="tab" aria-selected={panel === id && (!phone || sheet)} onClick={() => editor.showPanel(id)}>
							{label}
						</button>
					))}
				</div>
				{changed && (
					<button type="button" className="lb-daily-btn lb-daily-dock__discard" aria-label="Discard changes" title="Discard changes" onClick={onDiscard}>
						<RotateCcw size={15} aria-hidden="true" />
					</button>
				)}
				<button type="button" className="lb-daily-btn lb-daily-btn--primary lb-daily-dock__save" onClick={onDone}>
					{changed ? 'Save…' : 'Done'}
				</button>
			</nav>
			<Library mode={mode} setup={setup} widgets={widgets} onAdd={(p) => editor.add(p)} onSelect={editor.select} reveal={reveal} />
			{children}
			<Inspector
				mode={mode}
				setup={setup}
				widget={widget}
				widgets={widgets}
				focus={focus}
				boards={boards}
				grid={editor.grid}
				onChange={editor.change}
				onMove={editor.nudge}
				onRemove={editor.remove}
				onClose={editor.clear}
				onEditTemplate={(id) => {
					editor.showPanel('library')
					setReveal((r) => ({ id, n: (r?.n ?? 0) + 1 }))
				}}
			/>
		</div>
	)
}
