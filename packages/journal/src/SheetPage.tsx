import { GripVertical, Plus } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { PAGE_COLS, freeCells, pageAt, type Grid, type Widget } from './model'
import { DRAG_TYPE, type DragPayload } from './Library'

export interface SheetPageProps {
	/** Which of the sheet's pages this is, from 0. */
	page: number
	/** The whole sheet's grid, which its widgets are placed on, and all of them. */
	grid: Grid
	widgets: readonly Widget[]
	editing: boolean
	selected: string | null
	onSelect: (id: string | null) => void
	onDropNew: (payload: DragPayload & { kind: 'new' }, cell: { col: number; row: number }) => void
	onMove: (id: string, cell: { col: number; row: number }) => void
	onResize: (id: string, h: number) => void
	render: (widget: Widget) => ReactNode
}

/** One page of widgets: its part of the sheet's grid, and while the layout is edited its free cells and grips. */
export function SheetPage({ page, grid, widgets, editing, selected, onSelect, onDropNew, onMove, onResize, render }: SheetPageProps) {
	const gridRef = useRef<HTMLDivElement>(null)
	const [hover, setHover] = useState<{ col: number; row: number } | null>(null)
	const [resizing, setResizing] = useState<{ id: string; h: number } | null>(null)
	const first = page * PAGE_COLS

	const cellAt = (x: number, y: number) => {
		const rect = gridRef.current?.getBoundingClientRect()
		if (!rect) return null
		const col = Math.floor(((x - rect.left) / rect.width) * PAGE_COLS)
		const row = Math.floor(((y - rect.top) / rect.height) * grid.rows)
		if (col < 0 || row < 0 || col >= PAGE_COLS || row >= grid.rows) return null
		return { col: first + col, row }
	}
	const rowHeight = () => (gridRef.current?.getBoundingClientRect().height ?? grid.rows) / grid.rows

	const shown = widgets.filter((w) => pageAt(w) === page).map((w) => (w.id === resizing?.id ? { ...w, h: resizing.h } : w))
	const free = editing ? freeCells(widgets, grid).filter((c) => pageAt(c) === page) : []

	return (
		<div
			className="lb-daily-grid"
			ref={gridRef}
			style={{ gridTemplateColumns: `repeat(${PAGE_COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }}
			onClick={(e) => editing && e.target === e.currentTarget && onSelect(null)}
			onDragOver={(e) => {
				if (!editing || !e.dataTransfer.types.includes(DRAG_TYPE)) return
				e.preventDefault()
				setHover(cellAt(e.clientX, e.clientY))
			}}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHover(null)
			}}
			onDrop={(e) => {
				setHover(null)
				const raw = e.dataTransfer.getData(DRAG_TYPE)
				const cell = cellAt(e.clientX, e.clientY)
				if (!raw || !cell) return
				e.preventDefault()
				const payload = JSON.parse(raw) as DragPayload
				if (payload.kind === 'new') onDropNew(payload, cell)
				else onMove(payload.id, cell)
			}}
		>
			{free.map(({ col, row }) => (
				<div key={`${col},${row}`} className="lb-daily-cell" style={{ gridColumn: col - first + 1, gridRow: row + 1 }} data-hover={hover?.col === col && hover?.row === row ? '' : undefined}>
					<Plus size={14} aria-hidden="true" />
				</div>
			))}
			{shown.map((w) => (
				<div
					key={w.id}
					className="lb-daily-slot"
					data-type={w.type}
					data-wide={w.w === PAGE_COLS ? '' : undefined}
					data-selected={editing && selected === w.id ? '' : undefined}
					style={{ gridColumn: `${w.col - first + 1} / span ${w.w}`, gridRow: `${w.row + 1} / span ${w.h}` }}
					// On a tap, not a touch: a finger put down to scroll the page doesn't select what is under it.
					onClickCapture={() => editing && onSelect(w.id)}
				>
					{editing && (
						<span
							className="lb-daily-slot__grip"
							draggable
							title="Drag to move"
							aria-label="Drag to move"
							onDragStart={(e) => {
								e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: 'move', id: w.id } satisfies DragPayload))
								e.dataTransfer.effectAllowed = 'move'
							}}
						>
							<GripVertical size={12} aria-hidden="true" />
						</span>
					)}
					{render(w)}
					{editing && selected === w.id && (
						<span
							className="lb-daily-slot__resize"
							role="separator"
							aria-label="Drag to change the height"
							onPointerDown={(e) => {
								e.preventDefault()
								e.stopPropagation()
								const startY = e.clientY
								const start = w.h
								const unit = rowHeight()
								const target = e.currentTarget
								target.setPointerCapture(e.pointerId)
								let h = start
								const move = (ev: PointerEvent) => {
									h = Math.max(1, Math.min(grid.rows - w.row, start + Math.round((ev.clientY - startY) / unit)))
									setResizing({ id: w.id, h })
								}
								const up = () => {
									target.removeEventListener('pointermove', move)
									target.removeEventListener('pointerup', up)
									target.removeEventListener('pointercancel', up)
									setResizing(null)
									onResize(w.id, h)
								}
								target.addEventListener('pointermove', move)
								target.addEventListener('pointerup', up)
								target.addEventListener('pointercancel', up)
							}}
						/>
					)}
				</div>
			))}
		</div>
	)
}
