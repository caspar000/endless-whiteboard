import { collectAssetRefs, createBoardSchema } from '@lifeboard/schema'
import { createTLStore, loadSnapshot, type TLStoreSnapshot } from '@lifeboard/canvas'
import { waitForAssetUploads } from '../persistence/assetStore'
import { clearPendingRestore, takePendingRestore } from '../persistence/pendingRestore'
import {
	deleteTldrawDocument,
	readBoardSnapshotResult,
	waitForPersistFlush,
	type RawBoardSnapshot,
} from '../persistence/tldrawLocalDb'
import { loadBoardThumbnail } from '../persistence/thumbnails'
import type { PlatformAdapter } from '../platform/PlatformAdapter'
import {
	createServerBoard,
	getServerBoard,
	missingServerAssets,
	uploadServerAsset,
	uploadServerThumbnail,
} from '../server/serverVault'
import { getBoard, removeBoardFromIndex, type BoardMeta } from './boardIndex'
import { inServerOrder, noteServerBoard } from './serverBoards'

/**
 * Uploading a board that is only in this browser: one made before there was a server, or imported from a
 * backup. It keeps its id, so open tabs, thumbnails and links follow it, and the server has all of it,
 * records and files, before the copy here goes. An upload that fails partway leaves the board as it was.
 */

/** The board as it is stored: on disk, or as an import waiting for its first open. */
async function readLocalBoard(platform: PlatformAdapter, board: BoardMeta): Promise<RawBoardSnapshot> {
	await waitForAssetUploads()
	await waitForPersistFlush()
	const result = await readBoardSnapshotResult(board.id)
	if (result.status === 'ok') return result.snapshot
	if (result.status === 'unreadable') throw new Error(`“${board.name}” could not be read. Is it open in another tab?`)
	// Never opened: either an import still waiting for its first open, or a genuinely empty board.
	return (await takePendingRestore(platform.kv, board.id)) ?? { store: {}, schema: null }
}

/**
 * Brought up to today's schema here rather than on the server: the store migrations (retired node
 * types and the like) run on load, and the server stores what it is given.
 */
function migrate(snapshot: RawBoardSnapshot): TLStoreSnapshot {
	const store = createTLStore({ schema: createBoardSchema() })
	if (snapshot.schema) loadSnapshot(store, snapshot as unknown as TLStoreSnapshot)
	return store.getStoreSnapshot('document')
}

/** Where an upload has got to, for the progress the board list and sidebar show. */
export type MoveStage = 'files' | 'board' | 'finishing'
export type MoveProgress = (stage: MoveStage, filesDone?: number, filesTotal?: number) => void

/**
 * The board must not be open: an edit made after it is read would be lost with the copy here.
 *
 * Safe to run again after an interruption (a reload, a dropped connection): a board the server
 * already has is not sent twice, and files the server has are skipped. The local copy goes only once
 * the server has the board.
 */
export async function moveBoardToServer(
	platform: PlatformAdapter,
	boardId: string,
	progress: MoveProgress = () => {}
): Promise<void> {
	const uploaded = await getServerBoard(boardId)
	if (uploaded) await inServerOrder(() => noteServerBoard(platform.kv, uploaded))
	else {
		// As it is now: it may have been renamed since it was queued, or deleted.
		const board = await getBoard(platform.kv, boardId)
		if (!board) return
		const snapshot = migrate(await readLocalBoard(platform, board))

		// The files first: a board that arrives before its images shows holes on every other device.
		const hashes = [...collectAssetRefs(snapshot as unknown as RawBoardSnapshot).hashes]
		const missing = hashes.length ? await missingServerAssets(hashes) : []
		progress('files', 0, missing.length)
		for (const [i, hash] of missing.entries()) {
			const blob = await platform.blobs.get(hash)
			// A damaged file holds up nothing: the board moves, and this device keeps its copy.
			if (blob && !(await uploadServerAsset(hash, blob))) {
				console.warn(`Lifeboard: the server refused a damaged file of “${board.name}” (${hash}).`)
			}
			progress('files', i + 1, missing.length)
		}

		progress('board')
		// A board never opened has no records worth sending; the server makes it an empty board.
		const content = Object.keys(snapshot.store).length ? snapshot : undefined
		await inServerOrder(async () => {
			const created = await createServerBoard(board.name, board.id, {
				snapshot: content,
				favorite: board.favorite === true,
				createdAt: board.createdAt,
				updatedAt: board.updatedAt,
				...(board.color ? { color: board.color } : {}),
				...(board.icon ? { icon: board.icon } : {}),
			})
			await noteServerBoard(platform.kv, created)
		})
		// The preview goes with it, so the card has a picture on every device straight away.
		for (const theme of ['light', 'dark'] as const) {
			const thumbnail = await loadBoardThumbnail(platform.kv, board.id, theme)
			if (thumbnail) await uploadServerThumbnail(board.id, theme, thumbnail)
		}
	}

	progress('finishing')
	await removeBoardFromIndex(platform.kv, boardId)
	await clearPendingRestore(platform.kv, boardId)
	// The blobs stay: this browser's store is now the server board's cache.
	void deleteTldrawDocument(boardId)
}
