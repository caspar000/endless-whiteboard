import { colourOf, DARK, LIGHT, mix, type Palette } from './colours'
import { corners, neighbours, type HexMap, type Point, type Road, type Territory } from './hexMap'
import type { PlacedName } from './names'
import { FACE } from './outline'
import type { HexNode, HexTree } from './readBoard'

/**
 * Draws the hexagon view on a canvas under the board: the ground of each territory, the paths, and
 * the face of every node. Everything alike in look goes into one path, so a tree of a thousand nodes
 * is a few hundred strokes to draw at each step of a zoom.
 *
 * Three distances, as on a map. Far off, a node is a dot of its territory's colour and territories
 * wear their names (HexNames.tsx). Nearer, a node shows a sign for how it stands. Close up, the ground
 * pales, and nodes wear their own names (HexSkill.tsx).
 */

/** Closer than this, nodes show their names; further off than `FAR`, only that they are there. */
export const NEAR = 0.5
export const FAR = 0.2

/** Everything one tree draws that doesn't change with the zoom. */
export interface HexScene {
	palette: Palette
	grounds: { colour: string; land: Path2D; seams: Path2D }[]
	/** Between territories, and between the shades of one branch. */
	borders: { branch: Path2D; shade: Path2D }
	/** By colour and width; `lit` where the way has been travelled. */
	roads: { colour: string; size: RoadSize; lit: boolean; path: Path2D }[]
	extra: Path2D
	far: Mark[]
	near: Mark[]
	signs: Mark[]
}

type RoadSize = 'twig' | 'trunk' | 'main'
interface Mark {
	colour: string
	/** A line this wide; a fill without it. */
	width?: number
	dash?: number
	path: Path2D
}

/** Straight from node to node, for the lines without a corridor that `which` picks. */
export function straight(map: HexMap, which: (line: HexMap['extra'][number]) => boolean): Path2D {
	const path = new Path2D()
	for (const line of map.extra) {
		if (!which(line)) continue
		const [a, b] = [map.nodes.get(line.from)!, map.nodes.get(line.to)!]
		path.moveTo(a.x, a.y)
		path.lineTo(b.x, b.y)
	}
	return path
}

export function buildScene({ map, nodes }: HexTree, dark: boolean): HexScene {
	const palette = dark ? DARK : LIGHT
	const { paper, ink } = palette
	const tint = (c: string, t: number) => mix(c, paper, t)
	const deep = (c: string, t: number) => mix(c, ink, t)

	const lands = new Map<Territory | null, { colour: string; land: Path2D; seams: Path2D }>()
	const borders = { branch: new Path2D(), shade: new Path2D() }
	for (const cell of map.cells.values()) {
		const own = cell.territory
		let land = lands.get(own)
		if (!land) lands.set(own, (land = { colour: colourOf(own), land: new Path2D(), seams: new Path2D() }))
		// A hair over its edge, or the paper shows between two of one colour.
		outline(land.land, corners(cell.x, cell.y, map.radius + 0.8))
		const around = corners(cell.x, cell.y, map.radius)
		neighbours(cell).forEach((key, side) => {
			const other = map.cells.get(key)
			const path = !other || other.territory?.branch !== own?.branch ? borders.branch : other.territory !== own ? borders.shade : land.seams
			path.moveTo(around[side]!.x, around[side]!.y)
			path.lineTo(around[(side + 1) % 6]!.x, around[(side + 1) % 6]!.y)
		})
	}

	const lit = litRoads(map, nodes)
	const roads = new Map<string, HexScene['roads'][number]>()
	for (const road of map.roads) {
		const size: RoadSize = road.weight >= 14 ? 'main' : road.weight >= 4 ? 'trunk' : 'twig'
		const colour = colourOf(road.territory)
		const key = `${colour}${size}${lit.has(road)}`
		let line = roads.get(key)
		if (!line) roads.set(key, (line = { colour, size, lit: lit.has(road), path: new Path2D() }))
		line.path.moveTo(road.a.x, road.a.y)
		line.path.lineTo(road.b.x, road.b.y)
	}
	const extra = straight(map, (e) => e.only)

	const far = new Marks()
	const near = new Marks()
	const signs = new Marks()
	for (const node of nodes) {
		const { x, y } = node.at
		const { look, kind } = node
		// Not one of the skills picked out: its colour all but goes.
		const hue = mix(colourOf(map.territoryOf.get(node.id) ?? null), paper, look.aside ? 0.8 : 0)
		const middle = node.id === map.start
		const taken = look.state === 'unlocked'
		const open = look.state === 'available'
		const test = kind === 'test'
		const small = kind === 'entry' || kind === 'work'
		const r = middle ? Math.max(node.size / 2, map.radius * 0.76) : Math.min(node.size * FACE, map.radius * 0.92) * (kind === 'work' ? 0.82 : 1)
		const hex = (by: number) => corners(x, y, r + by, test)
		const line = (c: string, t: number) => (look.aside ? tint(c, 0.3) : deep(c, t))

		if (middle) {
			for (const set of [far, near]) {
				set.fill(0, paper, hex(set === far ? 20 : 12))
				set.fill(1, look.aside ? tint(ink, 0.7) : ink, hex(0))
				if (look.fraction > 0) set.line(2, colourOf(null), 8, along(hex(-14), 0, look.fraction))
			}
			signs.line(3, paper, r * 0.1, [...corners(x, y, r * 0.42), corners(x, y, r * 0.42)[0]!])
			continue
		}

		// Far off.
		if (small) far.fill(1, taken ? deep(hue, 0.3) : tint(hue, 0.6), hex(-18))
		else if (test) {
			far.fill(0, line(hue, 0.6), corners(x, y, r + 20, true))
			far.fill(1, taken ? hue : paper, corners(x, y, r - 8, true))
		} else if (kind === 'pillar') far.fill(1, line(hue, palette.area), corners(x, y, map.radius * 0.92))
		else if (open) {
			far.fill(0, line(hue, 0.66), corners(x, y, map.radius * 0.92))
			far.fill(1, paper, corners(x, y, map.radius * 0.66))
		} else far.fill(1, taken ? line(hue, 0.42 * (1 - look.faded / 5)) : tint(hue, 0.72), corners(x, y, r * 0.88))

		// Nearer, and close up.
		const drawnBy = look.draft ? 9 : 0
		if (kind === 'pillar') {
			near.fill(1, line(hue, palette.area), hex(0))
			if (look.fraction > 0) near.line(2, tint(hue, 0.15), 7, along(hex(-11), 0, look.fraction))
		} else if (test) {
			near.fill(1, taken ? tint(hue, 0.3) : open ? paper : tint(hue, 0.8), hex(0))
			near.line(2, line(hue, 0.62), 4, ring(hex(0)))
			near.line(2, line(hue, 0.62), 2, ring(hex(-11)))
		} else if (small) {
			// What to study for a skill: there to find, but quieter than any skill.
			near.fill(1, tint(hue, taken ? 0.36 : 0.76), hex(0))
			if (look.fraction > 0 && !taken) near.line(2, line(hue, 0.4), 4, along(hex(-3), 0, look.fraction))
			else near.line(2, taken ? line(hue, 0.4) : tint(hue, 0.35), 2, ring(hex(-1)), drawnBy)
		} else if (look.state === 'locked') {
			near.fill(1, tint(hue, palette.locked), hex(0))
			if (look.draft) near.line(2, tint(hue, 0.2), 2.5, ring(hex(-3)), drawnBy)
		} else if (open) {
			// What can be worked on now carries the most colour.
			near.fill(0, hue, hex(8))
			near.fill(1, paper, hex(-7))
			if (look.passes) {
				const { have, need } = look.passes
				if (have > 0) near.line(3, line(hue, 0.62), 9, along(hex(0), 0, Math.min(1, have / need)))
				// Notched, so the passes left can be counted on the edge.
				if (have > 0) for (let i = 0; i < need; i++) near.line(4, paper, 12, along(hex(0), Math.max(0, i / need - 0.006), i / need + 0.006))
			} else if (look.fraction > 0) near.line(3, line(hue, 0.62), 8, along(hex(1), 0, look.fraction))
			else near.line(2, line(hue, 0.3), 2, ring(hex(8)), drawnBy)
		} else {
			// Unlocked: full of colour, which drains from the top as it fades.
			const fresh = 1 - look.faded / 4
			near.fill(1, tint(hue, 0.66), hex(0))
			near.fill(2, tint(hue, 0.3), level(hex(0), Math.max(0.12, fresh)))
			const gold = look.done ? GOLD : null
			near.line(3, look.level === 2 ? line(ink, 0) : (gold ?? line(hue, 0.5)), look.level === 2 || gold ? 6 : 3, ring(hex(0)), drawnBy)
			if (look.level > 0) near.line(3, line(hue, 0.62), 2.5, ring(hex(-11)))
			else if (look.tier > 0) near.line(3, TIER[look.tier - 1]!, 5, ring(hex(-11)))
			else if (look.fraction > 0 && look.fraction < 1) near.line(3, line(hue, 0.62), 4, along(hex(-10), 0, look.fraction))
		}
		if (node.picture || (small && !taken)) continue

		// The sign in its middle, until its name comes in.
		const sign: Sign = SIGNS[kind === 'pillar' ? 'dot' : test ? 'flag' : node.theory ? 'book' : look.level === 2 ? 'star' : taken ? 'check' : open ? 'ring' : 'lock']
		const colour = kind === 'pillar' ? paper : look.state === 'locked' ? mix(ink, tint(hue, 0.8), 0.3) : line(ink, 0)
		if (open && look.passes && !node.theory) {
			const { have, need } = look.passes
			const step = Math.min(26, 90 / need)
			for (let i = 0; i < need; i++) {
				const dot = `M${x + (i - (need - 1) / 2) * step - 9} ${y}a9 9 0 1 0 18 0a9 9 0 1 0 -18 0`
				if (i < have) signs.fill(3, colour, dot)
				else signs.line(3, colour, 4, dot)
			}
			continue
		}
		const at = new DOMMatrix().translate(x, y).scale((sign.size ?? 3.4) * (small ? 0.7 : 1)).translate(-10, -10)
		if (sign.fill) signs.fill(3, colour, sign.fill, at)
		if (sign.line) signs.line(3, colour, 7, sign.line, 0, at)
	}
	return { palette, grounds: [...lands.values()], borders, roads: [...roads.values()].sort((a, b) => Number(a.lit) - Number(b.lit)), extra, far: far.all(), near: near.all(), signs: signs.all() }
}

const GOLD = '#d9a520'
const TIER = ['#c08a5a', '#9aa6b2', GOLD]

interface Sign {
	fill?: string
	line?: string
	size?: number
}
/** Drawn 20 across, about 10, 10. */
const SIGNS = {
	lock: { fill: 'M4.500 9h11v8h-11z', line: 'M7 9V6.200a3 3 0 0 1 6 0V9', size: 2.6 },
	check: { line: 'M4 10.500l4.200 4.200L16 5.800' },
	star: { fill: 'M10 1.600l2.500 5.400 5.900.700-4.400 4 1.200 5.800L10 14.600l-5.200 2.900 1.200-5.800-4.400-4 5.900-.700z' },
	flag: { line: 'M5 2v16M5 3h11l-3 3.800 3 3.700H5' },
	book: { line: 'M1.800 4.200c2.900-1.400 5.600-1.300 8.200.500 2.600-1.800 5.300-1.900 8.200-.500v11.600c-2.900-1.300-5.600-1.200-8.200.500-2.600-1.700-5.300-1.800-8.200-.500zM10 4.700v11.600' },
	ring: { line: 'M5 10a5 5 0 1 0 10 0a5 5 0 1 0 -10 0' },
	dot: { fill: 'M4 10a6 6 0 1 0 12 0a6 6 0 1 0 -12 0' },
} satisfies Record<string, Sign>

/** Paths of one look, gathered: lower layers first. */
class Marks {
	private readonly marks = new Map<string, Mark & { layer: number }>()

	fill(layer: number, colour: string, shape: readonly Point[] | string, at?: DOMMatrix): void {
		this.add(this.mark(layer, colour), shape, true, at)
	}

	line(layer: number, colour: string, width: number, shape: readonly Point[] | string, dash = 0, at?: DOMMatrix): void {
		this.add(this.mark(layer, colour, width, dash), shape, false, at)
	}

	private mark(layer: number, colour: string, width?: number, dash = 0): Path2D {
		const key = `${layer} ${colour} ${width ?? ''} ${dash}`
		let mark = this.marks.get(key)
		if (!mark) this.marks.set(key, (mark = { layer, colour, width, dash, path: new Path2D() }))
		return mark.path
	}

	private add(path: Path2D, shape: readonly Point[] | string, closed: boolean, at?: DOMMatrix): void {
		if (typeof shape === 'string') return path.addPath(new Path2D(shape), at)
		shape.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
		if (closed) path.closePath()
	}

	all(): Mark[] {
		return [...this.marks.values()].sort((a, b) => a.layer - b.layer)
	}
}

function outline(path: Path2D, points: readonly Point[]): void {
	points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
	path.closePath()
}

const ring = (points: readonly Point[]): Point[] => [...points, points[0]!, points[1]!]

/** The part of a hexagon's edge from one share of the way round to another, clockwise from the middle of its top. */
export function along(points: readonly Point[], from: number, to: number): Point[] {
	// Corner 0 is the right one, going clockwise: the top's middle is between the fourth and the fifth.
	const top = { x: (points[4]!.x + points[5]!.x) / 2, y: (points[4]!.y + points[5]!.y) / 2 }
	const stops = [top, points[5]!, ...points.slice(0, 5), top]
	const lengths = stops.slice(1).map((p, i) => Math.hypot(p.x - stops[i]!.x, p.y - stops[i]!.y))
	const whole = lengths.reduce((a, b) => a + b, 0)
	const out: Point[] = []
	let gone = 0
	lengths.forEach((length, i) => {
		const [start, end] = [gone / whole, (gone + length) / whole]
		gone += length
		if (end <= from || start >= to) return
		const at = (share: number) => {
			const t = (share - start) / (end - start)
			return { x: stops[i]!.x + (stops[i + 1]!.x - stops[i]!.x) * t, y: stops[i]!.y + (stops[i + 1]!.y - stops[i]!.y) * t }
		}
		if (!out.length) out.push(at(Math.max(from, start)))
		out.push(at(Math.min(to, end)))
	})
	return out
}

/** A hexagon filled from the bottom up to this share of its height. */
export function level(points: readonly Point[], share: number): Point[] {
	const [low, high] = [Math.max(...points.map((p) => p.y)), Math.min(...points.map((p) => p.y))]
	const line = low - (low - high) * share
	return points.flatMap((p, i) => {
		const next = points[(i + 1) % points.length]!
		const kept = p.y >= line - 1e-6 ? [p] : []
		if (p.y >= line === next.y >= line || p.y === next.y) return kept
		const t = (line - p.y) / (next.y - p.y)
		return [...kept, { x: p.x + (next.x - p.x) * t, y: line }]
	})
}

/** The steps between the middle and every node that is open or unlocked. */
function litRoads(map: HexMap, nodes: readonly HexNode[]): Set<Road> {
	const out = new Set<Road>()
	const walked = new Set<string>()
	for (const node of nodes) {
		if (node.look.state === 'locked' || node.look.aside || node.kind === 'pillar' || node.kind === 'entry' || node.kind === 'work') continue
		for (let id: string | undefined = node.id; id && !walked.has(id); id = map.parentOf.get(id)) {
			walked.add(id)
			for (const road of map.roadsTo.get(id) ?? []) out.add(road)
		}
	}
	return out
}

/** Every step from a node back to the middle, for the way to a selected one. */
export function wayTo(map: HexMap, id: string): Path2D {
	const path = new Path2D()
	for (let at: string | undefined = id; at; at = map.parentOf.get(at)) {
		for (const { a, b } of map.roadsTo.get(at) ?? []) {
			path.moveTo(a.x, a.y)
			path.lineTo(b.x, b.y)
		}
	}
	return path
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (from: number, to: number, v: number) => {
	const t = Math.max(0, Math.min(1, (v - from) / (to - from)))
	return t * t * (3 - 2 * t)
}

/** Draws a scene on a canvas already set to page coordinates. `picked` belongs to the selected node: its way to the middle, and its other lines. */
export function drawScene(g: CanvasRenderingContext2D, scene: HexScene, zoom: number, picked: { way: Path2D; extra: Path2D } | null): void {
	const { paper, ink } = scene.palette
	const close = smooth(0.42, 0.72, zoom)
	const far = zoom < FAR
	g.lineCap = g.lineJoin = 'round'

	for (const { colour, land, seams } of scene.grounds) {
		g.fillStyle = mix(mix(colour, paper, scene.palette.ground), mix(colour, paper, 0.84), close)
		g.fill(land)
		if (!far && close < 1) {
			g.globalAlpha = 0.4 * (1 - close)
			g.strokeStyle = paper
			g.lineWidth = 2.5
			g.stroke(seams)
			g.globalAlpha = 1
		}
	}
	// Territories stand a little apart, the board showing between them; close up a thin line parts them.
	const edge = (path: Path2D, gap: number, thin: number) => {
		if (close < 1) {
			g.globalCompositeOperation = 'destination-out'
			g.globalAlpha = 1 - close
			g.lineWidth = gap
			g.stroke(path)
			g.globalCompositeOperation = 'source-over'
		}
		if (close > 0) {
			g.globalAlpha = close
			g.strokeStyle = mix(paper, ink, 0.34)
			g.lineWidth = thin / zoom
			g.stroke(path)
		}
		g.globalAlpha = 1
	}
	edge(scene.borders.shade, Math.max(8, 1.4 / zoom), 0.8)
	edge(scene.borders.branch, Math.max(14, 2.6 / zoom), 1.4)

	const widths: Record<RoadSize, number> = { twig: lerp(Math.max(20, 1.8 / zoom), 14, close), trunk: lerp(Math.max(28, 2.6 / zoom), 18, close), main: lerp(Math.max(38, 3.8 / zoom), 24, close) }
	for (const { colour, size, lit, path } of scene.roads) {
		g.strokeStyle = lit ? mix(mix(colour, ink, 0.46), mix(colour, ink, 0.12), close) : mix(mix(colour, ink, size === 'twig' ? 0.1 : 0.22), mix(colour, paper, 0.4), close)
		g.lineWidth = widths[size]
		g.stroke(path)
	}
	g.strokeStyle = mix(paper, ink, 0.45)
	g.globalAlpha = 0.5
	g.lineWidth = Math.max(4, 1 / zoom)
	g.setLineDash([14, 22])
	g.stroke(scene.extra)
	if (picked) {
		g.globalAlpha = 1
		g.stroke(picked.extra)
	}
	g.setLineDash([])
	g.globalAlpha = 1
	if (picked) {
		g.strokeStyle = paper
		g.lineWidth = lerp(Math.max(60, 7 / zoom), 34, close)
		g.stroke(picked.way)
		g.strokeStyle = ink
		g.lineWidth = lerp(Math.max(34, 4 / zoom), 18, close)
		g.stroke(picked.way)
	}
	const marks = (list: readonly Mark[]) => {
		for (const { colour, width, dash, path } of list) {
			if (width === undefined) {
				g.fillStyle = colour
				g.fill(path)
				continue
			}
			g.strokeStyle = colour
			g.lineWidth = Math.max(width, 0.8 / zoom)
			if (dash) g.setLineDash([dash * 1.4, dash])
			g.stroke(path)
			if (dash) g.setLineDash([])
		}
	}
	g.lineCap = 'butt'
	g.lineJoin = 'miter'
	marks(far ? scene.far : scene.near)
	g.lineCap = g.lineJoin = 'round'
	if (!far && zoom < NEAR) marks(scene.signs)
}

/** The names of the territories, gone by the time nodes wear their own. */
export function drawNames(g: CanvasRenderingContext2D, names: readonly PlacedName[], zoom: number, dark: boolean, font: string): void {
	const palette = dark ? DARK : LIGHT
	g.globalAlpha = 1 - smooth(0.24, 0.36, zoom)
	if (g.globalAlpha <= 0) return
	g.textAlign = 'center'
	g.textBaseline = 'middle'
	g.lineJoin = 'round'
	for (const { territory, lines, size: fits, x, y } of names) {
		// As large as its land takes, no larger than a heading, and never too small to read.
		const size = Math.max(Math.min(fits, 27 / zoom), 11.5 / zoom)
		g.font = nameFont(size, font)
		g.lineWidth = size * 0.2
		g.strokeStyle = mix(colourOf(territory), palette.paper, 0.55)
		g.fillStyle = palette.ink
		const at = (i: number) => y + (i - (lines.length - 1) / 2) * size * 0.95
		lines.forEach((line, i) => g.strokeText(line, x, at(i)))
		lines.forEach((line, i) => g.fillText(line, x, at(i)))
	}
	g.globalAlpha = 1
}

export const nameFont = (size: number, font: string) => `750 ${size}px ${font}`
