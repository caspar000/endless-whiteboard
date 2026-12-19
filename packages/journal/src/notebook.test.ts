import { describe, expect, it } from 'vitest'
import { PAGE_GRID, defaultSetup, fits, firstGap, pageAt, placeAt, readJournalLayouts, type PageKind, type Widget } from './model'
import { layoutsFrom, toNotebook } from './notebook'

const widget = (id: string, col: number, row: number, w: number, h: number): Widget => ({ id, type: 'notes', col, row, w, h, config: {} })
const ids = (widgets: readonly Widget[]) => widgets.map((w) => w.id).sort()
const allFit = (widgets: readonly Widget[], kind: PageKind) => widgets.every((w) => fits(widgets, w, PAGE_GRID[kind], w.id))

describe('the notebook’s grid', () => {
	it('keeps a widget on one page', () => {
		expect(fits([], { col: 1, row: 0, w: 1, h: 2 }, PAGE_GRID.daily)).toBe(true)
		expect(fits([], { col: 1, row: 0, w: 2, h: 2 }, PAGE_GRID.daily)).toBe(false)
		expect(fits([], { col: 2, row: 0, w: 2, h: 2 }, PAGE_GRID.daily)).toBe(true)
		expect(placeAt([], { col: 1, row: 0 }, { w: 2, h: 2 }, PAGE_GRID.daily)).toEqual({ col: 1, row: 0, w: 1, h: 2 })
	})
	it('looks for room on the page in view first', () => {
		expect(firstGap([], { w: 2, h: 2 }, PAGE_GRID.review, 2)).toEqual({ col: 4, row: 0 })
		const full = [widget('a', 4, 0, 2, 12), widget('b', 6, 0, 2, 12)]
		expect(firstGap(full, { w: 2, h: 2 }, PAGE_GRID.review, 2)).toEqual({ col: 0, row: 0 })
	})
})

describe('putting old layouts on the notebook', () => {
	const setup = defaultSetup('2026-11-01')

	it('makes the daily page the left one, unchanged, with the right one open', () => {
		const before = setup.layouts[0]!.widgets
		const after = layoutsFrom(setup).daily[0]!.widgets
		expect(after).toEqual(before)
		expect(after.every((w) => pageAt(w) === 0)).toBe(true)
	})

	it.each(['review', 'month'] as const)('keeps every widget of the starting %s, in reading order, none over another', (kind) => {
		const before = (kind === 'review' ? setup.reviewLayouts : setup.monthLayouts)[0]!.widgets
		const after = toNotebook(before, kind)
		expect(ids(after)).toEqual(ids(before))
		expect(allFit(after, kind)).toBe(true)
		const reading = [...before].sort((a, b) => a.row - b.row || a.col - b.col).map((w) => w.id)
		expect([...after].sort((a, b) => a.col - b.col || a.row - b.row).map((w) => w.id)).toEqual(reading)
		// What a widget holds and is called goes with it.
		for (const w of after) expect(w.config).toEqual(before.find((b) => b.id === w.id)!.config)
	})

	it('keeps every widget of a full page', () => {
		const full = [0, 1, 2].flatMap((col) => Array.from({ length: 12 }, (_, row) => widget(`${col}-${row}`, col, row, 1, 1)))
		expect(ids(toNotebook(full, 'review'))).toEqual(ids(full))
		const wide = Array.from({ length: 12 }, (_, row) => widget(`w${row}`, 0, row, 3, 1))
		expect(allFit(toNotebook(wide, 'review'), 'review')).toBe(true)
		const tall = [widget('a', 0, 0, 1, 12), widget('b', 1, 0, 1, 12), widget('c', 2, 0, 1, 12)]
		expect(allFit(toNotebook(tall, 'review'), 'review')).toBe(true)
	})

	it('keeps widgets that were over one another or off the page', () => {
		for (const kind of ['daily', 'review'] as const) {
			const odd = [widget('a', 0, 0, 2, 12), widget('b', 0, 0, 2, 3), widget('c', 9, 40, 5, 3), widget('d', 1, 11, 1, 4)]
			const after = toNotebook(odd, kind)
			expect(ids(after)).toEqual(ids(odd))
			expect(allFit(after, kind)).toBe(true)
		}
		expect(toNotebook([], 'review')).toEqual([])
	})

	it('converts the same way every time, and reads back what it saved', () => {
		const layouts = layoutsFrom(setup)
		expect(layoutsFrom(setup)).toEqual(layouts)
		expect(readJournalLayouts(JSON.parse(JSON.stringify(layouts)))).toEqual(layouts)
		expect(readJournalLayouts(null)).toBeNull()
	})
})
