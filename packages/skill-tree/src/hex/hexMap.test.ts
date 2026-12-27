import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT } from '../tree/layoutDefaults'
import { mazeLayout, takeMazeRoutes } from '../tree/maze'
import { colourOf, contrast, DARK, LIGHT, mix, vividOf } from './colours'
import { hexAt, hexMap, type HexInput, type Point } from './hexMap'
import { placeNames } from './names'
import { along, level } from './paint'
import { corners } from './hexMap'

/** A tree of `branches` from the middle, each a chain of `deep` with a leaf on every node, laid out by the maze itself. */
function tree(branches: number, deep: number, at: Point = { x: 0, y: 0 }): HexInput {
	const kids = new Map<string, string[]>([['root', []]])
	for (let b = 0; b < branches; b++) {
		let up = 'root'
		for (let d = 0; d < deep; d++) {
			const id = `b${b}.${d}`
			kids.set(up, [...(kids.get(up) ?? []), id])
			kids.set(id, [`${id}.leaf`])
			up = id
		}
	}
	const order = ['root']
	for (let i = 0; i < order.length; i++) order.push(...(kids.get(order[i]!) ?? []))
	const placed = mazeLayout({ start: 'root', order, kids: (id) => kids.get(id) ?? [], radius: (id) => (id === 'root' ? 190 : 75), config: DEFAULT_LAYOUT })
	const shift = (p: Point) => ({ x: p.x + at.x, y: p.y + at.y })
	const routes = takeMazeRoutes()!
	return {
		start: 'root',
		nodes: new Map([...placed].map(([id, p]) => [id, shift(p)])),
		// Drawn from child to parent now and then, as lines on a board can be.
		lines: [...routes].map(([key, path], i) => {
			const [from, to] = key.split(' ') as [string, string]
			return i % 3 ? { from, to, path: path.map(shift) } : { from: to, to: from, path: path.map(shift).reverse() }
		}),
		cell: 999,
	}
}

describe('hexMap', () => {
	it('finds the maze’s own grid, wherever the tree stands, and puts every node on a hexagon of its branch', () => {
		const input = tree(8, 6, { x: 1234.5, y: -87 })
		const map = hexMap(input)
		expect(map.cell).toBeCloseTo(DEFAULT_LAYOUT.mazeCell, 3)
		expect(map.territories.map((t) => t.id).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `b${i}.0`))
		for (const [id, p] of input.nodes) {
			if (id === 'root') continue
			const at = hexAt(p, input.nodes.get('root')!, map.cell)
			expect(at.off).toBeLessThan(1)
			expect(map.territoryOf.get(id)!.id).toBe(`${id.split('.')[0]}.0`)
			expect(map.territoryOf.get(id)!.cells.some((c) => c.q === at.q && c.r === at.r)).toBe(true)
		}
		expect(map.extra).toEqual([])
	})

	it('weighs a path by what lies beyond it', () => {
		const map = hexMap(tree(3, 4))
		expect(map.roadsTo.get('b0.0')!.at(-1)!.weight).toBe(8)
		expect(map.roadsTo.get('b0.3.leaf')!.at(-1)!.weight).toBe(1)
	})

	it('starts the territories where the tree first branches', () => {
		const input = tree(3, 2)
		const nodes = new Map([...input.nodes, ['top', { x: 0, y: -5000 }]])
		const map = hexMap({ ...input, start: 'top', nodes, lines: [{ from: 'top', to: 'root', path: [nodes.get('top')!, nodes.get('root')!] }, ...input.lines] })
		expect(map.territories).toHaveLength(3)
		expect(map.territoryOf.get('root')).toBeNull()
	})

	it('gives a tree hung in a branch its own territory, in a shade of the branch’s colour', () => {
		const map = hexMap({ ...tree(3, 4), roots: new Set(['b1.2']) })
		const [branch, hung] = [map.territoryOf.get('b1.0')!, map.territoryOf.get('b1.3')!]
		expect(hung.id).toBe('b1.2')
		expect(hung.branch).toBe(branch.branch)
		expect(colourOf(hung)).not.toBe(colourOf(branch))
	})

	it('draws a line with no corridor apart, and a node off the grid without ground', () => {
		const input = tree(3, 4)
		const [a, b] = [input.nodes.get('b0.3')!, input.nodes.get('b2.3')!]
		const off = { x: a.x + 5000, y: a.y + 33 }
		const nodes = new Map([...input.nodes, ['new', off]])
		const map = hexMap({ ...input, nodes, lines: [...input.lines, { from: 'b0.3', to: 'b2.3', path: [a, b] }, { from: 'b0.3', to: 'new', path: [a, off] }] })
		expect(map.extra).toEqual([
			{ from: 'b0.3', to: 'b2.3', only: false },
			{ from: 'b0.3', to: 'new', only: true },
		])
		expect(map.territoryOf.get('new')!.id).toBe('b0.0')
		expect(map.roadsTo.has('new')).toBe(false)
	})

	it('keeps each branch its colour whatever order the lines come in', () => {
		const input = tree(5, 3)
		const branches = (map: ReturnType<typeof hexMap>) => new Map(map.territories.map((t) => [t.id, t.branch]))
		expect(branches(hexMap({ ...input, lines: [...input.lines].reverse() }))).toEqual(branches(hexMap(input)))
	})

	it('reads a board with nothing but a middle', () => {
		const map = hexMap({ start: 'root', nodes: new Map([['root', { x: 0, y: 0 }]]), lines: [], cell: 210 })
		expect(map.territories).toEqual([])
		expect(map.roads).toEqual([])
	})
})

describe('placeNames', () => {
	it('names every territory once, on its own land', () => {
		const map = hexMap(tree(8, 10))
		const names = placeNames(map, (id) => `Area ${id}`, (text) => text.length * 0.55)
		expect(names).toHaveLength(8)
		for (const { territory, x, y } of names) {
			const at = hexAt({ x, y }, map.nodes.get('root')!, map.cell)
			expect(Math.min(...territory.cells.map((c) => Math.hypot(c.x - at.x, c.y - at.y)))).toBeLessThan(map.cell * 1.1)
		}
	})
})

describe('a face', () => {
	const hex = corners(0, 0, 100)

	it('fills its edge from the top, clockwise', () => {
		const quarter = along(hex, 0, 0.25)
		expect(quarter[0]!.x).toBeCloseTo(0)
		expect(quarter[0]!.y).toBeCloseTo(-86.6, 1)
		expect(quarter.at(-1)!.x).toBeCloseTo(100)
		expect(quarter.at(-1)!.y).toBeCloseTo(0)
		expect(along(hex, 0, 1)).toHaveLength(8)
	})

	it('fills from the bottom', () => {
		const half = level(hex, 0.5)
		expect(Math.min(...half.map((p) => p.y))).toBeCloseTo(0)
		expect(Math.max(...half.map((p) => p.y))).toBeCloseTo(86.6, 1)
		expect(level(hex, 1)).toHaveLength(6)
	})
})

describe('colours', () => {
	const territories = Array.from({ length: 52 }, (_, i) => ({ id: `${i}`, branch: i % 26, shade: Math.floor(i / 26), cells: [] }))

	it.each([
		['light', LIGHT, 1.25],
		['dark', DARK, 1.5],
	])('what is unlocked stands out from its ground, and its text from it, on a %s board', (_, palette, most) => {
		for (const territory of territories) {
			const colour = vividOf(territory, palette)
			expect(contrast(colour, mix(colourOf(territory), palette.paper, palette.ground))).toBeGreaterThanOrEqual(palette.vivid)
			expect(contrast(colour, palette.paper)).toBeGreaterThan(3)
			// The ground itself hardly leaves the paper.
			expect(contrast(mix(colourOf(territory), palette.paper, palette.ground), palette.paper)).toBeLessThan(most)
		}
	})
})
