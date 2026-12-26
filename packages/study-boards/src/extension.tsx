import { defineNode, getCommand, openAppLink, type Extension } from '@lifeboard/node-kit'
import type { TLShapeId } from '@lifeboard/canvas'
import { Play, Presentation } from 'lucide-react'
import { startMap, startSlides } from './make'
import { studyOperations } from './operations'
import { slideMeta } from './slides'
import { StudyBar } from './StudyBar'
import { studyBoards } from './store'
import { TOPIC_TYPE, topicDefinition } from './topics/definition'
import { addUnder, carryBranches, childrenOf, hasTopics, isPutAway, isTopic, setFolded, tidyAll } from './topics/map'

export const STUDY_BOARDS_EXTENSION_ID = 'lifeboard.study-boards'

const metaOf = (shape: { type: string }) => slideMeta(shape as Parameters<typeof slideMeta>[0])

/**
 * Slides and mind maps (docs/learning-plan.md): boards of ordinary shapes, made by Claude or by hand. The
 * present mode is the app's, as Quick look is, since it moves the camera and hides the app's own bars.
 */
export const studyBoardsExtension: Extension = {
	id: STUDY_BOARDS_EXTENSION_ID,
	name: 'Slides and Mind Maps',
	icon: Presentation,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'Boards that show what your sources say: slides you can present, and mind maps with branches that fold.',
	details: [
		'Slides are a board of frames. Present shows them one at a time, in the order they stand on the board. Everything on them is ordinary text and pictures.',
		'A mind map is a board of topics joined by lines, growing both ways from the middle. Topics fold, link to the page they are from, and can stand for a skill on a tree.',
		'Connected, the agent reads the pages you name and makes either one. What no source backs is marked. Without an agent you can write both yourself, from ⌘K or a skill’s window.',
		'Switched off, the boards stay as they are and can still be presented.',
	],
	nodes: [defineNode(topicDefinition)],
	stores: [studyBoards],
	// The lines too: what a folded topic puts away takes them along (the app asks this of arrows as well).
	shapeVisibility: { types: [TOPIC_TYPE, 'arrow'], isHidden: isPutAway },
	overlays: [{ id: 'lifeboard.study-boards.bar', Component: StudyBar }],
	actions: [
		{
			id: 'study-boards.present',
			label: 'Present from here',
			icon: Play,
			onBar: true,
			appliesTo: (shape) => !!metaOf(shape),
			run: ({ editor }) => getCommand('view.present')?.run({ editor, view: 'board' }),
		},
		{
			id: 'study-boards.source',
			label: 'Open the source',
			appliesTo: (shape) => !!metaOf(shape)?.link,
			run: ({ shape }) => void openAppLink(metaOf(shape)!.link),
		},
		{
			id: 'study-boards.add-topic',
			label: 'Add a topic to it',
			appliesTo: (shape) => shape.type === TOPIC_TYPE,
			run: ({ editor, shape }) => addUnder(editor, shape.id),
		},
		{
			id: 'study-boards.fold',
			label: 'Fold or unfold',
			appliesTo: (shape) => shape.type === TOPIC_TYPE && (shape as unknown as { props: { level: number } }).props.level > 0,
			run: ({ editor, shape }) => {
				const topic = editor.getShape(shape.id as TLShapeId)
				if (isTopic(topic) && childrenOf(editor, topic.id).length) setFolded(editor, topic.id, !topic.props.folded)
			},
		},
	],
	commands: [
		{ id: 'slides.new', title: 'New slides', group: 'Boards', run: () => void startSlides() },
		{ id: 'mindmap.new', title: 'New mind map', group: 'Boards', run: () => void startMap() },
		{ id: 'mindmap.tidy', title: 'Tidy up the mind map', group: 'Canvas', when: ({ editor }) => !!editor && hasTopics(editor), run: ({ editor }) => {
			if (editor) tidyAll(editor)
		} },
	],
	operations: [...studyOperations],
	hooks: { onBoardOpen: ({ editor }) => void carryBranches(editor) },
}
