import type { Editor } from '@lifeboard/canvas'
import { createNodeShape, getBoardBridge, getNodeDefinition } from '@lifeboard/node-kit'
import { NOTE_NODE_TYPE } from '@lifeboard/note-markdown'
import { useEffect, useMemo, useRef } from 'react'
import type { BoardMeta } from '../boards/boardIndex'
import { desktop } from './desktop'

/** The space between a captured note and what is above it. */
const GAP = 40

/**
 * Puts a captured note under everything on the board, by its left edge, so it lands on nothing and the
 * next one lands under it. Not an undo step: ⌘Z on a board should not take away what was sent to it from
 * another app.
 */
export function addCapturedNote(editor: Editor, text: string): void {
	const def = getNodeDefinition(NOTE_NODE_TYPE)
	if (!def) throw new Error('Notes are not available.')
	const content = editor.getCurrentPageBounds()
	const { w, h } = def.defaultSize
	const corner = content ? { x: content.minX, y: content.maxY + GAP } : { x: 0, y: 0 }
	editor.run(() => createNodeShape(editor, def, { x: corner.x + w / 2, y: corner.y + h / 2 }, { md: text }), { history: 'ignore' })
}

/**
 * The page's part in quick capture: tells the desktop app which boards there are, and writes the notes
 * that come from its box. A board that isn't open is opened behind the one on screen, and closed again.
 */
export function useQuickCapture(options: {
	boards: readonly BoardMeta[]
	hasTab: (boardId: string) => boolean
	closeTab: (boardId: string) => void
}): void {
	const now = useRef(options)
	now.current = options

	const offered = useMemo(
		() => options.boards.filter((board) => board.role !== 'view').map(({ id, name }) => ({ id, name })),
		[options.boards]
	)
	useEffect(() => desktop?.capture?.setBoards(offered), [offered])

	useEffect(
		() =>
			desktop?.capture?.onAdd(async (boardId, text) => {
				const wasOpen = now.current.hasTab(boardId)
				const editor = await getBoardBridge()?.mount?.(boardId)
				if (!editor) throw new Error('That board couldn’t be opened. Your text is still here.')
				addCapturedNote(editor, text)
				if (!wasOpen) now.current.closeTab(boardId)
			}),
		[]
	)
}
