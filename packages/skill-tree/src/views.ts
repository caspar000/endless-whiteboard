import type { Editor } from '@lifeboard/canvas'
import { isDraft, isSkill, isTree, type SkillShape, type TreeShape } from './board'
import type { GraphEdge } from './tree/layout'
import { prerequisitesOf } from './tree/prerequisites'
import { getTreeDefs, mountsOf, type NodeDef, type TreeDef, type TreeDefs, type TreeMeta } from './treeDefs'

/**
 * Every tree in the vault as one graph, and what a view of it reaches (docs/skill-tree-plan.md,
 * "Views"). A tree header on a board is a view: it shows its root and everything that grows from it,
 * which takes in other trees mounted on any node it reaches. A view of Mastery shows every pillar and
 * every tree on them; a view of one pillar shows that pillar's trees; a view of one node, its branch.
 */
export interface TreeGraph {
	/** Every node, with the tree it belongs to. */
	nodes: ReadonlyMap<string, { treeId: string; def: NodeDef }>
	/**
	 * Prerequisite edges, drawn as arrows, and a path's (`after`), drawn the same. Usually inside a
	 * tree; one from another tree's node makes the node shared between the two
	 * (docs/skill-tree-layout-plan.md, "Sharing").
	 */
	prerequisites: GraphEdge[]
	/** From a mount node to the root of a tree mounted on it, drawn as arrows. */
	mounts: (GraphEdge & { treeId: string })[]
	/** From a tree's root to its nodes with no prerequisites (method nodes, say): undrawn, for layout and reach. */
	loose: GraphEdge[]
	/** Each tree's root node. */
	rootOf: ReadonlyMap<string, string>
}

/**
 * What a node grows from: its prerequisites, and the node before it on a path (`after`), which is
 * drawn and laid out the same way but asks nothing.
 */
export const parentsOf = (node: Pick<NodeDef, 'requires' | 'after'>): string[] => {
	const pre = prerequisitesOf(node.requires)
	return node.after && !pre.includes(node.after) ? [...pre, node.after] : pre
}

/** A tree's root: its node of kind root (or mastery), else its first node without prerequisites, else its first node. */
export function rootOfTree(nodes: readonly Pick<NodeDef, 'nodeId' | 'kind' | 'requires' | 'after'>[]): string {
	const ids = new Set(nodes.map((n) => n.nodeId))
	const loose = nodes.filter((n) => !parentsOf(n).some((p) => ids.has(p)))
	return (nodes.find((n) => n.kind === 'root' || n.kind === 'mastery') ?? loose[0] ?? nodes[0])?.nodeId ?? ''
}

/**
 * Graphs already built, by the trees they were built from. The vault's trees are one atom value until
 * they change, and a board with a big tree asks for its graph from every node and every line: built
 * afresh each time, that was the largest part of opening one. Callers only read a graph.
 */
const graphs = new WeakMap<TreeDefs, TreeGraph>()

export function treeGraph(trees: TreeDefs): TreeGraph {
	let graph = graphs.get(trees)
	if (!graph) graphs.set(trees, (graph = buildGraph(trees)))
	return graph
}

function buildGraph(trees: TreeDefs): TreeGraph {
	const nodes = new Map<string, { treeId: string; def: NodeDef }>()
	const prerequisites: GraphEdge[] = []
	const loose: GraphEdge[] = []
	const rootOf = new Map<string, string>()
	for (const tree of Object.values(trees)) {
		const root = rootOfTree(tree.nodes)
		if (root) rootOf.set(tree.treeId, root)
		for (const node of tree.nodes) nodes.set(node.nodeId, { treeId: tree.treeId, def: node })
	}
	// Then the edges, now that a prerequisite in another tree can be found too.
	for (const tree of Object.values(trees)) {
		const root = rootOf.get(tree.treeId)
		for (const node of tree.nodes) {
			const pre = parentsOf(node).filter((p) => nodes.has(p) && p !== node.nodeId)
			for (const from of pre) prerequisites.push({ from, to: node.nodeId })
			if (!pre.length && node.nodeId !== root && root) loose.push({ from: root, to: node.nodeId })
		}
	}
	const mounts = Object.values(trees).flatMap((tree) => {
		const root = rootOf.get(tree.treeId)
		// A tree can't hang from itself; a mount on a missing node is ignored until the node exists.
		return tree.mounts.flatMap((mount) => {
			const at = nodes.get(mount)
			return root && at && at.treeId !== tree.treeId ? [{ from: mount, to: root, treeId: tree.treeId }] : []
		})
	})
	return { nodes, prerequisites, mounts, loose, rootOf }
}

/** Every node a view starting at `start` shows: it, and everything reachable through any edge. */
export function reachFrom(graph: TreeGraph, start: string): Set<string> {
	const out = edgesFrom(graph)
	const seen = new Set<string>()
	if (!graph.nodes.has(start)) return seen
	const queue = [start]
	seen.add(start)
	for (let i = 0; i < queue.length; i++) {
		for (const next of out.get(queue[i]!) ?? []) {
			if (seen.has(next)) continue
			seen.add(next)
			queue.push(next)
		}
	}
	return seen
}

const outgoing = new WeakMap<TreeGraph, Map<string, string[]>>()

/** Each node's outgoing edges, once per graph. */
function edgesFrom(graph: TreeGraph): Map<string, string[]> {
	let out = outgoing.get(graph)
	if (!out) {
		out = new Map()
		for (const e of [...graph.prerequisites, ...graph.mounts, ...graph.loose]) {
			const list = out.get(e.from)
			if (list) list.push(e.to)
			else out.set(e.from, [e.to])
		}
		outgoing.set(graph, out)
	}
	return out
}

/** Where a header's view starts: its chosen root, else its tree's root. */
export function viewStart(graph: TreeGraph, header: Pick<TreeShape['props'], 'treeId' | 'root'>): string {
	return header.root && graph.nodes.has(header.root) ? header.root : (graph.rootOf.get(header.treeId) ?? '')
}

/**
 * The vault's trees as this board sees them: with its draft nodes (an import not yet confirmed)
 * added, so a draft can be laid out and evaluated before it joins the vault.
 */
export function boardTrees(editor: Editor): TreeDefs {
	const drafts = editor.getCurrentPageShapes().filter((s): s is SkillShape => isSkill(s) && isDraft(s) && !!s.props.treeId)
	if (!drafts.length) return getTreeDefs()
	const out: Record<string, TreeDef> = { ...getTreeDefs() }
	for (const shape of drafts) {
		const header = editor.getCurrentPageShapes().find((s): s is TreeShape => isTree(s) && s.props.treeId === shape.props.treeId)
		const tree = out[shape.props.treeId] ?? {
			treeId: shape.props.treeId,
			name: header?.props.name ?? draftTreeMeta(shape).name ?? '',
			goal: header?.props.goal ?? draftTreeMeta(shape).goal ?? '',
			sectors: header?.props.sectors ?? '',
			rings: header?.props.rings ?? '',
			mounts: draftMounts(shape),
			nodes: [],
			removed: [],
			draft: '',
			ticked: {},
			madeFrom: [],
			deleted: false,
		}
		if (tree.nodes.some((n) => n.nodeId === shape.props.nodeId)) continue
		const { nodeId, name, kind, icon, sector, ring, requires } = shape.props
		out[shape.props.treeId] = { ...tree, mounts: tree.mounts.length ? tree.mounts : draftMounts(shape), nodes: [...tree.nodes, { nodeId, name, kind, icon, sector, ring, requires }] }
	}
	return out
}

/**
 * Meta on a draft node carrying its tree's name, goal and mount until the draft is confirmed: a tree
 * mounted on another has no header of its own to carry them.
 */
export const DRAFT_TREE_META = 'lifeboard:skillTreeMeta'

export function draftTreeMeta(shape: SkillShape): Partial<TreeMeta> {
	const raw = shape.meta[DRAFT_TREE_META]
	if (!raw || typeof raw !== 'object') return {}
	const r = raw as Record<string, unknown>
	const out: Partial<TreeMeta> = {}
	for (const key of ['name', 'goal', 'sectors', 'rings'] as const) if (typeof r[key] === 'string') out[key] = r[key] as string
	const mounts = mountsOf(r)
	if (mounts.length) out.mounts = mounts
	return out
}

const draftMounts = (shape: SkillShape) => draftTreeMeta(shape).mounts ?? []

/** What one tree view shows, and what each shown item hangs from. */
/**
 * The most entries and works "Show all" draws. Past this a board would hold more cards than it can
 * lay out or draw (/mu/core with the /mu/ Essential Charts is over 12,000), so such a tree shows its
 * skill nodes only, whatever its view asks for.
 */
export const MAX_SHOWN_ITEMS = 2000

export interface ViewContents {
	/** Which view this is, for remembering where things were: `overview` or `all`. */
	context: string
	/** The node at the middle of the layout. */
	start: string
	skills: Set<string>
	/** Items drawn, by id: what they hang from (a skill node id, or their parent item's id) and how. */
	items: Map<string, { parent: string; variant: 'entry' | 'work' }>
	/** How many items "everything" would have drawn, when that is over MAX_SHOWN_ITEMS and none are; else 0. */
	tooMany: number
}

type ItemLike = { itemId: string; parent: string; children: readonly string[]; tags: readonly string[] }

/**
 * The nodes and items a header shows (docs/skill-tree-plan.md, "Rebuild"). Pure.
 *
 * - **overview**: the skill nodes its view reaches.
 * - **all**: those, every entry tagged to one of them, and every entry's works. A node that stands
 *   for an entry (`item`) has the entry's works hung from it instead, each drawn as an entry is.
 *   Above MAX_SHOWN_ITEMS of those, the overview instead, with `tooMany` saying how many there were.
 *
 * An entry hangs from the first of its tags that the view reaches; an entry tagged to nothing in
 * reach is not in this tree. An entry is the outermost item tagged in reach: one at the top of its
 * list, or one inside items that only group it (a list's sections), which are not drawn.
 */
export function viewContents(
	graph: TreeGraph,
	items: Readonly<Record<string, ItemLike>>,
	header: { treeId: string; root: string; mode: string }
): ViewContents {
	const start = viewStart(graph, header)
	const reach = reachFrom(graph, start)
	// A node that stands for an item (a path's entry) is that item: its works hang from the node.
	const standsFor = new Map<string, string>()
	for (const id of reach) {
		const item = graph.nodes.get(id)?.def.item
		if (item && items[item] && !standsFor.has(item)) standsFor.set(item, id)
	}
	/** Whether an item above this one is drawn, with this one among its works. */
	const drawnAbove = (item: ItemLike): boolean => {
		for (let at = items[item.parent], guard = 0; at && guard < 16; at = items[at.parent], guard++) {
			if (standsFor.has(at.itemId) || at.tags.some((t) => reach.has(t))) return true
		}
		return false
	}
	const attached = new Map<string, string[]>()
	for (const item of Object.values(items)) {
		if (standsFor.has(item.itemId)) continue
		const node = item.tags.find((t) => reach.has(t))
		if (!node || drawnAbove(item)) continue
		attached.set(node, [...(attached.get(node) ?? []), item.itemId])
	}
	const shown = new Map<string, { parent: string; variant: 'entry' | 'work' }>()
	const unfurl = (itemId: string, parent: string, variant: 'entry' | 'work', depthLeft = 16) => {
		const item = items[itemId]
		if (!item || depthLeft < 0) return
		shown.set(itemId, { parent, variant })
		for (const child of item.children) unfurl(child, itemId, 'work', depthLeft - 1)
	}

	if (header.mode === 'all') {
		for (const node of reach) for (const id of attached.get(node) ?? []) unfurl(id, node, 'entry')
		// Each a spoke from the node, as an entry is: a work's chain starts from an entry, which isn't drawn.
		for (const [itemId, node] of standsFor) for (const work of items[itemId]!.children) unfurl(work, node, 'entry')
		if (shown.size > MAX_SHOWN_ITEMS) return { context: 'overview', start, skills: reach, items: new Map(), tooMany: shown.size }
		return { context: 'all', start, skills: reach, items: shown, tooMany: 0 }
	}
	return { context: 'overview', start, skills: reach, items: shown, tooMany: 0 }
}
