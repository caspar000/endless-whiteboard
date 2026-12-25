/**
 * Who has a board's copy on this device, across windows: every place it is open shares it, and an
 * upload needs it alone (`moveQueue.ts` for a board only this browser has, `server/boardUploads.ts`
 * for edits made offline). Taken by an upload while it is open, the board would lose what is done to
 * it meanwhile.
 *
 * Web Locks need a secure origin, as the service worker does. Without them nothing works offline and
 * uploads go ahead unguarded.
 */
const nameOf = (boardId: string) => `lifeboard:board:${boardId}`

/** How long to wait for whoever has the board to let go. */
const LET_GO_MS = 5_000

/** Keeps the board as open until `until`. Resolves once it has it, or late rather than never. */
export function holdBoard(boardId: string, until: Promise<void>): Promise<void> {
	return new Promise((resolve) => {
		if (!globalThis.navigator?.locks) return resolve()
		const timer = setTimeout(resolve, LET_GO_MS)
		void navigator.locks.request(nameOf(boardId), { mode: 'shared' }, () => {
			clearTimeout(timer)
			resolve()
			return until
		})
	})
}

/** The same, as an effect: returns what lets go. */
export function holdBoardOpen(boardId: string): () => void {
	let release!: () => void
	void holdBoard(boardId, new Promise((resolve) => (release = resolve)))
	return release
}

/** Runs with the board to itself, or returns `false` if it is open somewhere and stays so for `waitMs`. */
export async function withBoardAlone(boardId: string, run: () => Promise<void>, waitMs = LET_GO_MS): Promise<boolean> {
	if (!globalThis.navigator?.locks) {
		await run()
		return true
	}
	let ran = false
	const giveUp = new AbortController()
	const timer = setTimeout(() => giveUp.abort(), waitMs)
	try {
		await navigator.locks.request(nameOf(boardId), { signal: giveUp.signal }, async () => {
			clearTimeout(timer)
			ran = true
			await run()
		})
	} catch (error) {
		if (ran || !giveUp.signal.aborted) throw error
	} finally {
		clearTimeout(timer)
	}
	return ran
}
