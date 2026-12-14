import { useSyncExternalStore } from 'react'
import { isSharedWithMe, type BoardMeta } from '../../boards/boardIndex'

/**
 * What an embed needs from the app around the canvas: the boards it can show, and a way to open one.
 * `App` keeps it current (`setEmbedHost`); the embeds read it.
 */
export interface EmbedHost {
	boards: readonly BoardMeta[]
	/** Whether the board list is still loading: a board missing from it may yet arrive. */
	loading: boolean
	open: (boardId: string) => void
}

let host: EmbedHost = { boards: [], loading: true, open: () => {} }
const listeners = new Set<() => void>()

export function setEmbedHost(next: EmbedHost): void {
	host = next
	for (const listener of listeners) listener()
}

export function getEmbedHost(): EmbedHost {
	return host
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export function useEmbedHost(): EmbedHost {
	return useSyncExternalStore(subscribe, getEmbedHost)
}

const vaultOf = (board: BoardMeta) => board.vault ?? 'local'

/**
 * The boards an embed on `current` may show: those in its own vault, so the embed works wherever the
 * board opens, leaving out `current` itself and boards shared from elsewhere (docs/metaboard-plan.md).
 * None for a board shared with this account: its vault isn't ours to list.
 */
export function embeddableBoards(boards: readonly BoardMeta[], current: BoardMeta | undefined): BoardMeta[] {
	if (!current || isSharedWithMe(current)) return []
	return boards.filter((b) => b.id !== current.id && !isSharedWithMe(b) && vaultOf(b) === vaultOf(current))
}
