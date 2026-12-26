import { whenQuiet } from '@lifeboard/canvas'
import { listSyncCacheRooms } from '@lifeboard/canvas-sync'
import { getExtensionFiles } from '@lifeboard/node-kit'
import { collectAssetRefs } from '@lifeboard/schema'
import type { BoardMeta } from '../boards/boardIndex'
import { getServerBoards } from '../boards/serverBoards'
import type { KvStore, PlatformAdapter } from '../platform/PlatformAdapter'
import { readKeptBoard, syncClosedBoard } from './boardUploads'
import { fetchServerAsset, missingServerAssets } from './serverVault'

/**
 * Every board of the account kept on this device with its files, so all of them open without the
 * server, not only the ones opened here before. The desktop app does this; a browser has neither the
 * room nor the time in the background.
 *
 * Boards first, since they are small, then the files, the newest board's first.
 */

/** What each board's `updatedAt` was when this device last had the board and all its files. */
const KEPT = 'keptBoards'
type Kept = Record<string, number>

/** How long the user must have been still before the next board or file. */
const QUIET_MS = 500

export interface DownloadProgress {
	/** The boards here with their files, by id. `null` until this device has been looked through. */
	kept: ReadonlySet<string> | null
	running: boolean
	/** Something didn't arrive. The next pass tries again. */
	failed: boolean
}

let progress: DownloadProgress = { kept: null, running: false, failed: false }
const listeners = new Set<() => void>()

export const getDownloadProgress = (): DownloadProgress => progress

export function subscribeToDownloadProgress(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

function report(change: Partial<DownloadProgress>): void {
	progress = { ...progress, ...change }
	for (const listener of listeners) listener()
}

let running: { cancel: AbortController; done: Promise<void> } | null = null
/** Asked for during a pass, which may have been past what changed. */
let again = false

/** Fetches what changed since the last time. */
export function downloadBoards(platform: PlatformAdapter): void {
	if (running) again = true
	else {
		again = false
		const cancel = new AbortController()
		const done = downloadAll(platform, cancel.signal)
			.catch((error: unknown) => {
				if (cancel.signal.aborted) return
				report({ failed: true })
				console.error('Lifeboard: could not keep every board on this device.', error)
			})
			.finally(() => {
				running = null
				report({ running: false })
				if (again && !cancel.signal.aborted) downloadBoards(platform)
			})
		running = { cancel, done }
	}
}

/** Stops the downloads and forgets what is here: logging out clears the boards themselves. */
export async function forgetDownloads(kv: KvStore): Promise<void> {
	running?.cancel.abort()
	await running?.done
	await kv.delete(KEPT)
	report({ kept: null, failed: false })
}

async function downloadAll({ kv, blobs }: PlatformAdapter, signal: AbortSignal): Promise<void> {
	const { boards, online } = getServerBoards()
	if (!boards || !online) return
	const wanted = boards.filter((board) => !board.waiting).sort((a, b) => b.updatedAt - a.updatedAt)
	const before = (await kv.get<Kept>(KEPT)) ?? {}
	const here = new Set(await listSyncCacheRooms())
	const kept: Kept = Object.fromEntries(
		wanted.flatMap(({ id }) => (here.has(id) && before[id] !== undefined ? [[id, before[id]]] : []))
	)
	const count = () => report({ kept: new Set(Object.keys(kept)) })
	count()

	const has = new Set(await blobs.list())
	/** The ones to fetch: not here, and the server has them. */
	const missing = async (hashes: Iterable<string>): Promise<string[]> => {
		const absent = [...hashes].filter((hash) => !has.has(hash))
		if (!absent.length) return []
		const nowhere = new Set(await missingServerAssets(absent))
		return absent.filter((hash) => !nowhere.has(hash))
	}
	const fetchFiles = async (hashes: Iterable<string>): Promise<boolean> => {
		let complete = true
		for (const hash of await missing(hashes)) {
			await whenQuiet(QUIET_MS, signal)
			const blob = await fetchServerAsset(hash)
			if (blob) {
				await blobs.put(hash, blob)
				has.add(hash)
			} else complete = false
		}
		return complete
	}

	report({ running: true, failed: false })
	const changed = wanted.filter(({ id, updatedAt }) => kept[id] !== updatedAt)
	const files = new Map<BoardMeta, ReadonlySet<string>>()
	for (const board of changed) {
		await whenQuiet(QUIET_MS, signal)
		const synced = await syncClosedBoard(board.id, blobs, signal)
		const store = synced ? await readKeptBoard(board.id) : {}
		// None at all from a board that is open: it was opened a moment ago, and its turn comes again.
		if (Object.keys(store).length) files.set(board, collectAssetRefs({ store }).hashes)
		else report({ failed: true })
	}
	for (const [board, hashes] of files) {
		if (!(await fetchFiles(hashes))) {
			report({ failed: true })
			continue
		}
		kept[board.id] = board.updatedAt
		await kv.set(KEPT, kept)
		count()
	}
	// The pictures extensions keep outside any board, the journal's for one.
	if (!(await fetchFiles(getExtensionFiles()))) report({ failed: true })
}
