import { boardIdOf } from '@lifeboard/node-kit'
import { atom, type Editor } from '@lifeboard/canvas'

/**
 * The editor of the view in front: the tab on screen, or the focused pane of a split. Told by the shell
 * as the focus moves (app/App.tsx's `focusOnly`), and left as it was while no board has the focus.
 */
export const frontEditor = atom<Editor | null>('lifeboard:front-editor', null)

/**
 * Whether `editor` gives way to another view of its board that is in front. A board open in two tabs
 * has an editor in each, and a panel opened on one of its shapes belongs to the one being worked in.
 */
export function givesWayTo(editor: Editor, front: Editor | null): boolean {
	return front !== null && front !== editor && boardIdOf(front) === boardIdOf(editor)
}
