import { createTLStore, type TLRecord } from '@lifeboard/canvas'
import {
	indexedDbSyncCache,
	listUnsentSyncCacheRooms,
	ReconnectingWebSocket,
	SyncClient,
	type SyncCache,
} from '@lifeboard/canvas-sync'
import { createBoardSchema, emptyBoardRecords } from '@lifeboard/schema'
import { holdBoard, withBoardAlone } from '../boards/boardLock'
import { getServerBoards, isWaitingBoard } from '../boards/serverBoards'
import type { BlobStore } from '../platform/PlatformAdapter'
import { uploadMissingFiles } from './boardAssets'
import { syncUri } from './serverVault'

/**
 * A server board's copy on this device, and sending what a closed one still holds.
 *
 * An open board sends its own edits. One edited offline and closed before the server came back has
 * nobody to send them, so `uploadClosedBoards` opens each such board without a canvas, just long enough
 * for its edits to go up. The desktop app also fetches boards this way (`boardDownloads.ts`). Only one of
 * the two may work on a board's copy at a time (`boards/boardLock.ts`).
 */

/** How long one board may take before the next has its turn. */
const SYNC_MS = 30_000
/** How long to try for a board before taking it as open, in which case it syncs by itself. */
const FREE_MS = 250

/** Closed boards being synced in this window, to be let go of when they are opened. */
const syncing = new Map<string, AbortController>()

/** The cache an open board reads and writes. One made here and still waiting for the server opens empty. */
export function openBoardCache(boardId: string): SyncCache<TLRecord> {
	const cache = indexedDbSyncCache<TLRecord>(boardId)
	let lastSave: Promise<void> = Promise.resolve()
	let release!: () => void
	const closed = new Promise<void>((resolve) => (release = resolve))
	return {
		async load() {
			syncing.get(boardId)?.abort()
			await holdBoard(boardId, closed)
			const kept = await cache.load()
			if (kept || !isWaitingBoard(boardId)) return kept
			// Written down first, or a reload would find what was drawn on it and not the page it is on.
			const records = Object.values(emptyBoardRecords())
			const state = { schema: createBoardSchema().serialize(), base: [] }
			await cache.save({ put: records, remove: [], state })
			return { records, state }
		},
		save: (changes) => (lastSave = cache.save(changes)),
		saveBeforeUnload: (changes) => cache.saveBeforeUnload?.(changes),
		close: () => void lastSave.finally(release),
	}
}

/** A server board's records as kept on this device, by id. */
export async function readKeptBoard(boardId: string): Promise<Record<string, TLRecord>> {
	const kept = await indexedDbSyncCache<TLRecord>(boardId).load()
	return Object.fromEntries((kept?.records ?? []).map((record) => [record.id, record]))
}

let running: Promise<void> | null = null

/** Sends the edits kept here of every board that isn't open, one board at a time. */
export function uploadClosedBoards(blobs: BlobStore): Promise<void> {
	running ??= uploadAll(blobs)
		.catch((error: unknown) => console.error('Lifeboard: could not upload the boards edited offline.', error))
		.finally(() => (running = null))
	return running
}

async function uploadAll(blobs: BlobStore): Promise<void> {
	for (const id of await listUnsentSyncCacheRooms()) {
		const { boards, online } = getServerBoards()
		if (!online) return
		const board = boards?.find((board) => board.id === id)
		if (!board || board.waiting || board.role === 'view') continue
		await syncClosedBoard(id, blobs).catch((error: unknown) =>
			console.error(`Lifeboard: could not upload the edits of “${board.name}”.`, error)
		)
	}
}

/**
 * Brings this device's copy of a closed board and the server's together, or makes the copy. `open` when
 * the board is open somewhere, which does the same by itself, and `false` when it couldn't.
 */
export async function syncClosedBoard(id: string, blobs: BlobStore, cancel?: AbortSignal): Promise<boolean | 'open'> {
	let synced = false
	const alone = await withBoardAlone(
		id,
		async () => {
			const stop = new AbortController()
			const onCancel = () => stop.abort()
			cancel?.addEventListener('abort', onCancel)
			syncing.set(id, stop)
			try {
				if (!cancel?.aborted) synced = await sync(id, blobs, stop.signal)
			} finally {
				syncing.delete(id)
				cancel?.removeEventListener('abort', onCancel)
			}
		},
		FREE_MS
	)
	return alone ? synced : 'open'
}

async function sync(id: string, blobs: BlobStore, signal: AbortSignal): Promise<boolean> {
	const cache = indexedDbSyncCache<TLRecord>(id)
	const kept = await cache.load()
	// The files first: a board that arrives before its images shows holes on every other device.
	if (kept?.state.base.length) await uploadMissingFiles(kept.records, blobs)
	if (signal.aborted) return false

	let lastSave: Promise<void> = Promise.resolve()
	const store = createTLStore({ schema: createBoardSchema() })
	const client = new SyncClient({
		store,
		socket: new ReconnectingWebSocket(syncUri(id)),
		cache: { load: () => cache.load(), save: (changes) => (lastSave = cache.save(changes)) },
	})
	try {
		return await inStep(client, signal)
	} finally {
		client.dispose()
		await lastSave
		store.dispose()
	}
}

/** Until this device and the server have the same, or they aren't going to. */
function inStep(client: SyncClient<TLRecord>, signal: AbortSignal): Promise<boolean> {
	return new Promise((resolve) => {
		const done = (synced: boolean) => {
			clearTimeout(timer)
			resolve(synced)
		}
		const timer = setTimeout(() => done(false), SYNC_MS)
		signal.addEventListener('abort', () => done(false))
		client.onStatusChange((status) => {
			if (status.status === 'error') done(false)
			else if (status.status === 'synced' && status.online && status.unsent === 0) done(true)
		})
	})
}
