import type { PDFDocumentProxy } from 'pdfjs-dist'

/**
 * Pages kept ready, so a turn never waits for one to be drawn.
 *
 * Rasterizing a PDF page takes tens of milliseconds — invisible when you are sitting still, and
 * exactly the wrong moment when a page is turning: the sheet curls away to reveal a blank, which
 * arrives a beat later. The animation was never the stutter; the page underneath it was.
 *
 * So pages near the one you are on are drawn ahead of time, while nothing else is happening, and
 * kept as finished rasters. Turning then costs a `drawImage`.
 *
 * The bound is *pixels*, not pages, because a page is not a fixed size: the same ten pages are
 * 60MB at a paperback width and 180MB zoomed in, and only one of those is acceptable. Least
 * recently used goes first, which for a reader is the page furthest behind you.
 */
const BUDGET_PIXELS = 24_000_000

export interface CachedPage {
	canvas: HTMLCanvasElement
	/** The height it occupies on screen, in CSS pixels. */
	cssHeight: number
	/** Height ÷ width of the page itself, for sizing placeholders. */
	aspect: number
}

export interface PageCache {
	get(pageNumber: number, width: number, scale: number): CachedPage | undefined
	put(pageNumber: number, width: number, scale: number, page: CachedPage): void
	has(pageNumber: number, width: number, scale: number): boolean
	clear(): void
	/** How many pixels are currently held, for tests and for reasoning about memory. */
	size(): number
}

/**
 * A cache per open document, so nothing has to be keyed by which book it came from and the whole
 * thing is collected when the reader closes.
 */
export function createPageCache(): PageCache {
	// Insertion order *is* the LRU order: a hit deletes and re-inserts, moving it to the end.
	const pages = new Map<string, CachedPage>()
	let pixels = 0

	const cost = (page: CachedPage) => page.canvas.width * page.canvas.height

	return {
		get(pageNumber, width, scale) {
			const key = keyFor(pageNumber, width, scale)
			const found = pages.get(key)
			if (!found) return undefined
			pages.delete(key)
			pages.set(key, found)
			return found
		},
		has(pageNumber, width, scale) {
			return pages.has(keyFor(pageNumber, width, scale))
		},
		put(pageNumber, width, scale, page) {
			const key = keyFor(pageNumber, width, scale)
			const existing = pages.get(key)
			if (existing) pixels -= cost(existing)
			pages.set(key, page)
			pixels += cost(page)
			for (const [oldest, value] of pages) {
				if (pixels <= BUDGET_PIXELS) break
				if (oldest === key) continue
				pages.delete(oldest)
				pixels -= cost(value)
			}
		},
		clear() {
			pages.clear()
			pixels = 0
		},
		size: () => pixels,
	}
}

/** Width and scale are part of the key: a raster drawn for another zoom is the wrong pixels. */
function keyFor(pageNumber: number, width: number, scale: number): string {
	return `${pageNumber}@${Math.round(width)}x${scale}`
}

/** Draws a page to a canvas of its own, away from anything on screen. */
export async function rasterize(
	doc: PDFDocumentProxy,
	pageNumber: number,
	width: number,
	scale: number
): Promise<CachedPage | null> {
	const page = await doc.getPage(pageNumber)
	const base = page.getViewport({ scale: 1 })
	const viewport = page.getViewport({ scale: (width / base.width) * scale })
	const canvas = document.createElement('canvas')
	canvas.width = Math.ceil(viewport.width)
	canvas.height = Math.ceil(viewport.height)
	const canvasContext = canvas.getContext('2d')
	if (!canvasContext) return null
	await page.render({ canvas, canvasContext, viewport }).promise
	return {
		canvas,
		cssHeight: Math.ceil(viewport.height / scale),
		aspect: base.height / base.width,
	}
}

/**
 * The pages worth drawing ahead of time, best first, `radius` of them on each side.
 *
 * Counted in turns rather than pages: the next turn's pages come first, then the previous turn's,
 * then outwards. In a spread that puts both pages of the next spread before either page of the one
 * behind, which a page-by-page count around the left page does not.
 */
export function pagesAround(visible: readonly number[], pageCount: number, radius: number): number[] {
	if (!visible.length) return []
	const first = Math.min(...visible)
	const last = Math.max(...visible)
	const step = last - first + 1
	const wanted: number[] = []
	for (let turn = 0; turn * step < radius; turn++) {
		for (let i = 1; i <= step; i++) wanted.push(last + turn * step + i)
		for (let i = 1; i <= step; i++) wanted.push(first - turn * step - i)
	}
	return wanted.filter((page) => page >= 1 && page <= pageCount)
}

/**
 * Fills the cache around the pages on screen, one page at a time and only when the browser is idle.
 *
 * Order matters: see `pagesAround`. One at a time and idle-scheduled because this must never be the
 * reason the page you are actually looking at is slow to appear — a prefetch that competes with the
 * visible render has made the problem worse, not better.
 *
 * It stops when the cache is full. Going on would make room by dropping the least recently used
 * pages, which are the nearest ones it drew first: on a large screen, where only four pages fit,
 * every turn found the pages it needed already thrown out and drew them while the page turned.
 */
export function prefetchAround(
	cache: PageCache,
	doc: PDFDocumentProxy,
	options: { visible: readonly number[]; pageCount: number; radius: number; width: number; scale: number }
): () => void {
	const { visible, pageCount, radius, width, scale } = options
	let cancelled = false
	let handle: number | undefined

	const wanted = pagesAround(visible, pageCount, radius)
	// The pages this pass keeps in the cache, starting with the ones on screen, and the largest
	// of them so far, used as the price of the next one.
	let held = visible.length
	let pagePixels = 0
	const note = (page: CachedPage) => {
		pagePixels = Math.max(pagePixels, page.canvas.width * page.canvas.height)
	}
	// `get` rather than `has` throughout: it also marks the page as recently used, so pages this
	// pass keeps are never the ones a later `put` evicts first.
	for (const pageNumber of visible) {
		const shown = cache.get(pageNumber, width, scale)
		if (shown) note(shown)
	}

	const idle = (run: () => void) => {
		// A little later than "as soon as possible": the page just turned to has to get there first.
		handle = window.setTimeout(run, 120)
	}

	const next = () => {
		if (cancelled) return
		const pageNumber = wanted.shift()
		if (pageNumber === undefined) return
		if (pagePixels && (held + 1) * pagePixels > BUDGET_PIXELS) return
		held++
		const cached = cache.get(pageNumber, width, scale)
		if (cached) {
			note(cached)
			next()
			return
		}
		void rasterize(doc, pageNumber, width, scale)
			.then((rendered) => {
				if (cancelled || !rendered) return
				note(rendered)
				cache.put(pageNumber, width, scale, rendered)
			})
			.catch(() => {
				// A page that will not draw is not worth stopping the queue for.
			})
			.finally(() => {
				if (!cancelled) idle(next)
			})
	}

	idle(next)
	return () => {
		cancelled = true
		if (handle !== undefined) clearTimeout(handle)
	}
}
