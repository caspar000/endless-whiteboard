import { createShapeId, react, type Editor, type TLShape, type TLShapeId } from '@lifeboard/canvas'
import { isImporting, onImportEnd } from './importing'
import { allEvidence, allItems } from './sources'
import { styleArrows } from './tree/arrowStyle'
import { isDraft, isSkill, isTree, SKILL_TYPE, TREE_TYPE, type SkillShape, type TreeShape } from './board'
import { drawMounts, drawPrerequisites } from './tree/ops'
import { applyViews, frameView, planIsEmpty, planViews, refreshStale, curveSkillArrows, routeLaidOut } from './tree/viewSync'
import { contentsOf } from './tree/view'
import { boardTrees, treeGraph, viewStart, type ViewContents } from './views'
import { sizeOfKind } from './skill/definition'
import {
	getTreeDef,
	getTreeDefs,
	NODE_FIELDS,
	reconcile,
	removeNodeDef,
	removeNodeDefs,
	shapeFieldsOf,
	updateTreeMeta,
	upsertNodeDef,
	upsertNodeDefs,
	type NodeDef,
	type TreeMeta,
} from './treeDefs'

/**
 * Keeps a board's node shapes and the vault's tree definitions (treeDefs.ts) the same, both ways:
 * an edit to a node shape is written to its definition, and a definition that changed (on another
 * board, or through YAML) is drawn on every open board that shows the node.
 *
 * The board-to-vault direction runs in store side effects, which only write the vault. The other
 * direction writes shapes, so it runs after the change, outside any side effect, with
 * `history: 'ignore'`: following the vault is not something the user did here, and must not be
 * undone by their ⌘Z. While it writes, `syncing` tells the side effects not to echo it back.
 */
let syncing = false

/** A node shape that stands for a node in the vault: confirmed, and in a tree. */
const live = (shape: TLShape | undefined): shape is SkillShape =>
	isSkill(shape) && !isDraft(shape) && !!shape.props.treeId && !!shape.props.nodeId

const liveHeader = (shape: TLShape | undefined): shape is TreeShape => isTree(shape) && !isDraft(shape) && !!shape.props.treeId

export const nodeDefOf = (shape: SkillShape): NodeDef => ({
	nodeId: shape.props.nodeId,
	name: shape.props.name,
	kind: shape.props.kind,
	icon: shape.props.icon,
	sector: shape.props.sector,
	ring: shape.props.ring,
	requires: shape.props.requires,
})

const metaOf = (header: TreeShape): TreeMeta => ({
	name: header.props.name,
	goal: header.props.goal,
	sectors: header.props.sectors,
	rings: header.props.rings,
	mounts: getTreeDef(header.props.treeId)?.mounts ?? [],
})

/** What decides which nodes a header's view shows. */
const VIEW_FIELDS = ['root', 'treeId', 'mode'] as const

/** What a header shows of its tree; the mount lives only in the vault. */
const HEADER_FIELDS = ['name', 'goal', 'sectors', 'rings'] as const

const watched = new WeakSet<Editor>()

/** Wires one board to the vault's trees. Idempotent; `watchBoard` calls it when a board opens. */
export function watchTrees(editor: Editor): void {
	if (watched.has(editor)) {
		syncBoard(editor)
		return
	}
	watched.add(editor)

	editor.sideEffects.registerAfterCreateHandler('shape', (shape) => {
		if (syncing) return
		if (isImporting()) return void touchedBy(editor).add(shape.id)
		if (live(shape)) upsertNodeDef(shape.props.treeId, nodeDefOf(shape))
		// A header for a tree the vault has named takes the vault's name; otherwise it names the tree.
		else if (liveHeader(shape) && !getTreeDef(shape.props.treeId)?.name) updateTreeMeta(shape.props.treeId, metaOf(shape))
		else if (liveHeader(shape)) schedule(editor)
	})
	editor.sideEffects.registerAfterChangeHandler('shape', (prev, next) => {
		if (syncing) return
		if (isImporting()) return void touchedBy(editor).add(next.id)
		if (live(next)) {
			// Moved to another tree, or renamed its id: the old node goes, the new one is written.
			if (live(prev) && (prev.props.treeId !== next.props.treeId || prev.props.nodeId !== next.props.nodeId)) {
				removeNodeDef(prev.props.treeId, prev.props.nodeId)
			}
			const changed = !live(prev) || NODE_FIELDS.some((f) => prev.props[f] !== next.props[f]) || prev.props.treeId !== next.props.treeId
			if (changed) upsertNodeDef(next.props.treeId, nodeDefOf(next))
		} else if (liveHeader(next) && !liveHeader(prev)) {
			// A confirmed draft header names its tree.
			updateTreeMeta(next.props.treeId, metaOf(next))
		} else if (liveHeader(next) && liveHeader(prev)) {
			if (HEADER_FIELDS.some((f) => prev.props[f] !== next.props[f])) updateTreeMeta(next.props.treeId, metaOf(next))
		}
		// A view switched (everything, skill nodes, another root) shows different nodes: a draft's as well.
		if (isTree(next) && isTree(prev) && VIEW_FIELDS.some((f) => prev.props[f] !== next.props[f])) schedule(editor)
	})
	editor.sideEffects.registerAfterDeleteHandler('shape', (shape, source) => {
		// Deleting a node on a board deletes it from its tree; undo writes it back. A bulk change only
		// ever deletes drafts, which the vault never had. Decided once the deletion has finished
		// (`settleDeletions`), because a node that went with its frame or with its tree's header was
		// taken off the board, not deleted from the tree.
		if (isImporting() || syncing) return
		if (live(shape) || liveHeader(shape)) deletedBy(editor).push(shape)
		if (source === 'remote') followed.add(editor)
		// Settled first, so the sync doesn't lay out what the header is about to take with it.
		if (live(shape) || liveHeader(shape)) settleDeletions(editor)
		if (liveHeader(shape)) schedule(editor)
	})

	// Emitted within the undo or redo, so before the deletions it made are settled.
	const onHistory = ({ reason }: { reason: string }) => {
		if (reason !== 'push' && deleted.get(editor)?.length) followed.add(editor)
	}
	editor.on('change-history', onHistory)

	// Trees decide which skill nodes a view shows; items (their tags, their works) which entries.
	const stop = react('lifeboard:skill-tree-sync', () => {
		getTreeDefs()
		allItems()
		schedule(editor)
	})
	// What is unlocked decides which arrows are dotted (tree/arrowStyle.ts): restyled after the change.
	const stopStyle = react('lifeboard:skill-arrow-style', () => {
		allEvidence()
		getTreeDefs()
		queueMicrotask(() => {
			if (!disposed.has(editor)) styleArrows(editor)
		})
	})
	editor.disposables.add(() => {
		editor.off('change-history', onHistory)
		stop()
		stopStyle()
		disposed.add(editor)
	})
}

const disposed = new WeakSet<Editor>()

/** Shapes a bulk change created or changed, written to the vault once it ends (importing.ts). */
const touched = new WeakMap<Editor, Set<TLShapeId>>()
const touchedBy = (editor: Editor) => {
	let set = touched.get(editor)
	if (!set) touched.set(editor, (set = new Set()))
	return set
}

onImportEnd((editor) => {
	const ids = touched.get(editor)
	touched.delete(editor)
	const byTree = new Map<string, NodeDef[]>()
	for (const id of ids ?? []) {
		const shape = editor.getShape(id)
		// Still a draft (an import) stays out of the vault; confirmed or merged in place goes in.
		if (live(shape)) byTree.set(shape.props.treeId, [...(byTree.get(shape.props.treeId) ?? []), nodeDefOf(shape)])
		else if (liveHeader(shape)) updateTreeMeta(shape.props.treeId, metaOf(shape))
	}
	for (const [treeId, nodes] of byTree) upsertNodeDefs(treeId, nodes)
	if (watched.has(editor)) schedule(editor)
})

/** Node and header shapes deleted by the change still running, settled once it ends. */
const deleted = new WeakMap<Editor, (SkillShape | TreeShape)[]>()
const deletedBy = (editor: Editor) => {
	let list = deleted.get(editor)
	if (!list) deleted.set(editor, (list = []))
	return list
}
const settling = new WeakSet<Editor>()
/** Boards whose unsettled deletion was an undo, a redo or another device's: what follows from it is not a step to undo here. */
const followed = new WeakSet<Editor>()

/** The node shapes these views show and no other view on the board does. */
function shownOnlyBy(editor: Editor, going: readonly TreeShape[]): SkillShape[] {
	const ids = new Set(going.map((h) => h.id))
	const shapes = editor.getCurrentPageShapes()
	const kept = new Set(shapes.filter(isTree).filter((h) => !ids.has(h.id)).flatMap((h) => [...contentsOf(editor, h).skills]))
	const shown = new Set(going.flatMap((h) => [...contentsOf(editor, h).skills]).filter((id) => !kept.has(id)))
	return shapes.filter((s): s is SkillShape => isSkill(s) && !isDraft(s) && shown.has(s.props.nodeId))
}

/**
 * What one deletion meant for the vault, decided after it has finished:
 *
 * - A node whose frame or group went with it, or whose tree's header went with it, was taken off the
 *   board along with them: the vault keeps it, and a header of its tree left on the board goes too,
 *   so the board doesn't draw the tree straight back.
 * - Every node a view shows, deleted at once, is the tree taken off the board (its header is hidden
 *   unless Settings shows headers, so selecting everything there is to see leaves it out).
 * - A node no header on the board shows was only a leftover of a view: the vault keeps it.
 * - Any other node was deleted on purpose, and is deleted from its tree.
 *
 * A header takes the nodes only it showed with it. ⌘Z after showing a tree deletes just the header,
 * as the nodes were drawn by the sync, which isn't recorded.
 *
 * Then the headers whose view has nothing left to show go, as before.
 */
function settleDeletions(editor: Editor): void {
	if (settling.has(editor)) return
	settling.add(editor)
	queueMicrotask(() => {
		settling.delete(editor)
		const list = deleted.get(editor) ?? []
		deleted.delete(editor)
		// Recorded with the deletion it follows from, so one undo brings back the tree whole.
		const history = followed.delete(editor) ? 'ignore' : 'record'
		if (disposed.has(editor)) return
		const shapes = editor.getCurrentPageShapes()
		const views = shapes.filter(isTree).map((header) => ({ header, skills: [...contentsOf(editor, header).skills] }))
		const goneHeaders = list.filter(isTree)
		const headersGone = new Set(goneHeaders.map((h) => h.props.treeId))
		const shown = new Set(views.flatMap((v) => v.skills))
		const left = new Set(shapes.filter(isSkill).map((s) => s.props.nodeId))
		const went = new Set(list.filter(live).map((s) => s.props.nodeId))
		const emptied = views.filter((v) => v.skills.some((id) => went.has(id)) && !v.skills.some((id) => left.has(id)))
		const cleared = new Set(emptied.flatMap((v) => v.skills))
		const takenOff = new Set<string>()
		const removed = new Map<string, string[]>()
		for (const shape of list) {
			if (!live(shape)) continue
			const { treeId, nodeId } = shape.props
			const frameGone = shape.parentId.startsWith('shape:') && !editor.getShape(shape.parentId)
			if (frameGone || headersGone.has(treeId) || cleared.has(nodeId)) takenOff.add(treeId)
			else if (shown.has(nodeId)) removed.set(treeId, [...(removed.get(treeId) ?? []), nodeId])
		}
		const leftBehind = [
			...views.filter((v) => takenOff.has(v.header.props.treeId) || emptied.includes(v)).map((v) => v.header),
			...shownOnlyBy(editor, goneHeaders),
		]
		removeNodeDefs(removed)
		if (leftBehind.length) {
			syncing = true
			try {
				editor.run(() => editor.deleteShapes(leftBehind.map((s) => s.id)), { history })
			} finally {
				syncing = false
			}
			schedule(editor)
		}
		dropEmptyHeaders(editor, history)
	})
}

const dropping = new WeakSet<Editor>()

/**
 * Deletes the confirmed headers whose view has nothing left to show, once the deletion that emptied
 * them has finished. It is recorded with that deletion, so one undo brings back the tree and its
 * header. A draft's header stays, for its Confirm/Discard bar.
 */
function dropEmptyHeaders(editor: Editor, history: 'record' | 'ignore'): void {
	if (dropping.has(editor)) return
	dropping.add(editor)
	queueMicrotask(() => {
		dropping.delete(editor)
		if (disposed.has(editor) || isImporting()) return
		const empty = editor
			.getCurrentPageShapes()
			.filter(liveHeader)
			.filter((h) => !contentsOf(editor, h).skills.size)
		if (empty.length) editor.run(() => editor.deleteShapes(empty.map((h) => h.id)), { history })
	})
}

/**
 * Takes a tree off this board and leaves the vault alone: its header, and the nodes its view shows
 * that no other view on the board shows too. Deleting a node by hand deletes it from its tree, so
 * this deletes with `syncing` on. One undo step brings the view back. `null` when the board doesn't
 * show the tree.
 */
export function takeTreeOffBoard(editor: Editor, treeId: string): number | null {
	const headers = editor.getCurrentPageShapes().filter(isTree)
	const going = headers.filter((h) => h.props.treeId === treeId)
	if (!going.length) return null
	const nodes = shownOnlyBy(editor, going)
	syncing = true
	try {
		editor.run(() => {
			editor.markHistoryStoppingPoint('take skill tree off board')
			editor.deleteShapes([...going, ...nodes].map((s) => s.id))
		})
	} finally {
		syncing = false
	}
	// Its entries, and arrows to what stays, follow once the board syncs.
	schedule(editor)
	return nodes.length
}

const pending = new WeakSet<Editor>()

/** Runs `syncBoard` once, after the current change has finished. */
function schedule(editor: Editor): void {
	if (pending.has(editor)) return
	pending.add(editor)
	queueMicrotask(() => {
		pending.delete(editor)
		// A bulk change held across awaits (importing.ts) schedules again when it ends.
		if (!disposed.has(editor) && !isImporting()) syncBoard(editor)
	})
}

/**
 * Brings one board in line with the vault: nodes the vault doesn't know are added to it (a board
 * from before tree definitions, or a shape made offline); nodes it deleted leave the board; every
 * other node, and every header, takes the vault's fields. Arrows are redrawn for a tree whose
 * requirements changed.
 */
export function syncBoard(editor: Editor): void {
	const shapes = editor.getCurrentPageShapes()
	const byTree = new Map<string, SkillShape[]>()
	for (const shape of shapes) if (live(shape)) byTree.set(shape.props.treeId, [...(byTree.get(shape.props.treeId) ?? []), shape])
	// A deleted tree's views go with it, drafts too: nothing is left to show.
	const deadHeaders = shapes.filter((s): s is TreeShape => isTree(s) && !!getTreeDef(s.props.treeId)?.deleted)
	const dead = new Set(deadHeaders.map((h) => h.id))
	const headers = shapes.filter(liveHeader).filter((h) => !dead.has(h.id))

	const removals: SkillShape[] = []
	const updates: { shape: SkillShape; def: NodeDef }[] = []
	const redraw = new Set<string>()
	for (const header of headers) {
		if (!getTreeDef(header.props.treeId)) updateTreeMeta(header.props.treeId, metaOf(header))
	}
	for (const [treeId, nodes] of byTree) {
		const board = new Map(nodes.map((n) => [n.props.nodeId, nodeDefOf(n)]))
		const plan = reconcile(getTreeDef(treeId), board)
		upsertNodeDefs(treeId, plan.adopt)
		for (const id of plan.remove) removals.push(...nodes.filter((n) => n.props.nodeId === id))
		for (const def of plan.update) {
			const shape = nodes.find((n) => n.props.nodeId === def.nodeId)!
			updates.push({ shape, def })
			if (shape.props.requires !== def.requires) redraw.add(treeId)
		}
		if (plan.remove.length) redraw.add(treeId)
	}
	const headerUpdates = headers.flatMap((header) => {
		const def = getTreeDef(header.props.treeId)
		if (!def || HEADER_FIELDS.every((f) => header.props[f] === def[f])) return []
		return [{ id: header.id, type: TREE_TYPE, props: { name: def.name, goal: def.goal, sectors: def.sectors, rings: def.rings } }]
	})
	// Every header is a view, a draft's too: reviewing a draft is when you most want to look inside it.
	const views = shapes.filter((s): s is TreeShape => isTree(s) && !!s.props.treeId && !dead.has(s.id))
	const view = planViews(editor, views, new Set(removals.map((s) => s.id)))
	for (const treeId of view.trees) redraw.add(treeId)
	const graph = treeGraph(boardTrees(editor))
	// A tree whose nodes require another tree's draws those arrows too, so it redraws with that tree.
	if (redraw.size) {
		for (const e of graph.prerequisites) {
			const from = graph.nodes.get(e.from)?.treeId
			const to = graph.nodes.get(e.to)?.treeId
			if (from && to && from !== to && redraw.has(from)) redraw.add(to)
		}
	}
	// A node is as big as its kind, and the node a view starts from (You, a tree's root) as big as You.
	const starts = new Set(views.map((h) => viewStart(graph, h.props)))
	const resizes = [...byTree.values()].flat().flatMap((s) => {
		const kind = updates.find((u) => u.shape.id === s.id)?.def.kind ?? s.props.kind
		const size = sizeOfKind(kind, starts.has(s.props.nodeId))
		const b = editor.getShapePageBounds(s.id)
		if (!b || (Math.abs(b.w - size) < 0.5 && Math.abs(b.h - size) < 0.5)) return []
		return [{ id: s.id, type: SKILL_TYPE, x: s.x + (b.w - size) / 2, y: s.y + (b.h - size) / 2, props: { w: size, h: size } }]
	})
	if (!deadHeaders.length && !removals.length && !updates.length && !headerUpdates.length && !resizes.length && planIsEmpty(view)) return refreshStale(editor)

	let laidOutNew: ViewContents[] = []
	syncing = true
	try {
		editor.run(
			() => {
				if (removals.length || deadHeaders.length) editor.deleteShapes([...removals, ...deadHeaders].map((s) => s.id))
				editor.updateShapes([
					// The draft mark and the path live in the vault only; the shape reads them from there.
					...updates.map(({ shape, def }) => ({ id: shape.id, type: SKILL_TYPE, props: shapeFieldsOf(def) })),
					...headerUpdates,
					...resizes,
				] as never)
				laidOutNew = applyViews(editor, view)
				for (const treeId of redraw) drawPrerequisites(editor, treeId)
				const mounts = view.createSkills.length || view.remove.length || view.mountsStale
				if (mounts) drawMounts(editor)
				// The tree's arrows are drawn after the views laid out and tidied their lines: along their
				// corridors now, and the rest bent.
				if (redraw.size || mounts || laidOutNew.length || view.views.some((v) => v.from !== null)) {
					routeLaidOut(editor)
					curveSkillArrows(editor)
				}
			},
			{ history: 'ignore' }
		)
	} finally {
		syncing = false
	}
	refreshStale(editor)
	styleArrows(editor)
	// Coming into an arrangement, or a tree new to the board, brings the camera to it.
	const switched = view.views.find((v) => v.from !== null)?.view ?? laidOutNew[0]
	if (switched) frameView(editor, switched)
}
