import { BOARD_EMBED_TYPE, createNodeShape, getNodeDefinition, setBoardEmbedView } from '@lifeboard/node-kit'
import type { Editor, TLShapeId } from '@lifeboard/canvas'
import { BoardEmbedView, boardEmbedLabel } from './BoardEmbedView'
import { fittedCamera } from './LiveBoard'

export { embeddableBoards, setEmbedHost } from './embedHost'
export { setOpenBoardStore } from './openBoards'

/** Hands node-kit's embed type the app's drawing of it. Called once, from the composition root. */
export function installBoardEmbedView(): void {
	setBoardEmbedView({ Component: BoardEmbedView, label: boardEmbedLabel, fittedCamera })
}

/** Puts an embed of `boardId` on the board, centred on `point` (page space), selected, in one undo step. */
export function insertBoardEmbed(editor: Editor, boardId: string, point: { x: number; y: number }): TLShapeId | undefined {
	const def = getNodeDefinition(BOARD_EMBED_TYPE)
	if (!def) return undefined
	let id: TLShapeId | undefined
	editor.run(() => {
		editor.markHistoryStoppingPoint('embed board')
		id = createNodeShape(editor, def, point, { boardId })
		editor.select(id)
	})
	return id
}
