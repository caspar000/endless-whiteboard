import { atom, type Editor, type TLShapeId } from '@lifeboard/canvas'

/**
 * The embed being worked inside (docs/metaboard-plan.md, phase 3): the board it is on, its own editor,
 * and the embed. One at a time, app-wide: only the board in front can be worked on.
 */
export interface EnteredEmbed {
	outer: Editor
	inner: Editor
	shapeId: TLShapeId
}

const entered = atom<EnteredEmbed | null>('lifeboard:entered-embed', null)

export function getEnteredEmbed(): EnteredEmbed | null {
	return entered.get()
}

export function setEnteredEmbed(next: EnteredEmbed | null): void {
	entered.set(next)
}

/**
 * The editor that keys, commands and the dock act on for a board: the embed's while one is entered on
 * it, the board's own otherwise.
 */
export function focusedEditorOf(editor: Editor): Editor {
	const current = entered.get()
	return current?.outer === editor ? current.inner : editor
}

/** Where an entered embed's dock goes: the place the board's own dock leaves for it. */
export const embedDockSlot = atom<HTMLElement | null>('lifeboard:embed-dock-slot', null)

/**
 * The embed whose editing is picking another board for it ("Change board"), rather than working inside
 * it. Cleared as editing ends.
 */
export const pickingEmbed = atom<TLShapeId | null>('lifeboard:picking-embed', null)
