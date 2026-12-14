import { atom, type TLStore } from '@lifeboard/canvas'

/**
 * The stores of the boards open in tabs, by board id. A live embed of one of them copies from its
 * store rather than loading the board a second time (docs/metaboard-plan.md). Told by the shell as
 * each board's editor arrives and leaves.
 */
const stores = atom<ReadonlyMap<string, TLStore>>('lifeboard:open-board-stores', new Map())

export function setOpenBoardStore(boardId: string, store: TLStore | null): void {
	const next = new Map(stores.get())
	if (store) next.set(boardId, store)
	else next.delete(boardId)
	stores.set(next)
}

export function openBoardStore(boardId: string): TLStore | null {
	return stores.get().get(boardId) ?? null
}
