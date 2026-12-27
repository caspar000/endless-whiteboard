/**
 * The hexagon view's map of one tree: which hexagon belongs to which part of it, and the paths
 * between them. Worked out from where the maze (tree/maze.ts) put the nodes and from the corridors
 * saved on their lines, so it needs no layout of its own and moves nothing.
 *
 * Pure. Positions are page points.
 */

export interface Point {
	x: number
	y: number
}

export interface HexInput {
	/** The node in the middle. */
	start: string
	/** In the tree's own order: a branch keeps its colour whatever else is on the board. */
	nodes: ReadonlyMap<string, Point>
	/** Every line between two nodes, from centre to centre by way of its corridor. */
	lines: readonly { from: string; to: string; path: readonly Point[] }[]
	/** Nodes below the start that no line joins to it. */
	loose?: readonly { from: string; to: string }[]
	/** Roots of trees hung in this one: each is a territory of its own, in a shade of the one it hangs in. */
	roots?: ReadonlySet<string>
	/** The cells' size when no corridor tells it. */
	cell: number
}

/** A part of the tree in one colour: a branch from the middle, or a tree hung in one. */
export interface Territory {
	/** The node it grows from. */
	id: string
	/** Which branch from the middle, in order: its colour. */
	branch: number
	/** Which territory of that branch: the shade. */
	shade: number
	cells: Cell[]
}

export interface Cell extends Point {
	q: number
	r: number
	/** None round the middle, where every branch passes. */
	territory: Territory | null
}

/** One step of a path, from a hexagon to the next. */
export interface Road {
	a: Point
	b: Point
	territory: Territory | null
	/** How many nodes lie beyond it: the more, the wider it is drawn. */
	weight: number
}

export interface HexMap {
	start: string
	/** From one hexagon's centre to the next. */
	cell: number
	/** From a hexagon's centre to its corners. */
	radius: number
	territories: Territory[]
	/** The hexagons on the grid, by `cellKey`. */
	cells: Map<number, Cell>
	territoryOf: Map<string, Territory | null>
	parentOf: Map<string, string>
	roads: Road[]
	/** The steps from each node's parent to it. */
	roadsTo: Map<string, Road[]>
	/** Lines the maze has no corridor for: a second parent, or with `only` a node added since the layout. */
	extra: { from: string; to: string; only: boolean }[]
	nodes: ReadonlyMap<string, Point>
}

/** How far off its hexagon's centre, in cells, a point may be and still be on the grid. */
const OFF_GRID = 0.12
const SIDES: readonly (readonly [number, number])[] = [
	[1, 0],
	[0, 1],
	[-1, 1],
	[-1, 0],
	[0, -1],
	[1, -1],
]

export const cellKey = (q: number, r: number): number => (q + 5000) * 10000 + (r + 5000)

/** The six corners of a hexagon standing on a side, or with `pointed` on a corner. */
export function corners(x: number, y: number, radius: number, pointed = false): Point[] {
	return Array.from({ length: 6 }, (_, i) => {
		const a = (i * Math.PI) / 3 + (pointed ? Math.PI / 6 : 0)
		return { x: x + radius * Math.cos(a), y: y + radius * Math.sin(a) }
	})
}

/** The neighbour across each side, in the order of `corners`: side `i` runs from corner `i` to the next. */
export const neighbours = (c: { q: number; r: number }): number[] => SIDES.map(([q, r]) => cellKey(c.q + q, c.r + r))

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** The hexagon a point is in, and how far from its centre it is, on a grid with one at `middle`. */
export function hexAt(p: Point, middle: Point, cell: number): { q: number; r: number; x: number; y: number; off: number } {
	const step = (cell / Math.sqrt(3)) * 1.5
	const qf = (p.x - middle.x) / step
	const rf = (p.y - middle.y) / cell - qf / 2
	let [q, r] = [Math.round(qf), Math.round(rf)]
	const s = Math.round(-qf - rf)
	const [dq, dr, ds] = [Math.abs(q - qf), Math.abs(r - rf), Math.abs(s + qf + rf)]
	if (dq > dr && dq > ds) q = -r - s
	else if (dr > ds) r = -q - s
	const at = { x: middle.x + step * q, y: middle.y + cell * (r + q / 2) }
	return { q, r, ...at, off: distance(p, at) }
}

/** The distance most corridor steps have: the size the maze was laid out with, whatever the settings say now. */
function cellSize(input: HexInput, fallback: number): number {
	const steps = input.lines
		.filter((l) => l.from !== input.start && l.to !== input.start)
		.flatMap((l) => l.path.slice(1).map((p, i) => distance(l.path[i]!, p)))
		.filter((d) => d > 1)
		.sort((a, b) => a - b)
	// The low end: lines without a corridor run any distance, but none is shorter than a step.
	return steps[Math.floor(steps.length / 4)] ?? fallback
}

export function hexMap(input: HexInput): HexMap {
	const { start, nodes, lines } = input
	const middle = nodes.get(start) ?? { x: 0, y: 0 }
	const cell = cellSize(input, input.cell)
	const map: HexMap = {
		start,
		cell,
		radius: cell / Math.sqrt(3),
		territories: [],
		cells: new Map(),
		territoryOf: new Map([[start, null]]),
		parentOf: new Map(),
		roads: [],
		roadsTo: new Map(),
		extra: [],
		nodes,
	}
	const corridor = (l: { from: string; to: string; path: readonly Point[] }) =>
		l.path.slice(1).every((p, i) => (i === 0 && l.from === start) || (i === l.path.length - 2 && l.to === start) || distance(l.path[i]!, p) < cell * 1.1)

	// Each node hangs from the line that has a corridor to it; the others only when nothing else reaches it.
	type Way = { to: string; path: readonly Point[] | null }
	const ways = new Map<string, { near: Way[]; far: Way[] }>()
	const at = (id: string) => {
		let w = ways.get(id)
		if (!w) ways.set(id, (w = { near: [], far: [] }))
		return w
	}
	for (const l of lines) {
		if (!nodes.has(l.from) || !nodes.has(l.to)) continue
		const kind = corridor(l) ? 'near' : 'far'
		at(l.from)[kind].push({ to: l.to, path: kind === 'near' ? l.path : null })
		at(l.to)[kind].push({ to: l.from, path: kind === 'near' ? [...l.path].reverse() : null })
	}
	for (const l of input.loose ?? []) if (nodes.has(l.from) && nodes.has(l.to)) at(l.from).far.push({ to: l.to, path: null })
	const rank = new Map([...nodes.keys()].map((id, i) => [id, i]))
	for (const { near, far } of ways.values()) for (const list of [near, far]) list.sort((a, b) => rank.get(a.to)! - rank.get(b.to)!)
	const order = [start]
	const seen = new Set(order)
	const wayTo = new Map<string, readonly Point[]>()
	const kids = new Map<string, string[]>()
	const reach = (from: string, w: Way) => {
		if (seen.has(w.to)) return
		seen.add(w.to)
		order.push(w.to)
		map.parentOf.set(w.to, from)
		kids.set(from, [...(kids.get(from) ?? []), w.to])
		if (w.path) wayTo.set(w.to, w.path)
	}
	let near = 0
	for (let far = 0; far < order.length; far++) {
		for (; near < order.length; near++) for (const w of ways.get(order[near]!)?.near ?? []) reach(order[near]!, w)
		for (const w of ways.get(order[far]!)?.far ?? []) reach(order[far]!, w)
	}
	const joined = new Set(order.filter((id) => wayTo.has(id)).map((id) => pair(id, map.parentOf.get(id)!)))
	for (const l of lines) if (seen.has(l.from) && seen.has(l.to) && !joined.has(pair(l.from, l.to))) {
		map.extra.push({ from: l.from, to: l.to, only: map.parentOf.get(l.to) === l.from || map.parentOf.get(l.from) === l.to })
	}

	// Territories: what grows from the middle, going down past any node with one branch only.
	let trunk = start
	while (kids.get(trunk)?.length === 1) {
		trunk = kids.get(trunk)![0]!
		if (!kids.has(trunk)) break
		map.territoryOf.set(trunk, null)
	}
	const branches = kids.get(trunk) ?? kids.get(start) ?? []
	const shades = new Map<number, number>()
	for (const id of order.slice(1)) {
		if (map.territoryOf.has(id) && !branches.includes(id)) continue
		const above = map.territoryOf.get(map.parentOf.get(id)!) ?? null
		const branch = branches.indexOf(id)
		if (branch < 0 && !input.roots?.has(id)) {
			map.territoryOf.set(id, above)
			continue
		}
		const of = branch < 0 ? (above?.branch ?? 0) : branch
		const shade = shades.get(of) ?? 0
		shades.set(of, shade + 1)
		const territory: Territory = { id, branch: of, shade, cells: [] }
		map.territories.push(territory)
		map.territoryOf.set(id, territory)
	}

	// Paths, each step once however many lines run along it, and what they and the nodes stand on.
	const below = new Map<string, number>()
	for (const id of [...order].reverse()) below.set(id, 1 + (kids.get(id) ?? []).reduce((n, k) => n + below.get(k)!, 0))
	const roads = new Map<string, Road & { by: Map<Territory | null, number> }>()
	const claims = new Map<number, { cell: Cell; by: Map<Territory | null, number> }>()
	const claim = (p: Point, territory: Territory | null, weight: number) => {
		const h = hexAt(p, middle, cell)
		if (h.off > cell * OFF_GRID) return
		const key = cellKey(h.q, h.r)
		let c = claims.get(key)
		if (!c) claims.set(key, (c = { cell: { q: h.q, r: h.r, x: h.x, y: h.y, territory: null }, by: new Map() }))
		c.by.set(territory, (c.by.get(territory) ?? 0) + weight)
	}
	for (const id of order.slice(1)) {
		const territory = map.territoryOf.get(id) ?? null
		claim(nodes.get(id)!, territory, 1e6)
		const path = wayTo.get(id)
		if (!path) continue
		const weight = below.get(id)!
		for (const p of path.slice(1, -1)) claim(p, territory, weight)
		map.roadsTo.set(
			id,
			path.slice(1).map((b, i) => {
				const a = path[i]!
				const key = pair(spot(a), spot(b))
				let road = roads.get(key)
				if (!road) roads.set(key, (road = { a, b, territory, weight: 0, by: new Map() }))
				road.weight += weight
				road.by.set(territory, (road.by.get(territory) ?? 0) + weight)
				return road
			})
		)
	}
	// One that several branches share belongs to none of them.
	const owner = (by: ReadonlyMap<Territory | null, number>): Territory | null => {
		if (new Set([...by.keys()].map((t) => t?.branch)).size > 2) return null
		return [...by].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
	}
	for (const road of roads.values()) {
		road.territory = owner(road.by)
		map.roads.push(road)
	}
	for (const [key, { cell: c, by }] of claims) {
		c.territory = [...by.values()].some((w) => w >= 1e6) ? [...by].reduce((a, b) => (b[1] > a[1] ? b : a))[0] : owner(by)
		map.cells.set(key, c)
	}
	fillIn(map, middle)
	for (const c of map.cells.values()) c.territory?.cells.push(c)
	return map
}

const pair = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`)
const spot = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`

/** The ground round the middle, and the holes the maze left: an empty hexagon with land on most of its sides joins it. */
function fillIn(map: HexMap, middle: Point): void {
	const { cells, cell } = map
	if (!cells.size) return
	const place = (q: number, r: number): Cell => ({ q, r, x: middle.x + map.radius * 1.5 * q, y: middle.y + cell * (r + q / 2), territory: null })
	const inner = Math.min(...[...cells.values()].map((c) => distance(c, middle)))
	const span = Math.ceil(inner / (map.radius * 1.5))
	for (let q = -span; q <= span; q++) {
		for (let r = -2 * span; r <= 2 * span; r++) {
			const c = place(q, r)
			if (!cells.has(cellKey(q, r)) && distance(c, middle) < inner - 1) cells.set(cellKey(q, r), c)
		}
	}
	for (let pass = 0; pass < 3; pass++) {
		const found: Cell[] = []
		const tried = new Set<number>()
		for (const c of cells.values()) {
			for (const [dq, dr] of SIDES) {
				const [q, r] = [c.q + dq, c.r + dr]
				const key = cellKey(q, r)
				if (cells.has(key) || tried.has(key)) continue
				tried.add(key)
				const round = neighbours({ q, r }).flatMap((k) => cells.get(k) ?? [])
				if (round.length < 4) continue
				const count = new Map<Territory | null, number>()
				for (const n of round) count.set(n.territory, (count.get(n.territory) ?? 0) + 1)
				found.push({ ...place(q, r), territory: [...count].reduce((a, b) => (b[1] > a[1] ? b : a))[0] })
			}
		}
		if (!found.length) break
		for (const c of found) cells.set(cellKey(c.q, c.r), c)
	}
}
