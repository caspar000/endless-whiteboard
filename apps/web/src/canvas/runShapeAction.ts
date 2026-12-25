import type { Editor, TLShape } from '@lifeboard/canvas'
import type { ShapeAction } from '@lifeboard/node-kit'

/** One extension's bad action must not take the menu, or the board, down. */
export function runShapeAction(action: ShapeAction, editor: Editor, shape: TLShape): void {
	try {
		action.run({ editor, shape })
	} catch (error) {
		console.error(`Extension action "${action.id}" failed`, error)
	}
}
