import { titleCase } from '@lifeboard/node-kit'
import { computed, getArrowWaypoints, type Computed, type Editor, type TLArrowBinding, type TLArrowShape, type TLShape } from '@lifeboard/canvas'
import { ENTRY_TYPE, isDraft, isTree, MASTERY, SKILL_TYPE, TREE_TYPE, type EntryShape, type SkillShape } from '../board'
import { skillLook, type SkillLook } from '../skill/look'
import { lookOf } from '../sources'
import { getLayoutConfig } from '../tree/layoutConfig'
import { SKILL_EDGE_META } from '../tree/ops'
import { boardTrees, treeGraph, viewStart } from '../views'
import { hexMap, type HexInput, type HexMap, type Point } from './hexMap'

/** What the hexagon view draws, read off a board: a map for each tree on it, and how each node looks. */

export interface HexNode {
	id: string
	/** The shape's middle, on the page. */
	at: Point
	/** Across, as laid out. */
	size: number
	kind: 'skill' | 'pillar' | 'test' | 'entry' | 'work'
	theory: boolean
	look: Pick<SkillLook, 'state' | 'fraction' | 'level' | 'tier' | 'faded' | 'passes' | 'done' | 'aside' | 'draft'>
	picture: boolean
}

export interface HexTree {
	map: HexMap
	nodes: HexNode[]
	nameOf: (id: string) => string
}

type Held = { skill: SkillShape } | { entry: EntryShape }

const maps = new WeakMap<Editor, Computed<{ map: HexMap; shapes: Map<string, Held> }[]>>()
const trees = new WeakMap<Editor, Computed<HexTree[]>>()

/**
 * The maps of the trees on this page. Follows the tree's own shapes and lines alone, so moving a note
 * on the board doesn't work a thousand hexagons out again.
 */
function hexMaps(editor: Editor) {
	let out = maps.get(editor)
	if (out) return out
	const of = (type: string) => editor.store.query.records('shape', () => ({ type: { eq: type as TLShape['type'] } }), `hexagons ${type}`)
	const [skills, entries, headers, arrows] = [of(SKILL_TYPE), of(ENTRY_TYPE), of(TREE_TYPE), of('arrow')]
	out = computed('lifeboard:hex-maps', () => {
		const page = editor.getCurrentPageId()
		const here = (s: TLShape) => editor.getAncestorPageId(s) === page
		const shapes = new Map<string, Held>()
		const keyOf = new Map<string, string>()
		const nodes = new Map<string, Point>()
		const middle = (s: TLShape): Point => {
			const { x, y } = editor.getShapePageBounds(s.id)?.center ?? s
			return { x, y }
		}
		// By shape id: an entry can have the same id as the skill it is under.
		for (const s of skills.get().filter(here) as SkillShape[]) {
			shapes.set(s.id, { skill: s })
			if (s.props.nodeId) keyOf.set(s.props.nodeId, s.id)
			nodes.set(s.id, middle(s))
		}
		for (const s of entries.get().filter(here) as EntryShape[]) {
			shapes.set(s.id, { entry: s })
			nodes.set(s.id, middle(s))
		}
		const lines: { from: string; to: string; path: Point[] }[] = []
		const graph = treeGraph(boardTrees(editor))
		const inOrder = new Set([...[...graph.nodes.keys()].flatMap((id) => keyOf.get(id) ?? []), ...nodes.keys()])
		for (const arrow of arrows.get()) {
			if (!arrow.meta[SKILL_EDGE_META] || !here(arrow)) continue
			const ends = editor.getBindingsFromShape<TLArrowBinding>(arrow, 'arrow')
			const [from, to] = (['start', 'end'] as const).map((t) => ends.find((b) => b.props.terminal === t)?.toId as string | undefined)
			if (!from || !to || !nodes.has(from) || !nodes.has(to)) continue
			const toPage = editor.getShapePageTransform(arrow.id)
			lines.push({ from, to, path: [nodes.get(from)!, ...getArrowWaypoints(arrow as TLArrowShape).map((p) => toPage.applyToPoint(p)), nodes.get(to)!] })
		}
		const both = (e: { from: string; to: string }) => {
			const [from, to] = [keyOf.get(e.from), keyOf.get(e.to)]
			return from && to ? [{ from, to }] : []
		}
		const loose = graph.loose.flatMap(both)
		const roots = new Set(graph.mounts.flatMap((m) => keyOf.get(m.to) ?? []))
		const starts = headers
			.get()
			.filter(here)
			.flatMap((h) => (isTree(h) ? (keyOf.get(viewStart(graph, h.props)) ?? []) : []))
		return together([...inOrder], [...lines, ...loose]).map((group) => {
			const own = new Set(group)
			const ids = [...inOrder].filter((id) => own.has(id))
			const skillOf = (id: string) => {
				const held = shapes.get(id)!
				return 'skill' in held ? held.skill : null
			}
			const into = new Set([...lines, ...loose].map((e) => e.to))
			const start =
				starts.find((id) => own.has(id)) ??
				ids.find((id) => skillOf(id)?.props.kind === MASTERY) ??
				ids.find((id) => skillOf(id)?.props.kind === 'root') ??
				ids.find((id) => !into.has(id)) ??
				ids[0]!
			const input: HexInput = {
				start,
				nodes: new Map(ids.map((id) => [id, nodes.get(id)!])),
				lines: lines.filter((l) => own.has(l.from)),
				loose: loose.filter((l) => own.has(l.from)),
				roots,
				cell: getLayoutConfig().mazeCell,
			}
			return { map: hexMap(input), shapes: new Map(ids.map((id) => [id, shapes.get(id)!])) }
		})
	})
	maps.set(editor, out)
	return out
}

export function hexTrees(editor: Editor): HexTree[] {
	let out = trees.get(editor)
	if (!out) {
		out = computed('lifeboard:hex-trees', () =>
			hexMaps(editor)
				.get()
				.map(({ map, shapes }) => ({
					map,
					nodes: [...shapes].map(([id, held]) => nodeOf(editor, id, held, map.nodes.get(id)!)),
					nameOf: (id: string) => {
						const held = shapes.get(id)
						return !held ? '' : 'skill' in held ? titleCase(held.skill.props.name) : (lookOf(held.entry.props.itemId)?.title ?? '')
					},
				}))
		)
		trees.set(editor, out)
	}
	return out.get()
}

function nodeOf(editor: Editor, id: string, held: Held, at: Point): HexNode {
	if ('skill' in held) {
		const { nodeId, treeId, kind, w, picture } = held.skill.props as SkillShape['props'] & { w: number }
		const look = skillLook(editor, { nodeId, treeId, kind })
		return {
			id,
			at,
			size: w,
			kind: kind === 'pillar' || kind === MASTERY || kind === 'root' ? 'pillar' : kind === 'keystone' ? 'test' : 'skill',
			theory: kind === 'theory',
			look: { ...look, draft: look.draft || isDraft(held.skill) },
			picture: !!picture,
		}
	}
	const { itemId, variant } = held.entry.props
	const item = lookOf(itemId)
	const fraction = item?.progress ? (item.progress.total ? item.progress.done / item.progress.total : 0) : item?.done ? 1 : 0
	return {
		id,
		at,
		size: (held.entry.props as unknown as { w: number }).w,
		kind: variant === 'work' ? 'work' : 'entry',
		theory: false,
		look: { state: item?.done ? 'unlocked' : 'available', fraction, level: 0, tier: 0, faded: 0, passes: null, done: false, aside: false, draft: !!item?.draft },
		picture: false,
	}
}

/** The nodes in groups joined by lines: each tree on the board. */
function together(ids: readonly string[], lines: readonly { from: string; to: string }[]): string[][] {
	const next = new Map<string, string[]>(ids.map((id) => [id, []]))
	for (const l of lines) {
		next.get(l.from)?.push(l.to)
		next.get(l.to)?.push(l.from)
	}
	const seen = new Set<string>()
	return ids.flatMap((id) => {
		if (seen.has(id)) return []
		seen.add(id)
		const group = [id]
		for (let i = 0; i < group.length; i++) {
			for (const n of next.get(group[i]!)!) {
				if (seen.has(n)) continue
				seen.add(n)
				group.push(n)
			}
		}
		return [group]
	})
}
