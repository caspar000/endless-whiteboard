import { clearSyncCache, listSyncCacheRooms, listUnsentSyncCacheRooms } from '@lifeboard/canvas-sync'
import { forgetCollections } from '../app/collections'
import { forgetExtensionStores } from '../app/extensionStores'
import { forgetFeeds } from '../app/feeds'
import { forgetJournal } from '../app/journal'
import { forgetUnsentSettings } from '../app/unsentSetting'
import { getMoves } from '../boards/moveQueue'
import {
	forgetServerBoards,
	getServerBoards,
	othersWaitingBoards,
	refreshServerBoards,
	unsentBoardChanges,
} from '../boards/serverBoards'
import type { KvStore, PlatformAdapter } from '../platform/PlatformAdapter'
import { forgetCurrentAccount } from './accounts'
import { forgetDownloads } from './boardDownloads'
import { uploadClosedBoards } from './boardUploads'

/** How long logging out waits for what is still on its way to the server. */
const FINISH_MS = 15_000

/**
 * Sends what this device still holds of the account's boards, and resolves how many boards have
 * something the server didn't take in time. Logging out would lose it.
 */
export async function finishUploads({ kv, blobs }: PlatformAdapter): Promise<number> {
	const deadline = Date.now() + FINISH_MS
	const within = (work: Promise<unknown>) =>
		Promise.race([work, new Promise((resolve) => setTimeout(resolve, Math.max(0, deadline - Date.now())))])
	for (;;) {
		const left = await boardsLeft()
		if (!left || Date.now() >= deadline) return left
		await within(refreshServerBoards(kv).then(() => uploadClosedBoards(blobs)))
		// An open board sends its own edits, and writes down that they went a moment later.
		await within(new Promise((resolve) => setTimeout(resolve, 500)))
	}
}

async function boardsLeft(): Promise<number> {
	const mine = new Set(getServerBoards().boards?.map((board) => board.id))
	const edited = (await listUnsentSyncCacheRooms()).filter((id) => mine.has(id))
	const goingUp = getMoves().filter((job) => !job.error).map((job) => job.board.id)
	return new Set([...unsentBoardChanges(), ...edited, ...goingUp]).size
}

/**
 * Logs out, and leaves nothing of the account's boards on this device: the copies kept for offline
 * use, the remembered board list and changes to it, the feeds' sources and categories, the rankings and
 * backlogs, the daily pages, and what the extensions keep. The next person to use this browser starts clean.
 */
export async function logOut(kv: KvStore): Promise<void> {
	try {
		forgetFeeds()
		forgetCollections()
		forgetJournal()
		forgetExtensionStores()
		forgetUnsentSettings()
		await forgetDownloads(kv)
		const others = new Set(othersWaitingBoards())
		for (const room of await listSyncCacheRooms()) if (!others.has(room)) await clearSyncCache(room)
		await forgetServerBoards(kv)
		await forgetCurrentAccount(kv)
	} finally {
		await fetch('/logout', { method: 'POST' }).catch(() => {})
		location.assign('/login')
	}
}
