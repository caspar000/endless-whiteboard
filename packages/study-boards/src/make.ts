import { getBoardBridge } from '@lifeboard/node-kit'
import type { Editor } from '@lifeboard/canvas'
import { drawSlides, type Slide } from './slides'
import { studyBoards, type StudyBoard } from './store'
import { drawMap, type Topic } from './topics/map'

/** A new board, open, holding what `draw` puts on it. `null` when boards can't be reached. */
async function newBoard(name: string, kind: StudyBoard['kind'], nodeId: string, draw: (editor: Editor) => void): Promise<StudyBoard | null> {
	const boards = getBoardBridge()
	const board = await boards?.create(name)
	const editor = board && (await boards?.open(board.id))
	if (!board || !editor) return null
	draw(editor)
	const fit = () => {
		const all = editor.getCurrentPageBounds()
		// All of it, but no nearer than life size: a map of one topic would fill the screen.
		if (all) editor.zoomToBounds(all, 1)
	}
	fit()
	// Again once the board has said what its bars cover.
	setTimeout(fit, 150)
	const record: StudyBoard = { id: board.id, kind, name, nodeId, at: Date.now() }
	if (nodeId) studyBoards.put(record)
	return record
}

export async function makeSlides(name: string, slides: readonly Slide[], nodeId = '', byClaude = false): Promise<{ board: StudyBoard; tooLong: string[] } | null> {
	let tooLong: string[] = []
	const board = await newBoard(name, 'slides', nodeId, (editor) => void ({ tooLong } = drawSlides(editor, slides, byClaude)))
	return board && { board, tooLong }
}

export const makeMap = (name: string, branches: readonly Topic[], nodeId = ''): Promise<StudyBoard | null> =>
	newBoard(name, 'map', nodeId, (editor) => {
		const middle = drawMap(editor, name, branches, { x: 0, y: 0 })
		// One to write shows its button for the first topic.
		if (!branches.length) editor.select(middle)
	})

const slide = (title: string, points: string[] = []): Slide => ({ title, text: '', points, from: '', link: '' })
/** A deck to write yourself: the first slide, and one to say something on. */
export const startSlides = (name = 'New Slides', nodeId = '') => makeSlides(name, [slide(name), slide('A Slide', ['Double-click to write', 'Copy a slide with ⌘D'])], nodeId)
export const BLANK_SLIDE = slide('New Slide', ['Double-click to write'])
export const startMap = (name = 'New Mind Map', nodeId = '') => makeMap(name, [], nodeId)
