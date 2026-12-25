import { react, type Editor, type TLPageId } from '@lifeboard/canvas'
import { getQuickLook } from './quickLook'

/**
 * Where a server board was last looked at on this device: its page, and the camera on it.
 *
 * A board kept in this browser has that from tldraw's own persistence. A server board's store comes
 * from the sync connection, which carries only the board and keeps nothing of the view, so it opened at
 * the origin every time. The camera is this device's business, never the board's, so it is kept in
 * `localStorage` and never synced: another device opens the board where *it* last was.
 */
const keyOf = (boardId: string) => `lifeboard:camera:${boardId}`

interface SavedView {
	page: string
	x: number
	y: number
	z: number
}

function read(boardId: string): SavedView | null {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(keyOf(boardId)) ?? 'null')
		if (!saved || typeof saved !== 'object') return null
		const { page, x, y, z } = saved as Partial<SavedView>
		if (typeof page !== 'string' || ![x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n)) || z! <= 0) return null
		return { page, x: x!, y: y!, z: z! }
	} catch {
		return null
	}
}

/** How long the camera must keep still before it is written: a pan writes once, not every frame. */
const SAVE_MS = 400

/**
 * Puts the board back where it was looked at, then keeps that up to date. Returns the stop, which
 * writes the view one last time. Stop it after quick look is closed, so the camera saved is the board's
 * and not a preview's.
 *
 * `restore` is off for a board kept in this browser, which has put itself back already. Its view is
 * still written down, for when the board goes up to a server.
 */
export function keepBoardCamera(editor: Editor, boardId: string, { restore }: { restore: boolean }): () => void {
	const saved = restore ? read(boardId) : null
	if (saved) {
		const page = saved.page as TLPageId
		if (page !== editor.getCurrentPageId() && editor.getPage(page)) editor.setCurrentPage(page)
		if (page === editor.getCurrentPageId()) editor.setCamera({ x: saved.x, y: saved.y, z: saved.z }, { immediate: true })
	}

	const save = () => {
		// While quick look is open the camera is on the preview; the board's is the one it will go back to.
		const camera = getQuickLook(editor)?.camera ?? editor.getCamera()
		try {
			localStorage.setItem(keyOf(boardId), JSON.stringify({ page: editor.getCurrentPageId(), x: camera.x, y: camera.y, z: camera.z }))
		} catch {
			// Storage full or off: the board opens at the origin next time, as it did before.
		}
	}
	let timer: ReturnType<typeof setTimeout> | undefined
	const stop = react('lb:keep-board-camera', () => {
		editor.getCamera()
		editor.getCurrentPageId()
		clearTimeout(timer)
		timer = setTimeout(save, SAVE_MS)
	})
	return () => {
		stop()
		clearTimeout(timer)
		save()
	}
}
