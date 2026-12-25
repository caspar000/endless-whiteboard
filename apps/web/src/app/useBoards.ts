import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
	createBoard,
	isSharedWithMe,
	listBoards,
	renameBoard,
	setBoardFavorite,
	setBoardLook,
	type BoardLookPatch,
	type BoardMeta,
	UNTITLED_BOARD,
} from '../boards/boardIndex'
import { deleteBoard } from '../boards/deleteBoard'
import { forgetUntouched } from '../boards/untouchedBoards'
import { forgetMove, getMoves, subscribeToMoves, type MoveJob } from '../boards/moveQueue'
import {
	changeServerBoard,
	getServerBoards,
	makeServerBoard,
	refreshServerBoards,
	removeServerBoard,
	removeUntouchedBoard,
	subscribeToServerBoards,
	type BoardPatch,
} from '../boards/serverBoards'
import { deleteBoardThumbnail } from '../persistence/thumbnails'
import { desktop } from '../desktop/desktop'
import type { KvStore } from '../platform/PlatformAdapter'
import { usePlatform } from '../platform/PlatformContext'
import { downloadBoards } from '../server/boardDownloads'
import { uploadClosedBoards } from '../server/boardUploads'
import { syncVaultSettings } from './vaultSettings'

export interface BoardsApi {
	boards: BoardMeta[]
	/** The ones only this browser has. With a server they are on their way to it (boards/moveQueue.ts). */
	localBoards: BoardMeta[]
	loading: boolean
	/** Whether a server vault answered. */
	hasServer: boolean
	/**
	 * Whether this device has a server vault it can't reach now. Its boards are still listed, as last
	 * seen, and open from their copies here; what is done to them goes up when the server is back.
	 */
	serverOffline: boolean
	create(name?: string): Promise<BoardMeta>
	rename(id: string, name: string): Promise<void>
	setFavorite(id: string, favorite: boolean): Promise<void>
	/** Sets or clears the board's colour and icon. */
	setLook(id: string, patch: BoardLookPatch): Promise<void>
	remove(id: string): Promise<void>
	/**
	 * Deletes a server board left untouched (DARK-12), if the server finds it still is. Resolves whether
	 * it went.
	 */
	removeUntouchedServerBoard(id: string): Promise<boolean>
	refresh(): Promise<void>
}

const byRecent = (a: BoardMeta, b: BoardMeta) => b.updatedAt - a.updatedAt

/** By id: a board half-way through its upload is briefly on both sides, and is still one board. */
const together = (local: readonly BoardMeta[], server: readonly BoardMeta[] | null) =>
	[...new Map([...local, ...(server ?? [])].map((board) => [board.id, board])).values()].sort(byRecent)

/** Every board as it is now, for a caller outside React: a render's list can be one change behind. */
export const readBoards = async (kv: KvStore): Promise<BoardMeta[]> => together(await listBoards(kv), getServerBoards().boards)

/** How often a server that can't be reached is asked again. A restarted one says nothing when it's back. */
const RETRY_MS = 10_000
/** How long the list has to settle before the desktop app fetches what is new in it. */
const SETTLE_MS = 1_000
/** How often the desktop app looks for boards changed elsewhere, to have them if the connection goes. */
const KEEP_UP_MS = 5 * 60_000

/**
 * Every board the app can open. With a server vault that is the server's (boards/serverBoards.ts), and
 * without one this browser's.
 */
export function useBoards(): BoardsApi {
	const platform = usePlatform()
	const [localBoards, setLocal] = useState<BoardMeta[]>([])
	const { boards: server, online, unsent } = useSyncExternalStore(subscribeToServerBoards, getServerBoards)
	const [loading, setLoading] = useState(true)

	const refreshServer = useCallback(async () => {
		await refreshServerBoards(platform.kv)
		if (!getServerBoards().online) return
		void uploadClosedBoards(platform.blobs)
		await syncVaultSettings().catch((error: unknown) => console.error('Lifeboard: could not read the vault’s settings.', error))
	}, [platform])

	const refresh = useCallback(async () => {
		await Promise.all([listBoards(platform.kv).then(setLocal), refreshServer()])
	}, [platform, refreshServer])

	useEffect(() => {
		void refresh().finally(() => setLoading(false))
	}, [refresh])

	// Another device may have added, renamed or deleted a board. A board list needs no live push;
	// coming back to the window, or back online, is when it matters.
	useEffect(() => {
		const onFocus = () => void refreshServer()
		window.addEventListener('focus', onFocus)
		window.addEventListener('online', onFocus)
		return () => {
			window.removeEventListener('focus', onFocus)
			window.removeEventListener('online', onFocus)
		}
	}, [refreshServer])

	const behind = server !== null && (!online || unsent > 0)
	useEffect(() => {
		if (!behind) return
		const timer = setInterval(() => void refreshServer(), RETRY_MS)
		return () => clearInterval(timer)
	}, [behind, refreshServer])

	const hasServer = server !== null
	useEffect(() => {
		if (!desktop || !hasServer) return
		const timer = setInterval(() => void refreshServer(), KEEP_UP_MS)
		return () => clearInterval(timer)
	}, [hasServer, refreshServer])

	useEffect(() => {
		if (!desktop || !server || !online) return
		const timer = setTimeout(() => downloadBoards(platform), SETTLE_MS)
		return () => clearTimeout(timer)
	}, [server, online, platform])

	const boards = useMemo(() => together(localBoards, server), [localBoards, server])
	const isServerBoard = useCallback((id: string) => getServerBoards().boards?.some((b) => b.id === id) ?? false, [])
	const refreshLocal = useCallback(async () => setLocal(await listBoards(platform.kv)), [platform])

	const create = useCallback(
		async (name = UNTITLED_BOARD) => {
			if (getServerBoards().boards) return makeServerBoard(platform.kv, name)
			const board = await createBoard(platform.kv, name)
			await refresh()
			return board
		},
		[platform, refresh]
	)

	const change = useCallback(
		async (id: string, patch: BoardPatch, locally: () => Promise<void>) => {
			if (isServerBoard(id)) return changeServerBoard(platform.kv, id, patch)
			await locally()
			await refreshLocal()
		},
		[platform, isServerBoard, refreshLocal]
	)

	const rename = useCallback(
		async (id: string, name: string) => {
			// Any rename keeps the board, even back to the name it had (boards/untouchedBoards.ts).
			await forgetUntouched(platform.kv, id)
			await change(id, { name }, () => renameBoard(platform.kv, id, name))
		},
		[platform, change]
	)

	const setFavorite = useCallback(
		(id: string, favorite: boolean) => change(id, { favorite }, () => setBoardFavorite(platform.kv, id, favorite)),
		[platform, change]
	)

	const setLook = useCallback(
		async (id: string, patch: BoardLookPatch) => {
			await forgetUntouched(platform.kv, id)
			await change(id, patch, () => setBoardLook(platform.kv, id, patch))
		},
		[platform, change]
	)

	const remove = useCallback(
		async (id: string) => {
			const board = getServerBoards().boards?.find((b) => b.id === id)
			if (board) {
				// One shared from another vault is not ours to delete: it just leaves this account's list.
				await removeServerBoard(platform.kv, id, isSharedWithMe(board) ? 'leave' : 'delete')
				await deleteBoardThumbnail(platform.kv, id)
			} else {
				await forgetMove(platform.kv, id)
				await deleteBoard(platform, id)
				await refreshLocal()
			}
			await forgetUntouched(platform.kv, id)
		},
		[platform, refreshLocal]
	)

	const removeUntouchedServerBoard = useCallback(
		async (id: string) => {
			// One still waiting here has nothing on it anywhere else; the server looks again as it deletes.
			const waiting = getServerBoards().boards?.find((b) => b.id === id)?.waiting
			if (waiting) await removeServerBoard(platform.kv, id, 'ifUntouched')
			const deleted = waiting || (await removeUntouchedBoard(platform.kv, id))
			if (deleted) await deleteBoardThumbnail(platform.kv, id)
			await forgetUntouched(platform.kv, id)
			return deleted
		},
		[platform]
	)

	// Memoized deliberately, not as micro-optimisation: a fresh object literal here would change
	// identity on every render, re-running every consumer effect that depends on the API — which is
	// exactly how the first-run demo seeding used to cancel itself before it could navigate.
	return useMemo(
		() => ({
			boards,
			localBoards,
			loading,
			hasServer: server !== null && online,
			serverOffline: server !== null && !online,
			create,
			rename,
			setFavorite,
			setLook,
			remove,
			removeUntouchedServerBoard,
			refresh,
		}),
		[boards, localBoards, loading, server, online, create, rename, setFavorite, setLook, remove, removeUntouchedServerBoard, refresh]
	)
}

/** The boards on their way from this browser to the server, live. */
export function useMoves(): readonly MoveJob[] {
	return useSyncExternalStore(subscribeToMoves, getMoves)
}
