import { useValue } from '@lifeboard/canvas'
import { ImageLightbox, useAsset, usePhone } from '@lifeboard/node-kit'
import { Check, Eraser, GripVertical, ImagePlus, Maximize2, PenLine, Undo2, X } from 'lucide-react'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { PAGE, pagesInView, typing } from './Book'
import { INKS, NIBS, isInkLoading, loadInk, saveInk, setStrokes, strokePaths, strokesOf, touches, type Ink, type Stroke } from './ink'
import { newId, seeded } from './model'
import { PHOTO_ACCEPT, isPhotoType, storePhoto } from './photos'
import { PITCH, clampTo, journalSheets, putItem, removeItem, snap, type PhotoItem, type SheetItem, type TextItem } from './sheets'

/**
 * The paper round and between a page's widgets: click it to write, drop or paste a picture on it, or draw
 * over all of it. What is put there belongs to that page alone, whatever its layout does.
 */

interface Pen {
	ink: Ink
	nib: number
	eraser: boolean
}

interface PaperValue {
	sheet: string
	/** The layout is being edited: the paper is only shown. */
	locked: boolean
	drawing: boolean
	setDrawing: (on: boolean) => void
	pen: Pen
	setPen: (pen: Pen) => void
	/** Changes a page's strokes, and can be taken back with Undo. */
	draw: (page: number, next: readonly Stroke[]) => void
	undo: () => void
	canUndo: boolean
	/** The picture with its handles out. */
	selected: string | null
	select: (id: string | null) => void
	addPhotos: (files: Iterable<File>, at?: { page: number; x: number; y: number }) => void
	notice: string
}

const PaperContext = createContext<PaperValue | null>(null)
const usePaper = () => {
	const value = useContext(PaperContext)
	if (!value) throw new Error('The paper is used outside its PaperProvider')
	return value
}

const PHOTO_W = 11 * PITCH
/** A picture's white frame is on the page too. */
const EDGE = PITCH / 2

async function ratioOf(file: Blob): Promise<number> {
	try {
		const { width, height } = await createImageBitmap(file)
		return height / width
	} catch {
		// Not readable here (a HEIC outside Safari): as a phone's camera takes them.
		return 3 / 4
	}
}

/** One sheet's paper: round everything that shows it or has a button for it. */
export function PaperProvider({ sheet, page, pages, locked, children }: { sheet: string; page: number; pages: number; locked: boolean; children: ReactNode }) {
	const phone = usePhone()
	const [drawing, setDrawing] = useState(false)
	const [pen, setPen] = useState<Pen>({ ink: 'black', nib: NIBS[0], eraser: false })
	const [past, setPast] = useState<{ sheet: string; page: number; strokes: readonly Stroke[] }[]>([])
	const [selected, select] = useState<string | null>(null)
	const [notice, setNotice] = useState('')
	useEffect(() => {
		if (!notice) return
		const timer = setTimeout(() => setNotice(''), 5000)
		return () => clearTimeout(timer)
	}, [notice])

	const ink = useValue('lifeboard:journal-sheet-ink', () => journalSheets.one(sheet)?.ink, [sheet])
	useEffect(() => loadInk(sheet), [sheet, ink])
	useEffect(() => {
		setPast([])
		select(null)
	}, [sheet])
	useEffect(() => {
		if (locked) setDrawing(false)
	}, [locked])
	// Put down, the pen's drawing is saved; so it is when the tab is hidden, the last moment there may be.
	useEffect(() => {
		if (!drawing) return
		const onHide = () => document.hidden && saveInk()
		document.addEventListener('visibilitychange', onHide)
		return () => {
			document.removeEventListener('visibilitychange', onHide)
			saveInk()
		}
	}, [drawing])

	const undo = () => {
		const last = past.at(-1)
		if (!last) return
		setPast(past.slice(0, -1))
		setStrokes(last.sheet, last.page, last.strokes)
	}
	const draw = (on: number, next: readonly Stroke[]) => {
		setPast((was) => [...was.slice(-99), { sheet, page: on, strokes: strokesOf(sheet, on) }])
		setStrokes(sheet, on, next)
	}
	const addPhotos = (files: Iterable<File>, at?: { page: number; x: number; y: number }) => {
		void (async () => {
			let n = 0
			for (const file of files) {
				const [hash, ratio] = await Promise.all([storePhoto(file, 1600).catch(() => null), ratioOf(file)])
				if (!hash) {
					setNotice(isPhotoType(file.type) ? `${file.name || 'The picture'} could not be saved.` : `${file.name || 'That file'} isn’t a picture.`)
					continue
				}
				const h = Math.round(PHOTO_W * ratio)
				// Where it was dropped, or on the last page in view; several fan out.
				const centre = at ?? { page: pagesInView(page, pages, phone).at(-1)!, x: PAGE.w / 2, y: PAGE.h / 3 }
				const place = clampTo(PAGE, { x: snap(centre.x - PHOTO_W / 2 + n * 24, PITCH / 2), y: snap(centre.y - h / 2 + n * 24, PITCH / 2), w: PHOTO_W, h }, EDGE)
				const item: PhotoItem = { id: newId('p'), kind: 'photo', page: centre.page, ...place, w: PHOTO_W, h, hash, caption: '' }
				putItem(sheet, item)
				select(item.id)
				n++
			}
		})()
	}

	const value: PaperValue = { sheet, locked, drawing, setDrawing, pen, setPen, draw, undo, canUndo: past.length > 0, selected, select, addPhotos, notice }

	// Pasted anywhere but into a field, a picture goes on the page in view.
	const keys = useRef({ locked, addPhotos, drawing, undo })
	keys.current = { locked, addPhotos, drawing, undo }
	useEffect(() => {
		const onPaste = (e: ClipboardEvent) => {
			if (keys.current.locked || e.defaultPrevented) return
			const files = [...(e.clipboardData?.files ?? [])].filter((f) => isPhotoType(f.type))
			if (!files.length) return
			e.preventDefault()
			keys.current.addPhotos(files)
		}
		const onKey = (e: KeyboardEvent) => {
			if (!keys.current.drawing || typing(e.target)) return
			if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
				e.preventDefault()
				keys.current.undo()
			} else if (e.key === 'Escape') setDrawing(false)
		}
		window.addEventListener('paste', onPaste)
		window.addEventListener('keydown', onKey)
		return () => {
			window.removeEventListener('paste', onPaste)
			window.removeEventListener('keydown', onKey)
		}
	}, [])

	return (
		<PaperContext.Provider value={value}>
			{children}
			{drawing && <PenCase />}
		</PaperContext.Provider>
	)
}

/** The top bar's buttons for the paper: drawing on it, and putting a picture on it. */
export function PaperButtons() {
	const { locked, drawing, setDrawing, addPhotos, notice } = usePaper()
	const input = useRef<HTMLInputElement>(null)
	if (locked) return null
	return (
		<>
			{notice && (
				<span className="lb-daily-notice" role="status">
					{notice}
				</span>
			)}
			<button type="button" className="lb-daily-btn lb-nb__tool" aria-label="Draw" aria-pressed={drawing} title="Draw on the page with a pen, a finger or the mouse" onClick={() => setDrawing(!drawing)}>
				<PenLine size={14} aria-hidden="true" /> <span>Draw</span>
			</button>
			<button type="button" className="lb-daily-btn lb-nb__tool" aria-label="Picture" title="Put a picture on the page. You can drop or paste one too" onClick={() => input.current?.click()}>
				<ImagePlus size={14} aria-hidden="true" /> <span>Picture</span>
			</button>
			<input
				ref={input}
				type="file"
				accept={PHOTO_ACCEPT}
				multiple
				hidden
				aria-label="Pictures for the page"
				onChange={(e) => {
					addPhotos([...(e.target.files ?? [])])
					e.target.value = ''
				}}
			/>
		</>
	)
}

const INK_NAMES: Record<Ink, string> = { black: 'Black', rust: 'Rust', blue: 'Blue', green: 'Green', yellow: 'Yellow', red: 'Red' }
const NIB_NAMES = ['Fine', 'Medium', 'Broad']

/** The inks, the nibs and the eraser, while drawing. */
function PenCase() {
	const { pen, setPen, undo, canUndo, setDrawing } = usePaper()
	return (
		<div className="lb-nb__pens" role="toolbar" aria-label="Pens">
			<div role="group" aria-label="Ink">
				{(Object.keys(INKS) as Ink[]).map((ink) => (
					<button key={ink} type="button" className="lb-nb__pen" aria-pressed={!pen.eraser && pen.ink === ink} aria-label={`${INK_NAMES[ink]} ink`} title={INK_NAMES[ink]} onClick={() => setPen({ ...pen, ink, eraser: false })}>
						<span style={{ background: INKS[ink] }} />
					</button>
				))}
			</div>
			<div role="group" aria-label="Nib">
				{NIBS.map((nib, i) => (
					<button key={nib} type="button" className="lb-nb__pen" aria-pressed={!pen.eraser && pen.nib === nib} aria-label={`${NIB_NAMES[i]} nib`} title={NIB_NAMES[i]} onClick={() => setPen({ ...pen, nib, eraser: false })}>
						<span className="lb-nb__nib" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
					</button>
				))}
			</div>
			<button type="button" className="lb-nb__pen" aria-pressed={pen.eraser} aria-label="Eraser" title="Eraser: takes out whole strokes" onClick={() => setPen({ ...pen, eraser: !pen.eraser })}>
				<Eraser size={17} aria-hidden="true" />
			</button>
			<button type="button" className="lb-nb__pen" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={undo}>
				<Undo2 size={17} aria-hidden="true" />
			</button>
			<button type="button" className="lb-daily-btn lb-daily-btn--primary" onClick={() => setDrawing(false)}>
				<Check size={14} aria-hidden="true" /> Done
			</button>
		</div>
	)
}

/* ------------------------------------------------------------------------------------- one page */

/** A point of the screen on a page, in the page's own pixels. */
function pointOn(el: Element, x: number, y: number) {
	const rect = el.getBoundingClientRect()
	return { x: ((x - rect.left) / rect.width) * PAGE.w, y: ((y - rect.top) / rect.height) * PAGE.h }
}

/** How wide writing started here can be before it runs under a widget or off the page. */
function roomAt(paper: HTMLElement, x: number, y: number): number {
	let right = PAGE.w - PITCH
	for (const slot of paper.querySelectorAll('.lb-daily-slot')) {
		const rect = slot.getBoundingClientRect()
		const from = pointOn(paper, rect.left, rect.top)
		const to = pointOn(paper, rect.right, rect.bottom)
		if (from.x >= x && from.y < y + PITCH && to.y > y) right = Math.min(right, from.x - PITCH / 2)
	}
	return right - x
}

/** A page's paper, over the widgets on it, which are its children. */
export function Paper({ page, children }: { page: number; children?: ReactNode }) {
	const { sheet, locked, drawing, selected, select, addPhotos } = usePaper()
	const phone = usePhone()
	const root = useRef<HTMLDivElement>(null)
	const stored = useValue('lifeboard:journal-sheet-items', () => journalSheets.one(sheet)?.items, [sheet])
	const strokes = useValue('lifeboard:journal-page-strokes', () => strokesOf(sheet, page), [sheet, page])
	/** Writing just begun, kept here until there is a word in it. */
	const [fresh, setFresh] = useState<TextItem | null>(null)
	useEffect(() => setFresh(null), [sheet])
	/** Whether something was being written or selected when the pointer went down: then a click only ends that. */
	const busy = useRef(false)

	const items = useMemo(() => {
		const here = (stored ?? []).filter((i) => i.page === page)
		return fresh && !here.some((i) => i.id === fresh.id) ? [...here, fresh] : here
	}, [stored, page, fresh])

	const isPaper = (target: EventTarget) => target === root.current || (target instanceof HTMLElement && target.matches('.lb-daily-grid, .lb-nb__hint, [data-paper]'))
	const write = (clientX: number, clientY: number) => {
		const paper = root.current!
		const point = pointOn(paper, clientX, clientY)
		// On the line that was clicked, and no further right than a few words need.
		const y = Math.min(PAGE.h - PITCH * 3, Math.max(PITCH, Math.floor(point.y / PITCH) * PITCH))
		let x = Math.max(PITCH, Math.floor(point.x / PITCH) * PITCH)
		let w = roomAt(paper, x, y)
		while (w < PITCH * 6 && x > PITCH && roomAt(paper, x - PITCH, y) > w) {
			x -= PITCH
			w = roomAt(paper, x, y)
		}
		setFresh({ id: newId('t'), kind: 'text', page, x, y, w: Math.max(w, PITCH * 4), text: '' })
	}

	const bare = !items.length && !strokes.length && !locked && !drawing
	return (
		<div
			ref={root}
			className="lb-nb__paper"
			data-locked={locked || undefined}
			onPointerDown={() => {
				const active = document.activeElement
				busy.current = !!selected || (active instanceof HTMLElement && !!active.closest('.lb-nb__text'))
			}}
			onClick={(e) => {
				if (locked || drawing || !isPaper(e.target)) return
				select(null)
				if (!busy.current) write(e.clientX, e.clientY)
			}}
			onDragOver={(e) => {
				if (!locked && e.dataTransfer.types.includes('Files')) e.preventDefault()
			}}
			onDrop={(e) => {
				if (locked || !e.dataTransfer.files.length) return
				e.preventDefault()
				e.stopPropagation()
				addPhotos([...e.dataTransfer.files], { page, ...pointOn(e.currentTarget, e.clientX, e.clientY) })
			}}
		>
			{children}
			{bare && <p className="lb-nb__hint">{phone ? 'Tap' : 'Click'} anywhere to write</p>}
			{items.map((item) => (item.kind === 'text' ? <Writing key={item.id} item={item} isNew={item === fresh} onLeave={() => setFresh((f) => (f?.id === item.id ? null : f))} /> : <Photo key={item.id} item={item} />))}
			<Drawing page={page} strokes={strokes} />
		</div>
	)
}

/** Follows a drag from a handle, and says how far it has gone in the page's own pixels, and then that it is over. */
function useDrag(onMove: (dx: number, dy: number) => void, onEnd: (dx: number, dy: number) => void) {
	return (e: ReactPointerEvent<HTMLElement>) => {
		if (e.button) return
		e.preventDefault()
		e.stopPropagation()
		const handle = e.currentTarget
		const paper = handle.closest('.lb-nb__paper')
		if (!paper) return
		const start = pointOn(paper, e.clientX, e.clientY)
		const by = (ev: PointerEvent) => {
			const now = pointOn(paper, ev.clientX, ev.clientY)
			return [now.x - start.x, now.y - start.y] as const
		}
		handle.setPointerCapture(e.pointerId)
		const move = (ev: PointerEvent) => onMove(...by(ev))
		const stop = (ev: PointerEvent) => {
			handle.removeEventListener('pointermove', move)
			handle.removeEventListener('pointerup', stop)
			handle.removeEventListener('pointercancel', stop)
			onEnd(...(ev.type === 'pointercancel' ? ([0, 0] as const) : by(ev)))
		}
		handle.addEventListener('pointermove', move)
		handle.addEventListener('pointerup', stop)
		handle.addEventListener('pointercancel', stop)
	}
}

/** An item's place while it is dragged, and where it is put when it is let go. */
function usePlace<T extends SheetItem>(item: T, step: number, edge: number, resize: (item: T, dx: number) => T) {
	const { sheet } = usePaper()
	const [moved, setMoved] = useState<T | null>(null)
	const moveBy = (dx: number, dy: number): T => ({ ...item, ...clampTo(PAGE, { ...item, x: snap(item.x + dx, step), y: snap(item.y + dy, step) }, edge) })
	const put = (next: T) => {
		setMoved(null)
		putItem(sheet, next)
	}
	return {
		at: moved ?? item,
		move: useDrag((dx, dy) => setMoved(moveBy(dx, dy)), (dx, dy) => put(moveBy(dx, dy))),
		resize: useDrag((dx) => setMoved(resize(item, dx)), (dx) => put(resize(item, dx))),
	}
}

/** How long after the last key what is written is saved, when nothing else has done it. */
const WRITE_MS = 500

/** Words on the paper, on its lines. Emptied, they are gone. */
function Writing({ item, isNew, onLeave }: { item: TextItem; isNew: boolean; onLeave: () => void }) {
	const { sheet, locked, drawing } = usePaper()
	const [draft, setDraft] = useState<string | null>(isNew ? '' : null)
	const field = useRef<HTMLTextAreaElement>(null)
	const { at, move, resize } = usePlace(item, PITCH, 0, (i, dx) => ({ ...i, w: Math.max(PITCH * 3, Math.min(PAGE.w - i.x, snap(i.w + dx))) }))
	const text = draft ?? item.text

	useLayoutEffect(() => {
		const el = field.current
		if (!el) return
		el.style.height = '0'
		el.style.height = `${el.scrollHeight}px`
	}, [text, at.w])
	useEffect(() => {
		if (isNew) field.current?.focus({ preventScroll: true })
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only as it is begun
	}, [])

	const save = (value: string) => {
		if (value.trim()) putItem(sheet, { ...item, text: value })
	}
	// What is typed is saved as it goes, and what is left of it when the page goes away.
	const pending = useRef<(() => void) | null>(null)
	useEffect(() => {
		if (draft === null || draft === item.text) return
		pending.current = () => save(draft)
		const timer = setTimeout(() => save(draft), WRITE_MS)
		return () => clearTimeout(timer)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `save` is this render's
	}, [draft])
	useEffect(() => () => pending.current?.(), [])

	const done = () => {
		pending.current = null
		if (text.trim()) save(text.replace(/\s+$/, ''))
		else removeItem(sheet, item.id)
		setDraft(null)
		onLeave()
	}
	return (
		<div className="lb-nb__item lb-nb__text" style={{ left: at.x, top: at.y, width: at.w }} data-writing={draft !== null || undefined}>
			<textarea
				ref={field}
				value={text}
				rows={1}
				readOnly={locked || drawing}
				tabIndex={locked ? -1 : 0}
				aria-label="Writing on the page"
				spellCheck={draft !== null}
				onFocus={() => !locked && setDraft((d) => d ?? item.text)}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={done}
				onKeyDown={(e) => {
					if (e.key !== 'Escape') return
					e.stopPropagation()
					e.currentTarget.blur()
				}}
			/>
			{!locked && !drawing && (
				<>
					<button type="button" className="lb-nb__grip" aria-label="Move the writing" title="Drag to move" onPointerDown={move}>
						<GripVertical size={12} aria-hidden="true" />
					</button>
					<span className="lb-nb__width" title="Drag to change the width" onPointerDown={resize} />
					<button type="button" className="lb-nb__remove" aria-label="Remove the writing" title="Remove" onPointerDown={(e) => e.preventDefault()} onClick={() => { pending.current = null; removeItem(sheet, item.id); onLeave() }}>
						<X size={11} aria-hidden="true" />
					</button>
				</>
			)}
		</div>
	)
}

/** A picture taped to the paper, a little crooked, with words under it if there are any. */
function Photo({ item }: { item: PhotoItem }) {
	const { sheet, locked, drawing, selected, select } = usePaper()
	const { url, pending } = useAsset(`asset:${item.hash}`)
	const [open, setOpen] = useState(false)
	const ratio = item.h / item.w
	const { at, move, resize } = usePlace(item, PITCH / 2, EDGE, (i, dx) => {
		const w = Math.max(PITCH * 4, Math.min(PAGE.w - i.x - EDGE, snap(i.w + dx, PITCH / 2)))
		return { ...i, w, h: Math.round(w * ratio) }
	})
	const tilt = seeded(item.id) * 5 - 2.5
	const chosen = selected === item.id && !locked && !drawing
	const alt = item.caption || 'Picture on the page'
	return (
		<figure
			className="lb-nb__item lb-nb__photo"
			data-selected={chosen || undefined}
			tabIndex={locked ? -1 : 0}
			aria-label={alt}
			style={{ left: at.x, top: at.y, width: at.w, '--tilt': `${chosen ? 0 : tilt.toFixed(1)}deg` } as CSSProperties}
			onKeyDown={(e) => {
				if (locked || typing(e.target)) return
				if (e.key === 'Delete' || e.key === 'Backspace') removeItem(sheet, item.id)
				else if (e.key === 'Enter') select(item.id)
				else if (e.key === 'Escape') select(null)
			}}
		>
			<div
				className="lb-nb__print"
				style={{ height: at.h }}
				onPointerDown={(e) => {
					if (locked || drawing) return
					// The first press selects it, and any drags it, but for a finger, which may be scrolling.
					if (chosen || e.pointerType !== 'touch') move(e)
				}}
				onClick={() => !locked && !drawing && select(item.id)}
				onDoubleClick={() => url && setOpen(true)}
			>
				{url && <img src={url} alt={alt} draggable={false} />}
				{!url && pending && <span className="lb-nb__waiting" />}
			</div>
			{(item.caption || chosen) && <input className="lb-nb__caption" value={item.caption} placeholder="Caption" aria-label="Caption" readOnly={!chosen} onChange={(e) => putItem(sheet, { ...item, caption: e.target.value })} />}
			{chosen && (
				<>
					<button type="button" className="lb-nb__open" aria-label="Show the picture full size" title="Full size" onClick={() => setOpen(true)}>
						<Maximize2 size={11} aria-hidden="true" />
					</button>
					<button type="button" className="lb-nb__remove" aria-label="Remove the picture" title="Remove" onClick={() => removeItem(sheet, item.id)}>
						<X size={11} aria-hidden="true" />
					</button>
					<span className="lb-nb__corner-grip" title="Drag to change the size" onPointerDown={resize} />
				</>
			)}
			{open && url && <ImageLightbox image={{ src: url, alt }} onClose={() => setOpen(false)} />}
		</figure>
	)
}

/** The eraser's reach, in the page's pixels. */
const ERASER = 7

const StrokePaths = ({ stroke }: { stroke: Stroke }) => strokePaths(stroke).map(({ d, width }, i) => <path key={i} d={d} stroke={INKS[stroke.ink]} strokeWidth={width} />)

/** The page's drawing, over all else on it. While drawing it takes the pen. */
function Drawing({ page, strokes }: { page: number; strokes: readonly Stroke[] }) {
	const { sheet, drawing, pen, draw } = usePaper()
	const loading = useValue('lifeboard:journal-ink-loading', () => isInkLoading(sheet, page), [sheet, page])
	const [live, setLive] = useState<Stroke | null>(null)
	/** What the eraser has left of the strokes, while it is down. */
	const [left, setLeft] = useState<readonly Stroke[] | null>(null)
	/** A pen has been used: fingers scroll the page from then on, and a resting hand draws nothing. */
	const [hasPen, setHasPen] = useState(false)
	const inked = useMemo(() => (left ?? strokes).map((s, i) => <StrokePaths key={i} stroke={s} />), [left, strokes])

	const down = (e: ReactPointerEvent<SVGSVGElement>) => {
		if (!drawing || e.button || loading) return
		if (e.pointerType === 'pen') setHasPen(true)
		else if (e.pointerType === 'touch' && hasPen) return
		e.preventDefault()
		const svg = e.currentTarget
		svg.setPointerCapture(e.pointerId)
		const { pointerId } = e
		const at = (ev: PointerEvent) => {
			const p = pointOn(svg, ev.clientX, ev.clientY)
			return [p.x, p.y, ev.pointerType === 'pen' ? ev.pressure : 0.5]
		}
		const points: number[] = at(e.nativeEvent)
		let kept = strokes
		const rub = (x: number, y: number) => {
			const next = kept.filter((s) => !touches(s, x, y, ERASER))
			if (next.length !== kept.length) setLeft((kept = next))
		}
		if (pen.eraser) rub(points[0]!, points[1]!)
		else setLive({ ink: pen.ink, nib: pen.nib, points: [...points] })
		const move = (ev: PointerEvent) => {
			if (ev.pointerId !== pointerId) return
			const between = ev.getCoalescedEvents?.() ?? []
			for (const one of between.length ? between : [ev]) {
				const [x, y, pressure] = at(one) as [number, number, number]
				if (pen.eraser) rub(x, y)
				else if (Math.hypot(x - points.at(-3)!, y - points.at(-2)!) >= 0.8) points.push(x, y, pressure)
			}
			if (!pen.eraser) setLive({ ink: pen.ink, nib: pen.nib, points: [...points] })
		}
		const up = (ev: PointerEvent) => {
			if (ev.pointerId !== pointerId) return
			svg.removeEventListener('pointermove', move)
			svg.removeEventListener('pointerup', up)
			svg.removeEventListener('pointercancel', up)
			if (pen.eraser) {
				if (kept !== strokes) draw(page, kept)
			} else draw(page, [...strokes, { ink: pen.ink, nib: pen.nib, points }])
			setLive(null)
			setLeft(null)
		}
		svg.addEventListener('pointermove', move)
		svg.addEventListener('pointerup', up)
		svg.addEventListener('pointercancel', up)
	}
	if (!drawing && !strokes.length) return null
	return (
		<svg className="lb-nb__ink" viewBox={`0 0 ${PAGE.w} ${PAGE.h}`} data-drawing={drawing || undefined} data-eraser={(drawing && pen.eraser) || undefined} data-pen={hasPen || undefined} aria-label={drawing ? 'Draw here' : 'Drawing'} role="img" onPointerDown={down}>
			{inked}
			{live && <StrokePaths stroke={live} />}
		</svg>
	)
}
