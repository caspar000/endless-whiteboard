import type { BoardInFront, ExtensionGroup } from '@lifeboard/node-kit'
import { useValue, type Editor } from '@lifeboard/canvas'
import { GraduationCap } from 'lucide-react'
import { useMemo } from 'react'
import { isDraft, isTree, TREE_TYPE } from './board'
import { getTreeDefs } from './treeDefs'
import { reachFrom, treeGraph, viewStart, type TreeGraph } from './views'

/** What Practice, the Library, Flashcards and New Field are called together: a row in the sidebar and a button at a board. */
export const LEARNING: ExtensionGroup = { id: 'learning', label: 'Learning', icon: GraduationCap }

/**
 * One board, for what shows only its skills: the nodes its trees start from, one to a line. A string, so a
 * window can be opened with it and it is the same value while the trees on the board are.
 */
export interface OnBoard {
	id: string
	name: string
	roots: string
}

/** The nodes the trees on a board start from. '' for a board without one. */
export function rootsOn(editor: Editor): string {
	// By type, which the store keeps an index of: this runs on every change of the board.
	const headers = editor.store.query.records('shape', () => ({ type: { eq: TREE_TYPE } })).get()
	if (!headers.length) return ''
	const graph = treeGraph(getTreeDefs())
	return [...new Set(headers.flatMap((s) => (isTree(s) && !isDraft(s) ? [viewStart(graph, s.props)] : [])))].filter(Boolean).sort().join('\n')
}

export function useOnBoard({ id, name, editor }: BoardInFront): OnBoard {
	const roots = useValue('lifeboard:roots-on-board', () => rootsOn(editor), [editor])
	return useMemo(() => ({ id, name, roots }), [id, name, roots])
}

let last: { graph: TreeGraph; roots: string; grown: ReadonlySet<string> } | undefined

/** Every node that grows from these, in the trees hung from them too, whether or not the board has it unfolded. */
export function grownFrom(roots: string): ReadonlySet<string> {
	const graph = treeGraph(getTreeDefs())
	if (last?.graph !== graph || last.roots !== roots) last = { graph, roots, grown: new Set(roots.split('\n').flatMap((root) => [...reachFrom(graph, root)])) }
	return last.grown
}

/** The trees they are in. */
export const treesOf = (roots: string): string[] => {
	const { nodes } = treeGraph(getTreeDefs())
	return [...new Set(roots.split('\n').flatMap((root) => nodes.get(root)?.treeId ?? []))]
}
