import type { PDFDocumentProxy } from 'pdfjs-dist'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPageCache, pagesAround, prefetchAround } from './pageCache'

/** A canvas of a known pixel cost, without needing a real one. */
const fake = (w: number, h: number) =>
	({ canvas: { width: w, height: h } as HTMLCanvasElement, cssHeight: h, aspect: h / w })

describe('createPageCache', () => {
	it('returns what it was given, keyed by page, width and scale', () => {
		const cache = createPageCache()
		cache.put(3, 600, 2, fake(1200, 1800))
		expect(cache.get(3, 600, 2)?.canvas.width).toBe(1200)
		// A raster drawn for another zoom is the wrong pixels, and must miss.
		expect(cache.get(3, 800, 2)).toBeUndefined()
		expect(cache.get(3, 600, 1)).toBeUndefined()
		expect(cache.get(4, 600, 2)).toBeUndefined()
	})

	it('evicts by memory, not by count — a page is not a fixed size', () => {
		const cache = createPageCache()
		// Eight megapixels each: four fit inside the budget, the fifth pushes one out.
		for (let page = 1; page <= 5; page++) cache.put(page, 600, 2, fake(2000, 4000))
		expect(cache.size()).toBeLessThanOrEqual(24_000_000)
		// The one just added is always kept.
		expect(cache.get(5, 600, 2)).toBeDefined()
		// The oldest went first.
		expect(cache.get(1, 600, 2)).toBeUndefined()
	})

	it('keeps a page that is still being read, however old it is', () => {
		const cache = createPageCache()
		for (let page = 1; page <= 3; page++) cache.put(page, 600, 2, fake(2000, 4000))
		cache.get(1, 600, 2) // touched: now the most recent
		cache.put(4, 600, 2, fake(2000, 4000))
		cache.put(5, 600, 2, fake(2000, 4000))
		expect(cache.get(1, 600, 2)).toBeDefined()
		expect(cache.get(2, 600, 2)).toBeUndefined()
	})

	it('replaces rather than double-counts when the same page is put twice', () => {
		const cache = createPageCache()
		cache.put(1, 600, 2, fake(1000, 1000))
		const once = cache.size()
		cache.put(1, 600, 2, fake(1000, 1000))
		expect(cache.size()).toBe(once)
	})

	it('lets go of everything when the book closes', () => {
		const cache = createPageCache()
		cache.put(1, 600, 2, fake(1000, 1000))
		cache.clear()
		expect(cache.size()).toBe(0)
		expect(cache.get(1, 600, 2)).toBeUndefined()
	})
})

describe('pagesAround', () => {
	it('puts the next turn first, then the one behind, then outwards', () => {
		expect(pagesAround([4], 20, 3)).toEqual([5, 3, 6, 2, 7, 1])
	})

	it('counts a spread as one turn, so the whole next spread comes before the one behind', () => {
		expect(pagesAround([4, 5], 20, 4)).toEqual([6, 7, 3, 2, 8, 9, 1])
	})

	it('stays inside the book', () => {
		expect(pagesAround([1], 2, 3)).toEqual([2])
		expect(pagesAround([], 10, 3)).toEqual([])
	})
})

describe('prefetchAround', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.unstubAllGlobals()
	})

	/** A document whose pages are 1000×1500 at scale 1, so 6MP each at width 1000 and scale 2. */
	function fakeDoc(): { doc: PDFDocumentProxy; drawn: number[] } {
		const drawn: number[] = []
		const doc = {
			getPage: async (pageNumber: number) => ({
				getViewport: ({ scale }: { scale: number }) => ({ width: 1000 * scale, height: 1500 * scale }),
				render: () => {
					drawn.push(pageNumber)
					return { promise: Promise.resolve() }
				},
			}),
		}
		return { doc: doc as unknown as PDFDocumentProxy, drawn }
	}

	function stubBrowser() {
		vi.useFakeTimers()
		vi.stubGlobal('window', globalThis)
		vi.stubGlobal('document', {
			createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }),
		})
	}

	it('stops when the cache is full instead of evicting the pages the next turn needs', async () => {
		stubBrowser()
		const cache = createPageCache()
		const { doc, drawn } = fakeDoc()
		// The spread on screen, already drawn: two of the four pages the budget holds.
		cache.put(4, 1000, 2, fake(2000, 3000))
		cache.put(5, 1000, 2, fake(2000, 3000))

		prefetchAround(cache, doc, { visible: [4, 5], pageCount: 20, radius: 6, width: 1000, scale: 2 })
		await vi.runAllTimersAsync()

		expect(drawn).toEqual([6, 7])
		for (const page of [4, 5, 6, 7]) expect(cache.has(page, 1000, 2)).toBe(true)
	})

	it('draws the whole radius when it fits', async () => {
		stubBrowser()
		const cache = createPageCache()
		const { doc, drawn } = fakeDoc()

		prefetchAround(cache, doc, { visible: [4], pageCount: 20, radius: 1, width: 1000, scale: 2 })
		await vi.runAllTimersAsync()

		expect(drawn).toEqual([5, 3])
	})
})
