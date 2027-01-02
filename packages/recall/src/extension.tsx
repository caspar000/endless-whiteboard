import { getOpenWindows, panelCommand, type BoardPanel, type Extension } from '@lifeboard/node-kit'
import { nodeName, practisedSkills } from '@lifeboard/practice'
import { LEARNING, rootsOn } from '@lifeboard/skill-tree'
import { GalleryHorizontalEnd } from 'lucide-react'
import { lazy } from 'react'
import { chooseCardFile, IMPORT_WINDOW } from './importCards'
import { goToCards, NEW_WINDOW, openNewCard, RECALL_PAGE, RECALL_PANEL } from './open'
import { quizCommand, recallOperations } from './operations'
import { getQuiz, QUIZ_WINDOW } from './quiz'
import { cardNow, getRun } from './run'
import { recallCards } from './store'

export const RECALL_EXTENSION_ID = 'lifeboard.recall'

const has = () => recallCards.all().length > 0
const practises = () => practisedSkills().size > 0

const cardInFront = (path: string): string => {
	const card = path.startsWith('all') ? undefined : cardNow(getRun())
	return card ? `, on a card of ${nodeName(card.nodeId)} (recall.answers has the answer once it is checked)` : ''
}

const panel: BoardPanel = {
	id: RECALL_PANEL,
	label: 'Flashcards',
	icon: GalleryHorizontalEnd,
	group: LEARNING,
	page: RECALL_PAGE,
	shows: ({ editor }) => !!rootsOn(editor),
	Component: lazy(() => import('./FlashcardsPage').then((m) => ({ default: m.FlashcardsPanel }))),
	agentContext: (_board, path) => `beside the board: Flashcards, for the skills of the trees on it${cardInFront(path)}`,
}

/**
 * Recall, called Flashcards in the app: cards and quizzes for the skills you practise (docs/learning-plan.md).
 * It has a page, windows and parts of Practice's, and no node types, so the server needs no part of it.
 */
export const recallExtension: Extension = {
	id: RECALL_EXTENSION_ID,
	name: 'Flashcards',
	icon: GalleryHorizontalEnd,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'Flashcards and quizzes for the skills you practise. You write an answer, and it is checked against the source idea by idea.',
	details: [
		'A card belongs to a skill and has a question and the ideas a good answer covers. You write your answer, see which ideas are in it, change any mark that is wrong, and give the grade yourself.',
		'Theory on a skill tree is known in three steps: read it, pass a quiz made of its cards on a later day, and from then on its cards are part of your reviews.',
		'Cards you have gone longest without come first. Nothing is ever due, and nothing counts them for you.',
		'On a board with a skill tree, the Learning button opens Flashcards beside it, with the cards of that tree’s skills alone.',
		'Cards written outside the app come in from a file, a whole tree’s at once. You see how many it would add before any is kept.',
		'Connected, the agent can write cards from the pages that teach a skill, each linked to its page, and go over your answers. The cards wait until you accept them.',
		'It builds on Practice and the Library. Switched off, theory is marked done by hand again, and your cards stay in your vault.',
	],
	nodes: [],
	stores: [recallCards],
	pages: [
		{
			id: RECALL_PAGE,
			label: 'Flashcards',
			icon: GalleryHorizontalEnd,
			group: LEARNING,
			Component: lazy(() => import('./FlashcardsPage')),
			agentContext: (path) => `page: Flashcards${cardInFront(path)}`,
		},
	],
	panels: [panel],
	windows: [
		{
			id: QUIZ_WINDOW,
			title: ({ nodeId }) => `Quiz on ${nodeName(nodeId ?? '')}`,
			size: 'wide',
			Component: lazy(() => import('./QuizWindow')),
			agentContext: ({ nodeId }) => `quiz: ${nodeName(nodeId ?? '')} (${nodeId}), ${getQuiz()?.checked ? 'checked, recall.answers has the answers' : 'still being answered, so don’t give answers away'}`,
		},
		{ id: NEW_WINDOW, title: () => 'New Flashcard', size: 'side', Component: lazy(() => import('./NewCardWindow')) },
		{ id: IMPORT_WINDOW, title: () => 'Import Flashcards', size: 'side', Component: lazy(() => import('./ImportWindow')) },
	],
	answers: [
		{
			id: 'recall.card',
			label: 'Make a flashcard',
			icon: GalleryHorizontalEnd,
			run: (text) => openNewCard(getOpenWindows().filter((w) => w.id === 'practice.skill').at(-1)?.params.nodeId ?? '', text),
		},
	],
	commands: [
		{ id: 'view.flashcards', title: 'Open Flashcards', group: 'Navigate', run: () => goToCards('skill') },
		{ id: 'view.flashcards-all', title: 'Open the list of flashcards', group: 'Navigate', when: has, run: () => goToCards('all') },
		{ id: 'recall.new', title: 'Write a flashcard', group: 'Flashcards', when: practises, run: () => openNewCard() },
		{ id: 'recall.import', title: 'Import flashcards from a file…', group: 'Flashcards', run: chooseCardFile },
		panelCommand(panel),
		quizCommand,
	],
	operations: [...recallOperations],
}
