import { defineOperation, fail, ok, pageOf, type RegisteredOperation } from '@lifeboard/node-kit'
import { createShapeId, type Editor } from '@lifeboard/canvas'
import { isSkill, isTree, MASTERY, type SkillShape } from './board'
import { layoutFrom, layoutTree, treeHeader } from './tree/ops'
import { getTreeDefs, updateTreeMeta } from './treeDefs'
import { getTreePrefs } from './treePrefs'
import { deleteTree, EMPTY_TREE, findMaker, findTree, makerLabels, makeTrees, treeLabels } from './treeMaking'
import { takeTreeOffBoard } from './treeSync'
import { treeGraph } from './views'
import { applyTreePlan, asks, planTreeChange } from './changeTree'
import { parseRequirements, testIn } from './requirements'
import { treeStatus } from './tree/status'

/**
 * The skill tree for the agent, and through ⌘K for a person: making and deleting a tree, laying one
 * out, showing one on a board, hanging one from a node.
 */

const treeChoices = () => treeLabels().map((t) => t.label)
/** On a board, only the trees it shows: the ones it has a header for. */
const boardTreeChoices = (editor?: Editor | null) => {
	if (!editor) return treeChoices()
	const shown = new Set(editor.getCurrentPageShapes().filter(isTree).map((h) => h.props.treeId))
	return treeLabels()
		.filter((t) => shown.has(t.tree.treeId))
		.map((t) => t.label)
}
const noTree = (asked: string) => `No tree "${asked}". Trees: ${treeChoices().join(', ') || 'none yet'}.`

/** Whether requirements hold something `after` and `test` leave out: `needs` told from `node`, or a kind of a source. */
const asksForMore = (requires: string): boolean => {
	const parsed = parseRequirements(requires)
	return !parsed.ok || parsed.conditions.some((c) => c.key !== 'node' && c.key !== 'manual')
}

const NO_BOARD = 'No board is open. Open a board and try again.'

export const treeOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'skill.tree.read',
		title: 'Read a skill tree',
		description:
			'Returns a skill tree: its goal, where it hangs and what it was made from, and its nodes: id, name, kind, what it comes after, what it is, its test with the source it is from, anything else it requires, and whether it is locked, available or unlocked. Needs no board. A large tree comes in parts: call again with from set to its next, or narrow it with find or under.',
		params: {
			tree: { type: 'string', description: 'The tree, by name or id.', required: true, liveChoices: treeChoices },
			find: { type: 'string', description: 'Only nodes with these words in their name, id or test.' },
			under: { type: 'string', description: 'Only this node, by id, and what grows from it.' },
			from: { type: 'number', description: 'Go on from here: the next of the answer before.' },
		},
		readOnly: true,
		run: async (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			const status = treeStatus(null, def.treeId)
			const words = args.find?.toLowerCase().split(/\s+/).filter(Boolean) ?? []
			let nodes = def.nodes
			if (args.under) {
				const kept = new Set([args.under])
				for (let before = 0; before !== kept.size; ) {
					before = kept.size
					for (const n of def.nodes) if (asks(n.requires).some((id) => kept.has(id))) kept.add(n.nodeId)
				}
				nodes = nodes.filter((n) => kept.has(n.nodeId))
			}
			nodes = nodes.filter((n) => words.every((w) => `${n.name} ${n.nodeId} ${n.requires}`.toLowerCase().includes(w)))
			const { shown, next } = pageOf(
				nodes.map((n) => ({
					id: n.nodeId,
					name: n.name,
					kind: n.kind,
					after: asks(n.requires),
					...(n.about ? { about: n.about } : {}),
					test: testIn(n.requires),
					...(n.wrote?.from ? { source: n.wrote.from } : {}),
					...(asksForMore(n.requires) ? { requires: n.requires } : {}),
					state: status.get(n.nodeId)?.state ?? 'locked',
				})),
				args.from
			)
			return ok({
				tree: def.treeId,
				name: def.name,
				goal: def.goal,
				hangsFrom: [...def.mounts],
				madeFrom: [...def.madeFrom],
				nodes: shown,
				of: nodes.length,
				...(next ? { next } : {}),
			})
		},
	}),
	defineOperation({
		id: 'skill.tree.change',
		title: 'Change a skill tree',
		description: [
			'Proposes changes to a skill tree as one list the user accepts or rejects: nodes to add, change and take out, and its name. Read the tree first with skill.tree.read.',
			'YAML with any of: add (a list of nodes: id, name, kind skill|theory|pillar, icon, about, requires), change (a list: id and the fields to change), remove (a list of ids), tree (name, goal, sectors, rings: the tree itself).',
			'requires is a list of { node: [ids] } for the nodes it grows from, { needs: [ids] } for others it waits for, { manual: text } for its test. test: text changes only the test. about: text says what a node is. source: text says where a test comes from, e.g. "Card College 3, p. 495"; one without is marked for the user as made up. Under change, source alone corrects the source and leaves the test.',
			'Ids are short and get the tree as a prefix. Put everything that belongs together in one call.',
			'What pointed at a node taken out stays: skill.syllabus.read lists the entries, exercises and modules left over, and practice.read the practice. skill.syllabus.change and practice.move put them right.',
		].join(' '),
		params: {
			tree: { type: 'string', description: 'The tree, by name or id.', required: true, liveChoices: treeChoices },
			changes: { type: 'string', description: 'The changes, as YAML.', required: true },
		},
		propose: (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return { refuse: noTree(args.tree) }
			const plan = planTreeChange(def, args.changes)
			return 'errors' in plan ? { refuse: plan.errors.join('\n') } : { title: `Change ${def.name || def.treeId}`, changes: plan.lines }
		},
		run: async (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			// Read again: the tree may have changed while this waited.
			const plan = planTreeChange(def, args.changes)
			if ('errors' in plan) return fail(plan.errors.join('\n'))
			applyTreePlan(def, plan)
			return ok({ tree: def.treeId, changes: plan.lines })
		},
	}),
	defineOperation({
		id: 'skill.tree.layout',
		title: 'Lay out a skill tree',
		description:
			'Places a skill tree on the open board so no nodes overlap and no line runs through a node: the tree from its root, or one node and everything depending on it. One undo step.',
		params: {
			treeId: { type: 'string', description: 'The tree to lay out, e.g. "adler". Leave empty with from set.' },
			from: { type: 'string', description: 'A node id: lay out only it and what depends on it, around where it stands.' },
		},
		run: async (ctx, args) => {
			const editor = ctx.editor
			if (!editor) return fail(NO_BOARD)
			if (args.from) {
				const node = editor.getCurrentPageShapes().find((s): s is SkillShape => isSkill(s) && s.props.nodeId === args.from)
				return node ? ok({ moved: layoutFrom(editor, node) }) : fail(`No node "${args.from}" on this board.`)
			}
			if (!args.treeId) return fail('Name a treeId or a from node.')
			const moved = layoutTree(editor, args.treeId)
			return moved ? ok({ moved }) : fail(`No tree "${args.treeId}" on this board.`)
		},
	}),
	defineOperation({
		id: 'skill.tree.show',
		title: 'Show a skill tree on this board',
		description:
			'Puts a view of a skill tree from the vault on the open board: a header and the nodes it reaches from its root (or from the node given), laid out, trees mounted on them included. The same tree can be shown on any number of boards, each from its own root; edits on any of them change the one tree.',
		params: {
			tree: { type: 'string', description: 'The tree, by name or id.', required: true, liveChoices: treeChoices },
			root: { type: 'string', description: 'A node id to show the tree from (that node and what grows from it). Optional.' },
		},
		run: async (ctx, args) => {
			const editor = ctx.editor
			if (!editor) return fail(NO_BOARD)
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			if (args.root && !treeGraph(getTreeDefs()).nodes.has(args.root)) return fail(`No node "${args.root}" in the vault.`)
			if (!def.nodes.length) {
				return fail(
					`"${def.name || def.treeId}" has no nodes left to show. Make it again from its syllabus (Make a skill tree), or delete it everywhere.`
				)
			}
			// A header with nothing on the board beside it is a leftover, not a tree shown: replaced.
			const existing = treeHeader(editor, def.treeId)
			const drawn = existing && editor.getCurrentPageShapes().some((s) => isSkill(s) && s.props.treeId === def.treeId)
			if (drawn) return fail(`This board already shows "${def.name || def.treeId}". Change its root in the header's editor instead.`)
			// Right of what is on the board, as Mastery goes, so it never lands on a list or a card.
			const bounds = editor.getCurrentPageBounds()
			const at = bounds ? { x: bounds.maxX + 400, y: bounds.minY } : editor.getViewportPageBounds().center
			editor.run(() => {
				editor.markHistoryStoppingPoint('show skill tree')
				if (existing) editor.deleteShapes([existing.id])
				editor.createShape({
					id: createShapeId(),
					type: 'node.skillTree',
					x: at.x,
					y: at.y,
					props: { treeId: def.treeId, name: def.name, goal: def.goal, sectors: def.sectors, rings: def.rings, root: args.root ?? '', mode: getTreePrefs().importShows },
				} as never)
			})
			// The board fills the view in after the change (treeSync.ts); give it that turn.
			await new Promise((resolve) => setTimeout(resolve, 0))
			return ok({ shown: def.treeId, nodes: editor.getCurrentPageShapes().filter((s) => isSkill(s)).length })
		},
	}),
	defineOperation({
		id: 'skill.tree.mount',
		title: 'Hang a skill tree from a node',
		description:
			'Hangs a tree from nodes of other trees (usually pillars of Mastery, "mastery/mental"), so any view of those nodes shows the tree as their branch. A tree can hang from several nodes; it is drawn once. "on" replaces where it hangs; empty takes it down. Vault data: it changes every board.',
		params: {
			tree: { type: 'string', description: 'The tree to hang, by name or id.', required: true, liveChoices: treeChoices },
			on: { type: 'string', description: 'The node ids to hang it from, comma-separated, e.g. "mastery/mental, mastery/practical". Empty to take it down.' },
		},
		propose: (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return { refuse: noTree(args.tree) }
			const { nodes } = treeGraph(getTreeDefs())
			const on = (args.on ?? '').split(',').map((id) => id.trim()).filter(Boolean)
			const missing = on.find((id) => !nodes.has(id))
			if (missing) return { refuse: `No node "${missing}" in the vault.` }
			return { title: `Move ${def.name || def.treeId}`, changes: [on.length ? `Hang it from ${on.map((id) => nodes.get(id)!.def.name).join(' and ')}` : 'Take it down from where it hangs'] }
		},
		run: async (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			const graph = treeGraph(getTreeDefs())
			const on = [...new Set((args.on ?? '').split(',').map((id) => id.trim()).filter(Boolean))]
			const missing = on.find((id) => !graph.nodes.has(id))
			if (missing) return fail(`No node "${missing}" in the vault.`)
			if (on.some((id) => graph.nodes.get(id)!.treeId === def.treeId)) return fail('A tree cannot hang from one of its own nodes.')
			updateTreeMeta(def.treeId, { mounts: on })
			return ok({ tree: def.treeId, mounts: on })
		},
	}),
	defineOperation({
		id: 'skill.tree.make',
		title: 'Make a skill tree',
		description: [
			'Makes a skill tree in the vault from something that offers one (a syllabus, by name or id), or an empty tree.',
			"A syllabus whose file had a tree: block makes that tree; one without makes a path of its entries from a root, each lit when its entry is done, in any order.",
			'Several, separated by ";", make a tree each; with root set, they hang from one new root of that name and go as one.',
			'The tree is on no board and under no pillar until asked: skill.tree.show puts it on a board, skill.tree.mount hangs it.',
		].join(' '),
		params: {
			from: {
				type: 'string',
				description: `What to make it from: a syllabus name or id, several separated by ";", or "${EMPTY_TREE}".`,
				required: true,
				liveChoices: () => [...makerLabels().map((m) => m.label), EMPTY_TREE],
			},
			name: { type: 'string', description: 'For an empty tree, its name. Optional otherwise.' },
			root: { type: 'string', description: 'With several, the name of a shared root to hang them all from. Optional.' },
		},
		propose: (_ctx, args) => ({ title: 'Make a skill tree', changes: [`From ${args.from}${args.root ? `, under one root called ${args.root}` : args.name ? `, called ${args.name}` : ''}`] }),
		run: async (_ctx, args) => {
			const asked = args.from.split(';').map((f) => f.trim()).filter(Boolean)
			const empty = asked.length === 1 && asked[0] === EMPTY_TREE
			const makers = empty ? [] : asked.map((f) => findMaker(f))
			const unknown = asked.filter((_, i) => !empty && !makers[i])
			if (unknown.length) return fail(`Nothing to make a tree from called ${unknown.map((u) => `"${u}"`).join(', ')}. Choices: ${makerLabels().map((m) => m.label).join(', ') || 'none'}.`)
			// ⌘K asks only for what is required: an empty tree it can't name is called "New tree".
			const name = args.root ?? args.name ?? (empty ? 'New tree' : undefined)
			try {
				const result = makeTrees(
					makers.map((m) => m!.id),
					{ name, sharedRoot: !!args.root }
				)
				return ok({ ...result, next: 'Show it with skill.tree.show, or hang it under a Mastery pillar with skill.tree.mount.' })
			} catch (error) {
				return fail(error instanceof Error ? error.message : String(error))
			}
		},
	}),
	defineOperation({
		id: 'skill.tree.remove',
		title: 'Remove a skill tree from this board',
		description:
			'Takes a skill tree off the open board: its header and the nodes only its view shows. The tree stays in the vault and on every other board, and its ticks stay. Showing it again brings it back. One undo step.',
		params: {
			tree: { type: 'string', description: 'A tree the open board shows, by name or id.', required: true, liveChoices: boardTreeChoices },
		},
		run: async (ctx, args) => {
			const editor = ctx.editor
			if (!editor) return fail(NO_BOARD)
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			const removed = takeTreeOffBoard(editor, def.treeId)
			return removed === null ? fail(`This board doesn't show "${def.name || def.treeId}".`) : ok({ removed: def.treeId, nodes: removed })
		},
	}),
	defineOperation({
		id: 'skill.tree.delete',
		title: 'Delete a skill tree everywhere',
		description:
			'Deletes a skill tree from the vault and from every board that shows it, Mastery included, with the branches made together with it (a shared root\'s). Trees hung from it stay, unhung. The syllabus it was made from stays with its ticks, exercises and modules (skill.syllabus.change deletes those); hand ticks on its nodes go. To take it off only the open board, use skill.tree.remove. Only when the user asked for it.',
		params: {
			tree: { type: 'string', description: 'The tree, by name or id.', required: true, liveChoices: treeChoices },
		},
		propose: (_ctx, args) => {
			const def = findTree(args.tree)
			return def ? { title: `Delete ${def.name || def.treeId}`, changes: [`The tree and its ${def.nodes.length} nodes go from every board, with their ticks`] } : { refuse: noTree(args.tree) }
		},
		run: async (_ctx, args) => {
			const def = findTree(args.tree)
			if (!def) return fail(noTree(args.tree))
			if (def.treeId === MASTERY) return fail('Mastery is taken apart in Settings › Skill trees, pillar by pillar.')
			return ok({ deleted: deleteTree(def.treeId) })
		},
	}),
]
