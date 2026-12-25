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
 * for its edits to go up. Only one of the two may work on a board's copy at a time
 * (`boards/boardLock.ts`).
 */

/** How long one board may take to send its edits before the next has its turn. */
const UPLOAD_MS = 30_000
/** How long to try for a board before taking it as open, in which case it sends its own edits. */
const FREE_MS = 250

/** Uploads under way in this window, to be stopped when their board is opened. */
const uploads = new Map<string, AbortController>()

/** The cache an open board reads and writes. One made here and still waiting for the server opens empty. */
export function openBoardCache(boardId: string): SyncCache<TLRecord> {
	const cache = indexedDbSyncCache<TLRecord>(boardId)
	let lastSave: Promise<void> = Promise.resolve()
	let release!: () => void
	const closed = new Promise<void>((resolve) => (release = resolve))
	return {
		async load() {
			uploads.get(boardId)?.abort()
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
		const upload = async () => {
			const stop = new AbortController()
			uploads.set(id, stop)
			try {
				await uploadBoard(id, blobs, stop.signal)
			} catch (error) {
				console.error(`Lifeboard: could not upload the edits of “${board.name}”.`, error)
			} finally {
				uploads.delete(id)
			}
		}
		await withBoardAlone(id, upload, FREE_MS)
	}
}

async function uploadBoard(id: string, blobs: BlobStore, signal: AbortSignal): Promise<void> {
	const cache = indexedDbSyncCache<TLRecord>(id)
	const kept = await cache.load()
	if (!kept) return
	// The files first: a board that arrives before its images shows holes on every other device.
	await uploadMissingFiles(kept.records, blobs)
	if (signal.aborted) return

	let lastSave: Promise<void> = Promise.resolve()
	const store = createTLStore({ schema: createBoardSchema() })
	const client = new SyncClient({
		store,
		socket: new ReconnectingWebSocket(syncUri(id)),
		cache: { load: () => cache.load(), save: (changes) => (lastSave = cache.save(changes)) },
	})
	try {
		await allSent(client, signal)
	} finally {
		client.dispose()
		await lastSave
		store.dispose()
	}
}

/** Until the server has every edit, or it isn't going to. */
function allSent(client: SyncClient<TLRecord>, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer)
			resolve()
		}
		const timer = setTimeout(done, UPLOAD_MS)
		signal.addEventListener('abort', done)
		client.onStatusChange((status) => {
			if (status.status === 'error' || (status.status === 'synced' && status.online && status.unsent === 0)) done()
		})
	})
}
