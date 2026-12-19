import { DAILY_GRID, PAGE_COLS, PAGE_GRID, firstGap, fits, type DailyLayout, type DailySetup, type Grid, type JournalLayouts, type PageKind, type Widget } from './model'

/**
 * Layouts from before the notebook, put on its pages. A day's two columns become the left page's two, and
 * the right page starts as open paper. A review was one wide sheet of three columns, and becomes four
 * pages with a widget as wide as a page, about the width one column had.
 *
 * The same layout always converts the same way, so the result needn't be saved until a page is changed.
 */

/** How much taller a review's widget gets when it goes from this many columns to the width of a page. */
const GROWTH: Record<number, number> = { 1: 1, 2: 1.5, 3: 2.25 }

export function toNotebook(widgets: readonly Widget[], kind: PageKind): Widget[] {
	const grid = PAGE_GRID[kind]
	if (kind === 'daily') {
		// The old page is the new left one. What was off it, or over another widget, goes in a gap.
		const out: Widget[] = []
		for (const w of widgets) out.push(fits(out, w, DAILY_GRID) ? w : squeeze(out, w, grid))
		return out
	}
	const reading = [...widgets].sort((a, b) => a.row - b.row || a.col - b.col)
	const wide = reading.map((w) => ({ ...w, w: PAGE_COLS }))
	const grown = reading.map((w) => ({ ...w, w: PAGE_COLS, h: Math.min(grid.rows, Math.ceil(w.h * (GROWTH[w.w] ?? 1))) }))
	return inOrder(grown, grid) ?? inGaps(grown, grid) ?? inGaps(wide, grid) ?? wide.reduce<Widget[]>((out, w) => [...out, squeeze(out, w, grid)], [])
}

/** Page after page from the top, so they read as they did. `null` when they don't all fit. */
function inOrder(widgets: readonly Widget[], grid: Grid): Widget[] | null {
	let page = 0
	let row = 0
	const out: Widget[] = []
	for (const w of widgets) {
		if (row + w.h > grid.rows) {
			page++
			row = 0
		}
		out.push({ ...w, col: page * PAGE_COLS, row })
		row += w.h
	}
	return (page + 1) * PAGE_COLS <= grid.cols ? out : null
}

/** Each in the first gap that holds it. `null` when one has none. */
function inGaps(widgets: readonly Widget[], grid: Grid): Widget[] | null {
	const out: Widget[] = []
	for (const w of widgets) {
		const gap = firstGap(out, w, grid)
		if (!gap) return null
		out.push({ ...w, ...gap })
	}
	return out
}

/** A widget made small enough for the room that is left. With none at all it goes over the first, still in reach. */
function squeeze(out: readonly Widget[], widget: Widget, grid: Grid): Widget {
	for (let w = Math.min(widget.w, PAGE_COLS); w >= 1; w--) {
		for (let h = Math.min(widget.h, grid.rows); h >= 1; h--) {
			const gap = firstGap(out, { w, h }, grid)
			if (gap) return { ...widget, ...gap, w, h }
		}
	}
	return { ...widget, col: 0, row: 0, w: 1, h: 1 }
}

const convert = (layouts: readonly DailyLayout[], kind: PageKind): DailyLayout[] => layouts.map((l) => ({ ...l, widgets: toNotebook(l.widgets, kind) }))

/** A stored setup's layouts, put on the notebook's pages. */
export function layoutsFrom(setup: DailySetup): JournalLayouts {
	return { daily: convert(setup.layouts, 'daily'), review: convert(setup.reviewLayouts, 'review'), month: convert(setup.monthLayouts, 'month') }
}
