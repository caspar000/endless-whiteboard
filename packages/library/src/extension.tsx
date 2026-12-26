import { boardIdOf, panelCommand, type BoardPanel, type Command, type Extension, type ShapeAction } from '@lifeboard/node-kit'
import { LEARNING, rootsOn } from '@lifeboard/skill-tree'
import type { TLShapeId } from '@lifeboard/canvas'
import { Library as LibraryIcon } from 'lucide-react'
import { lazy } from 'react'
import { addBook } from './add'
import { booksOn, sourceOfFile } from './boardBooks'
import { linkTo, openLink } from './links'
import { goToSource, LIBRARY_PAGE, LIBRARY_PANEL, SOURCE_WINDOW } from './open'
import { libraryCommands, libraryOperations } from './operations'
import { libraryLinks, librarySources, putOnBoard } from './store'

export const LIBRARY_EXTENSION_ID = 'lifeboard.library'

const fileOf = (shape: { type: string }): string => (shape.type === 'node.book' ? (shape as { props?: { fileSrc?: string } }).props?.fileSrc : '') ?? ''

/** A book on a board and one in the Library share their file, and each keeps its own place. */
const addFromBoard: ShapeAction = {
	id: 'library.add',
	label: 'Add to the Library',
	icon: LibraryIcon,
	onBar: true,
	appliesTo: (shape) => {
		const fileSrc = fileOf(shape)
		return !!fileSrc && !sourceOfFile(fileSrc)
	},
	run: ({ editor, shape }) => {
		const book = editor.getShape(shape.id as TLShapeId)
		if (book?.type !== 'node.book' || !book.props.fileSrc) return
		const id = addBook(book.props)
		putOnBoard(id, boardIdOf(editor))
		goToSource(id)
	},
}

const showFromBoard: ShapeAction = {
	id: 'library.show',
	label: 'Show in the Library',
	icon: LibraryIcon,
	appliesTo: (shape) => !!sourceOfFile(fileOf(shape)),
	run: ({ shape }) => {
		const source = sourceOfFile(fileOf(shape))
		if (source) goToSource(source.id)
	},
}

const panel: BoardPanel = {
	id: LIBRARY_PANEL,
	label: 'Library',
	icon: LibraryIcon,
	group: LEARNING,
	page: LIBRARY_PAGE,
	shows: ({ id, editor }) => !!rootsOn(editor) || booksOn(editor).length > 0 || librarySources.all().some((s) => s.boards.includes(id)),
	Component: lazy(() => import('./LibraryPage').then((m) => ({ default: m.LibraryPanel }))),
	agentContext: () => 'beside the board: the Library, with the sources of this board',
}

const commands: Command[] = [
	{
		id: 'view.library',
		title: 'Open the Library',
		group: 'Navigate',
		run: () => {
			window.location.hash = `#/${LIBRARY_PAGE}`
		},
	},
	panelCommand(panel),
	...libraryCommands,
]

/**
 * The Library: what you learn from, and where in it each skill is taught (docs/learning-plan.md). A page,
 * a window and a part of every skill's window. It has no node types, so the server needs no part of it.
 */
export const libraryExtension: Extension = {
	id: LIBRARY_EXTENSION_ID,
	name: 'Library',
	icon: LibraryIcon,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'Keep the books, videos and articles you learn from, and open each one where a skill is taught.',
	details: [
		'Add a book’s file, a video, an article or the title of a book you have on paper. A skill’s window then lists where it is taught, and opens a PDF at those pages only, a video from its start to its end, or a saved article at its section. “Whole book” shows the rest.',
		'What your syllabi already cite is read from them: an item called “The break (Card College 1, ch. 1, p. 28)” is a link once a source goes by the name Card College 1. The Library’s page lists the books they cite that it doesn’t have.',
		'An article is saved as its words, and its pictures where the site lets them be read. Saving one needs your server. A video plays from its own site.',
		'Choose for each source whether the agent may read it. It reads the pages you ask about and cites them with links that open them. It can propose a source’s title, author, other names and page numbers, for you to accept. “Show its skills on the tree” makes them stand out on a board.',
		'A book that is on a board goes into the Library without uploading it again: select it and press “Add to the Library”, or press Add beside it in the Library, which lists the books on your open boards.',
		'On a board with a skill tree or a book, the Learning button opens the Library beside it, with the books on it and the sources that teach that tree. A source you add there is put on that board, and is still one of the Library’s, so other boards can have it too.',
		'Switching the Library off hides its page and its part of a skill’s window. What is in it stays in your vault.',
	],
	nodes: [],
	stores: [librarySources, libraryLinks],
	pages: [{ id: LIBRARY_PAGE, label: 'Library', icon: LibraryIcon, group: LEARNING, Component: lazy(() => import('./LibraryPage')), agentContext: () => 'page: the Library' }],
	panels: [panel],
	windows: [
		{
			id: SOURCE_WINDOW,
			title: (params) => librarySources.one(params.source ?? '')?.title ?? params.name ?? 'Source',
			size: 'wide',
			Component: lazy(() => import('./SourceWindow')),
			agentContext: ({ source, name, where, from, to, chapter, heading }) =>
				`${source ? 'open source' : 'open, not in the Library'}: ${name}${where ? `, ${where}` : ''}${source ? ` (library.read source ${source}, link ${linkTo(source, { from: Number(from), to: Number(to), within: heading || chapter || '' })})` : ''}`,
		},
	],
	commands,
	actions: [addFromBoard, showFromBoard],
	operations: libraryOperations,
	openLink,
}
