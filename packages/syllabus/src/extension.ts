import { defineNode, type Extension } from '@lifeboard/node-kit'
import { ENTRY_TYPE, getTreeDef, isEntry, SKILL_TYPE } from '@lifeboard/skill-tree'
import { GraduationCap, Video } from 'lucide-react'
import { itemNodeDefinition } from './item/definition'
import { DraftBar } from './DraftBar'
import { putCard, tick } from './ops'
import { SyllabusSettings } from './SyllabusSettings'
import { watchBoard } from './skillIndex'
import { getItem, isItemDone } from './syllabus'
import { syllabusCommands, syllabusFileImport, syllabusOperations } from './syllabusCommands'
import { syllabusExercises, syllabusModules } from './teaching'
import { trackNodeDefinition } from './track/definition'
import { upNextNodeDefinition } from './upnext/definition'
import { videoNotes } from './videoNotes'
import { exposeWholeLifeTest } from './wholeLifeTest'

/**
 * The item behind an entry or work in a tree, or behind a skill node that stands for one (a path's
 * entry), when it is a leaf: something that is ticked, not worked out from its works.
 */
function leafInTree(shape: { type: string; props?: unknown }): { itemId: string; done: boolean } | null {
	const props = shape.props as { itemId?: string; treeId?: string; nodeId?: string } | undefined
	const itemId =
		shape.type === ENTRY_TYPE ? props?.itemId : shape.type === SKILL_TYPE ? getTreeDef(props?.treeId ?? '')?.nodes.find((n) => n.nodeId === props?.nodeId)?.item : undefined
	const item = getItem(itemId ?? '')
	return item && !item.children.length ? { itemId: item.itemId, done: isItemDone(item.itemId) } : null
}

/**
 * Syllabi you tick through (docs/skill-tree-plan.md): entries, their works, and the tracks that put
 * them in order, kept in the vault and shown as lists, Up next and cards. With skill trees on, a tree
 * can be made from a syllabus (syllabusTrees.ts), its entries are drawn in a tree and its works ticked
 * light the nodes they are tagged to (syllabusSource.ts).
 */
export const syllabusExtension: Extension = {
	id: 'lifeboard.syllabus',
	name: 'Syllabus',
	description: 'Syllabi you work through: entries, their works and the tracks that order them, in your vault, shown as a list, Up next or cards.',
	details: [
		"A syllabus lives in your vault: its entries (read Homer), their works (the Iliad, the Odyssey), and the tracks that put them in order. Every view of it reads and writes the same thing, so a tick in the list is a tick in a tree and on every board.",
		'Tick a work and it records the day. Nothing is added to the board: a work ticked counts as done everywhere, in its list, on Up next and toward any skill node it is tagged to.',
		'An entry is done when its core works are, or all of them, or some number of them, whichever you choose.',
		'Drop a syllabus .yaml file on a board and it arrives as a draft: a list of each of its tracks, dashed, and a bar over the board to Confirm or Discard it. Nothing else: a tree in the file waits with the syllabus until you make a skill tree from it.',
		'A list shows a track in reading order. Every entry folds and unfolds to its works and shows its progress, and the next undone entry is lit. Double-click a list to scroll it, or search it from the field at its top. The arrow on a row puts a card for that entry on the board.',
		'With Ranking Tiers on, ranking a work (an album by its artist, a book by its title) ticks it here.',
		'Up next is the card to work from: the next step of every active track and twelve weeks of the days you did something.',
		'With the Randomizer on, a randomizer card can shuffle any track of a syllabus: pick /mu/core and it lands on one of its 1111 albums, with its cover.',
		"With Skill trees on, you can make a skill tree from a syllabus (Settings › Skill trees, or ⌘K › Make a skill tree): the tree its file came with, or else a path of its entries, each lit once it is done, in any order. Entries and works are drawn around the nodes they are tagged to, and the works you tick fill and light those nodes (a node can ask for an item done, or a number of works done).",
		'A syllabus file can also hold exercises for its skills, each with a clip or a page to look at and what counts as done well, and modules that group a few skills with a routine. With Practice on, those are what you practise.',
		'Below, every syllabus in your vault: rename it, pause it, remove it (with the skill trees made from it), or unfold it to rename, reorder, add and remove its entries. Add syllabus starts an empty one.',
		'Turning this off hides its tools and commands. Its shapes on your boards keep rendering, and the syllabus stays in your vault.',
	],
	icon: GraduationCap,
	version: '0.1.0',
	author: 'Lifeboard',
	nodes: [defineNode(itemNodeDefinition), defineNode(trackNodeDefinition), defineNode(upNextNodeDefinition)],
	actions: [
		{
			id: 'skill-tree.mark-done',
			label: 'Mark as done',
			appliesTo: (shape) => leafInTree(shape)?.done === false,
			run: ({ editor, shape }) => {
				const leaf = leafInTree(shape)
				if (leaf) tick(leaf.itemId, true)
			},
		},
		{
			id: 'skill-tree.mark-not-done',
			label: 'Mark as not done',
			appliesTo: (shape) => leafInTree(shape)?.done === true,
			run: ({ editor, shape }) => {
				const leaf = leafInTree(shape)
				if (leaf) tick(leaf.itemId, false)
			},
		},
		{
			id: 'skill-tree.card',
			label: 'Put a card on the board',
			appliesTo: (shape) => shape.type === ENTRY_TYPE && !!getItem(((shape as { props?: { itemId?: string } }).props?.itemId) ?? ''),
			run: ({ editor, shape }) => {
				const s = editor.getShape(shape.id as never)
				if (isEntry(s)) putCard(editor, s.props.itemId, { beside: s.id })
			},
		},
	],
	stores: [syllabusExercises, syllabusModules, videoNotes],
	settings: { title: 'Syllabi', Component: SyllabusSettings },
	overlays: [{ id: 'lifeboard.syllabus.draft-bar', Component: DraftBar }],
	commands: syllabusCommands,
	operations: syllabusOperations,
	agentSkills: [
		{
			id: 'youtube-videos',
			name: 'YouTube videos',
			when: 'Read, look at or fetch YouTube videos, or decide whether they should go through the VPN.',
			icon: Video,
			load: async () => (await import('../guide/youtube-videos.md?raw')).default,
		},
	],
	fileImports: [syllabusFileImport],
	hooks: {
		// Every open board feeds the vault-wide index, and catches it up on what changed elsewhere.
		onBoardOpen: ({ editor, boardId }) => {
			watchBoard(editor, boardId)
			exposeWholeLifeTest(editor)
		},
	},
}
