import { collectAssetRefs } from '@lifeboard/schema'
import type { FastifyBaseLogger } from 'fastify'
import type { AssetFiles } from './assets.ts'
import type { Rooms } from './rooms.ts'
import type { Vault } from './vault.ts'

/** A day: long enough for an upload that lands before the record pointing at it. */
const GRACE_MS = 24 * 60 * 60 * 1000

export type GcResult = { deleted: number } | { skipped: string }

/**
 * Mark-and-sweep over the vault's asset files, with the app's rule (`boards/deleteBoard.ts`): when in
 * doubt, keep the file. A board that can't be read, or an asset record still waiting for its upload,
 * means we can't say what is referenced, so nothing is swept that day. And nothing younger than a day
 * is swept at all, because a client uploads before the record that points at it reaches the room.
 */
export function collectGarbage(vault: Vault, rooms: Rooms, assets: AssetFiles, now = Date.now()): GcResult {
	const referenced = new Set<string>()
	for (const board of vault.all()) {
		let snapshot
		try {
			snapshot = rooms.readSnapshot(board.id)
		} catch (error) {
			return { skipped: `board ${board.id} could not be read: ${String(error)}` }
		}
		if (!snapshot) continue
		const refs = collectAssetRefs(snapshot)
		if (refs.pending) return { skipped: `board ${board.id} has an image still uploading` }
		for (const hash of refs.hashes) referenced.add(hash)
	}
	// The daily pages' food photos (DARK-17) are kept by the vault, not by any board.
	for (const pages of vault.settingInEveryVault('dailyPages')) for (const hash of dailyPhotoHashes(pages)) referenced.add(hash)
	// So are the pictures and the drawings on the notebook's paper.
	for (const sheets of vault.settingInEveryVault('journalSheets')) for (const hash of sheetHashes(sheets)) referenced.add(hash)

	// And the items of each list someone made.
	for (const lists of vault.settingInEveryVault('lists')) for (const hash of listHashes(lists)) referenced.add(hash)

	let deleted = 0
	for (const { hash, writtenAt } of assets.list()) {
		if (referenced.has(hash) || now - writtenAt < GRACE_MS) continue
		assets.delete(hash)
		deleted++
	}
	return { deleted }
}

/**
 * The pictures a vault's daily pages keep: each page's `food[].hash` (`packages/journal/src/model.ts`).
 * Read loosely, as the GC reads everything: a page it can't read keeps nothing it can't name.
 */
export function dailyPhotoHashes(pages: unknown): string[] {
	if (!pages || typeof pages !== 'object') return []
	const out: string[] = []
	for (const page of Object.values(pages)) {
		const food = (page as { food?: unknown } | null)?.food
		if (!Array.isArray(food)) continue
		for (const photo of food) {
			const hash = (photo as { hash?: unknown } | null)?.hash
			if (typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) out.push(hash)
		}
	}
	return out
}

/**
 * The files a vault's notebook sheets use: each sheet's `items[].hash`, its pictures, and the values of
 * its `ink`, a drawing per page (`packages/journal/src/sheets.ts`).
 */
export function sheetHashes(sheets: unknown): string[] {
	if (!sheets || typeof sheets !== 'object') return []
	return Object.values(sheets)
		.flatMap((sheet: { items?: unknown; ink?: unknown } | null) => [
			...(Array.isArray(sheet?.items) ? sheet.items.map((item: { hash?: unknown } | null) => item?.hash) : []),
			...(sheet?.ink && typeof sheet.ink === 'object' ? Object.values(sheet.ink) : []),
		])
		.filter((hash): hash is string => typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash))
}

/** The files a vault's own lists keep their items in: each one's `from`, `file:<hash>` (`packages/lists/src/model.ts`). */
export function listHashes(lists: unknown): string[] {
	if (!lists || typeof lists !== 'object') return []
	return Object.values(lists).flatMap((list: { from?: unknown } | null) => {
		const hash = typeof list?.from === 'string' ? /^file:([0-9a-f]{64})$/.exec(list.from)?.[1] : undefined
		return hash ? [hash] : []
	})
}

/** Once at startup and then daily. `unref`, so a pending sweep never keeps the process alive. */
export function scheduleGarbageCollection(run: () => GcResult, log: FastifyBaseLogger): () => void {
	const sweep = () => {
		const result = run()
		if ('skipped' in result) log.warn(`Asset GC skipped: ${result.skipped}`)
		else if (result.deleted) log.info(`Asset GC deleted ${result.deleted} unreferenced file(s).`)
	}
	const first = setTimeout(sweep, 60_000).unref()
	const daily = setInterval(sweep, GRACE_MS).unref()
	return () => {
		clearTimeout(first)
		clearInterval(daily)
	}
}
