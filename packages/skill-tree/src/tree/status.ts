import { computed, type Computed, type Editor } from '@lifeboard/canvas'
import { isDraft, treeNodes } from '../board'
import { evaluateTree, type NodeStatus } from '../requirements'
import { allEvidence } from '../sources'
import { getTreeDef, getTreeDefs } from '../treeDefs'

/**
 * Every node of a tree, evaluated against the index. Read inside a `useValue`, so a node redraws
 * when the index or its tree changes. The whole tree is evaluated at once rather than keeping a
 * dependency graph of conditions in sync.
 *
 * The tree is the vault's definition (treeDefs.ts), so a board showing one branch still evaluates
 * against the whole tree; draft nodes on this board, which the vault hasn't got yet, are added to it.
 * A tree the vault has never seen is read from this board's shapes.
 *
 * Evaluated once per tree and board, and again only when something it reads changes: every node,
 * line and branch of a tree asks for it, and a tree can be a thousand nodes, so evaluating it whole
 * per ask made opening one quadratic. A tree asked for from inside another tree's evaluation is
 * evaluated as before, not kept: its answer depends on which trees are already being asked.
 */
export function treeStatus(editor: Editor, treeId: string): Map<string, NodeStatus> {
	if (evaluating.size) return evaluateTreeStatus(editor, treeId)
	let byTree = cached.get(editor)
	if (!byTree) cached.set(editor, (byTree = new Map()))
	let status = byTree.get(treeId)
	if (!status) byTree.set(treeId, (status = computed(`lifeboard:tree-status:${treeId}`, () => evaluateTreeStatus(editor, treeId))))
	return status.get()
}

const cached = new WeakMap<Editor, Map<string, Computed<Map<string, NodeStatus>>>>()

function evaluateTreeStatus(editor: Editor, treeId: string): Map<string, NodeStatus> {
	const def = getTreeDef(treeId)
	const shapes = treeNodes(editor, treeId)
	const fromShapes = (def ? shapes.filter(isDraft) : shapes).map((n) => ({
		nodeId: n.props.nodeId,
		name: n.props.name,
		requires: n.props.requires,
		kind: n.props.kind,
	}))
	const known = new Set(def?.nodes.map((n) => n.nodeId))
	const nodes = [...(def?.nodes ?? []), ...fromShapes.filter((n) => !known.has(n.nodeId))].map((n) => ({ ...n, tickedAt: def?.ticked[n.nodeId] ?? '' }))
	// A node shared with another tree asks that tree for the state of what it requires there. Two
	// trees requiring each other's nodes stop at the first one asked again: that node counts as locked.
	evaluating.add(treeId)
	try {
		return evaluateTree(nodes, allEvidence(), (nodeId) => {
			const other = Object.values(getTreeDefs()).find((t) => t.nodes.some((n) => n.nodeId === nodeId))
			return other && !evaluating.has(other.treeId) ? treeStatus(editor, other.treeId).get(nodeId) : undefined
		})
	} finally {
		evaluating.delete(treeId)
	}
}

const evaluating = new Set<string>()
