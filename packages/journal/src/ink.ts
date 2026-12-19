import { atom } from '@lifeboard/canvas'
import { getAssetBridge } from '@lifeboard/node-kit'
import { hashOfSrc } from './model'
import { journalSheets, updateSheet } from './sheets'

/**
 * Drawings on the paper. A page's strokes are one file in the asset store, named by the hash of its
 * bytes as a picture is; they are too big for the vault's records, which are kept in localStorage. Every
 * change makes a new file, and the old one goes with the next clean-up.
 */

/** The inks, each a colour of the theme, so a drawing is readable in both. */
export const INKS = {
	black: 'var(--lb-text)',
	rust: 'var(--nb-ink)',
	blue: 'var(--lb-accent)',
	green: 'var(--lb-money)',
	yellow: 'var(--lb-star)',
	red: 'var(--lb-danger)',
} as const
export type Ink = keyof typeof INKS
export const NIBS = [1.4, 2.8, 6] as const

export interface Stroke {
	ink: Ink
	/** The nib's width, which a pen pressed harder widens. */
	nib: number
	/** x, y and pressure (0 to 1) over and over. */
	points: number[]
}

const round = (n: number) => Math.round(n * 10) / 10

export function writeInk(strokes: readonly Stroke[]): string {
	return JSON.stringify({ lifeboardInk: 1, strokes: strokes.map((s) => ({ ...s, points: s.points.map((n, i) => (i % 3 === 2 ? Math.round(n * 100) / 100 : round(n))) })) })
}

export function readInk(text: string): Stroke[] {
	try {
		const raw = JSON.parse(text) as { strokes?: unknown }
		return (Array.isArray(raw.strokes) ? raw.strokes : []).flatMap((s: unknown): Stroke[] => {
			const { ink, nib, points } = (s ?? {}) as Record<string, unknown>
			if (typeof ink !== 'string' || !(ink in INKS) || typeof nib !== 'number' || !Array.isArray(points) || points.length < 3 || !points.every((n) => Number.isFinite(n))) return []
			return [{ ink: ink as Ink, nib, points: (points as number[]).slice(0, points.length - (points.length % 3)) }]
		})
	} catch {
		return []
	}
}

/** A mouse and most fingers report half pressure, which draws the nib as it is. */
const widthAt = (nib: number, pressure: number) => Math.round(nib * (0.4 + pressure * 1.2) * 4) / 4

/**
 * A stroke as SVG paths, smoothed through the middles of its points. A new path starts wherever the
 * width changes, and round ends join them.
 */
export function strokePaths({ nib, points }: Stroke): { d: string; width: number }[] {
	const n = points.length / 3
	const at = (i: number) => ({ x: points[i * 3]!, y: points[i * 3 + 1]!, width: widthAt(nib, points[i * 3 + 2]!) })
	const p = (x: number, y: number) => `${round(x)} ${round(y)}`
	const first = at(0)
	if (n === 1) return [{ d: `M${p(first.x, first.y)}h0.01`, width: first.width }]
	const out: { d: string; width: number }[] = []
	let from = { x: first.x, y: first.y }
	for (let i = 1; i < n; i++) {
		const a = at(i - 1)
		const b = at(i)
		const to = i === n - 1 ? b : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
		const curve = `Q${p(a.x, a.y)} ${p(to.x, to.y)}`
		const run = out.at(-1)
		if (run?.width === b.width) run.d += curve
		else out.push({ d: `M${p(from.x, from.y)}${curve}`, width: b.width })
		from = to
	}
	return out
}

/** Whether the eraser at a point, `reach` wide, touches a stroke. */
export function touches(stroke: Stroke, x: number, y: number, reach: number): boolean {
	const { points, nib } = stroke
	const limit = reach + nib / 2
	for (let i = 0; i < points.length; i += 3) {
		const ax = points[i]!
		const ay = points[i + 1]!
		const bx = points[i + 3] ?? ax
		const by = points[i + 4] ?? ay
		const length = (bx - ax) ** 2 + (by - ay) ** 2
		const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0
		if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= limit) return true
	}
	return false
}

/* ---------------------------------------------------------------------------- loading and saving */

/** The strokes of files read or written so far, by hash. `null` while one is being read. */
const files = atom<Readonly<Record<string, Stroke[] | null>>>('lifeboard:journal-ink-files', {})
/** Pages drawn on and not saved yet, by `<sheet>#<page>`. */
const drafts = atom<Readonly<Record<string, Stroke[]>>>('lifeboard:journal-ink-drafts', {})
const timers = new Map<string, ReturnType<typeof setTimeout>>()
/** How long after the last stroke a page is saved. */
const SAVE_MS = 1200

const draftKey = (sheet: string, page: number) => `${sheet}#${page}`

async function load(hash: string): Promise<void> {
	if (hash in files.get()) return
	files.set({ ...files.get(), [hash]: null })
	const blob = await getAssetBridge()
		.getBlob(`asset:${hash}`)
		.catch(() => null)
	const next = { ...files.get() }
	// One that can't be had now (offline, not sent yet) is asked for again the next time it is shown.
	if (blob) next[hash] = readInk(await blob.text())
	else delete next[hash]
	files.set(next)
}

const NONE: Stroke[] = []

/** A page's strokes. Read through atoms, so a `useValue` follows them. */
export function strokesOf(sheet: string, page: number): readonly Stroke[] {
	const draft = drafts.get()[draftKey(sheet, page)]
	if (draft) return draft
	const hash = journalSheets.one(sheet)?.ink[page]
	return (hash && files.get()[hash]) || NONE
}

/** Reads the files a sheet's drawings are in. */
export function loadInk(sheet: string): void {
	for (const hash of Object.values(journalSheets.one(sheet)?.ink ?? {})) void load(hash)
}

/** Whether a page's drawing is still being read: it isn't drawn on until it is here, or it would be lost. */
export function isInkLoading(sheet: string, page: number): boolean {
	const hash = journalSheets.one(sheet)?.ink[page]
	return !!hash && !drafts.get()[draftKey(sheet, page)] && !files.get()[hash]
}

export function setStrokes(sheet: string, page: number, strokes: readonly Stroke[]): void {
	const key = draftKey(sheet, page)
	drafts.set({ ...drafts.get(), [key]: [...strokes] })
	clearTimeout(timers.get(key))
	timers.set(
		key,
		setTimeout(() => void save(sheet, page), SAVE_MS)
	)
}

async function save(sheet: string, page: number): Promise<void> {
	const key = draftKey(sheet, page)
	clearTimeout(timers.get(key))
	timers.delete(key)
	const strokes = drafts.get()[key]
	if (!strokes) return
	try {
		const hash = strokes.length ? hashOfSrc(await getAssetBridge().store(new Blob([writeInk(strokes)], { type: 'application/json' }))) : null
		if (hash) files.set({ ...files.get(), [hash]: strokes })
		updateSheet(sheet, (s) => {
			const { [page]: _, ...ink } = s.ink
			return { ...s, ink: hash ? { ...ink, [page]: hash } : ink }
		})
	} catch (error) {
		// Kept as a draft, and tried again with the next stroke.
		console.warn('Lifeboard: could not save a drawing.', error)
		return
	}
	// Drawn on again meanwhile: that is saved by its own timer.
	if (drafts.get()[key] === strokes) {
		const { [key]: _, ...rest } = drafts.get()
		drafts.set(rest)
	}
}

/** Saves what is waiting, at once: the drawing is put away, or the tab is. */
export function saveInk(): void {
	for (const key of Object.keys(drafts.get())) {
		const at = key.lastIndexOf('#')
		void save(key.slice(0, at), Number(key.slice(at + 1)))
	}
}
