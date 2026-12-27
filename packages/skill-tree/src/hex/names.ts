import { cellKey, hexAt, type HexMap, type Point, type Territory } from './hexMap'

/** A territory's name as it stands on the map: its lines, their middle and the size of the letters, in page units. */
export interface PlacedName extends Point {
	territory: Territory
	lines: string[]
	size: number
}

const SIZES = [320, 280, 240, 205, 175, 150, 125]
/** How much of a name may lie off its own land. */
const SPILL = 0.12
const LINE = 0.95
/** What lying on a skill in use costs a name, where lying on open board costs 0.7. */
const COVERS = 1.4

/**
 * Each territory's name as large as fits on its own land, the smallest territories first; one with no
 * room for its name takes the place that covers least of anything else. It keeps off the nodes in
 * `inUse` where it can. `width` is a text's at size 1.
 */
export function placeNames(map: HexMap, nameOf: (id: string) => string, width: (text: string) => number, inUse: ReadonlySet<string> = new Set()): PlacedName[] {
	const middle = map.nodes.get(map.start) ?? { x: 0, y: 0 }
	const placed: (PlacedName & { w: number; h: number })[] = []
	const keyAt = (x: number, y: number) => {
		const h = hexAt({ x, y }, middle, map.cell)
		return cellKey(h.q, h.r)
	}
	const taken = new Set([...inUse].map((id) => map.nodes.get(id)!).map((p) => keyAt(p.x, p.y)))
	for (const territory of [...map.territories].sort((a, b) => a.cells.length - b.cells.length)) {
		const name = nameOf(territory.id)
		const { cells } = territory
		if (!name || !cells.length) continue
		const heart = { x: sum(cells.map((c) => c.x)) / cells.length, y: sum(cells.map((c) => c.y)) / cells.length }
		const spots = cells
			.flatMap((c) => [c, { x: c.x, y: c.y + map.cell / 2 }])
			.sort((a, b) => Math.hypot(a.x - heart.x, a.y - heart.y) - Math.hypot(b.x - heart.x, b.y - heart.y))
		const ways = wrappings(name.split(/\s+/)).map((lines) => ({ lines, widths: lines.map(width) }))
		/** The share of the name off its land, with more for lying on another's; given up past `limit`. */
		const spill = (at: Point, size: number, widths: readonly number[], limit: number) => {
			const samples = widths.length * 14
			let cost = 0
			for (let i = 0; i < widths.length; i++) {
				const y = at.y + (i - (widths.length - 1) / 2) * size * LINE
				const half = (widths[i]! * size) / 2
				for (let u = -3; u <= 3; u++) {
					for (const v of [-0.33, 0.33]) {
						const key = keyAt(at.x + (u / 3) * half, y + v * size)
						const t = map.cells.get(key)?.territory
						if (t !== territory) cost += t === undefined ? 0.7 : 1.4
						if (taken.has(key)) cost += COVERS
					}
				}
				if (cost / samples > limit) return Infinity
			}
			return cost / samples
		}
		const box = (at: Point, size: number, widths: readonly number[]) => ({ x: at.x, y: at.y, w: Math.max(...widths) * size, h: widths.length * size * LINE })
		const clear = (b: { x: number; y: number; w: number; h: number }) => placed.every((o) => Math.abs(o.x - b.x) > (o.w + b.w) / 2 + 20 || Math.abs(o.y - b.y) > (o.h + b.h) / 2 + 10)
		let best: { at: Point; size: number; way: (typeof ways)[number]; cost: number } | null = null
		for (const size of SIZES) {
			for (const way of ways) for (const at of spots) {
				if (best && best.cost <= 0.02) break
				const cost = spill(at, size, way.widths, Math.min(SPILL, best?.cost ?? SPILL))
				if (cost < (best?.cost ?? SPILL) && clear(box(at, size, way.widths))) best = { at, size, way, cost }
			}
			if (best) break
		}
		if (!best) {
			const size = SIZES[SIZES.length - 1]!
			for (const way of ways) for (const at of spots) {
				const cost = spill(at, size, way.widths, Infinity) + (clear(box(at, size, way.widths)) ? 0 : 2)
				if (!best || cost < best.cost) best = { at, size, way, cost }
			}
		}
		if (best) placed.push({ territory, lines: best.way.lines, size: best.size, ...box(best.at, best.size, best.way.widths) })
	}
	return placed.map(({ territory, lines, size, x, y }) => ({ territory, lines, size, x, y }))
}

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)

/** Every way to break some words into up to four lines. */
function wrappings(words: readonly string[]): string[][] {
	const out: string[][] = []
	const go = (from: number, lines: string[]) => {
		if (from === words.length) return void out.push(lines)
		if (lines.length === 4) return
		for (let to = from + 1; to <= words.length; to++) go(to, [...lines, words.slice(from, to).join(' ')])
	}
	go(0, [])
	return out.length ? out : [[words.join(' ')]]
}
