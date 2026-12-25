import { collectAssetRefs } from '@lifeboard/schema'
import type { Editor, TLRecord } from '@lifeboard/canvas'
import type { BlobStore } from '../platform/PlatformAdapter'
import { missingServerAssets, uploadServerAsset } from './serverVault'

/**
 * Sends the server whatever files these records use that it lacks and this browser has. A hash this
 * browser doesn't have is another device's to upload. `confirmed` gathers the ones the server is known
 * to have, so they aren't asked about again.
 */
export async function uploadMissingFiles(
	records: readonly TLRecord[],
	blobs: BlobStore,
	confirmed = new Set<string>()
): Promise<void> {
	const store = Object.fromEntries(records.map((record) => [record.id, record]))
	const fresh = [...collectAssetRefs({ store }).hashes].filter((hash) => !confirmed.has(hash))
	if (!fresh.length) return
	const missing = new Set(await missingServerAssets(fresh))
	for (const hash of fresh) {
		if (missing.has(hash)) {
			const blob = await blobs.get(hash)
			if (!blob) continue
			await uploadServerAsset(hash, blob)
		}
		confirmed.add(hash)
	}
}

/** How long after a failed upload to try again. */
const RETRY_MS = 10_000

/**
 * Keeps an open server board's blobs on the server: whatever its records reference (images, book
 * files, covers, quote pictures) and the server lacks is uploaded from this browser.
 *
 * Driven by the board's content rather than by each upload path, because there are several (tldraw's
 * asset store, the extension bridge, a board moved here from a local vault) and none of them knows
 * which vault the board it serves belongs to.
 */
export function uploadBoardAssets(editor: Editor, blobs: BlobStore): () => void {
	const confirmed = new Set<string>()
	let timer: ReturnType<typeof setTimeout> | undefined
	let running = false
	let rerun = false
	let stopped = false

	const run = async () => {
		if (running) {
			rerun = true
			return
		}
		running = true
		try {
			await uploadMissingFiles(editor.store.allRecords(), blobs, confirmed)
		} catch (error) {
			// Offline, or the server refused: asked again in a while, or at the next change.
			console.error('Lifeboard: could not upload this board’s files to the server.', error)
			schedule(RETRY_MS)
		} finally {
			running = false
			if (rerun) {
				rerun = false
				schedule()
			}
		}
	}
	// Debounced: the store fires on every frame of a drag, and this only cares once things settle.
	const schedule = (delay = 500) => {
		if (stopped) return
		clearTimeout(timer)
		timer = setTimeout(() => {
			timer = undefined
			void run()
		}, delay)
	}
	const soon = () => schedule()

	const unlisten = editor.store.listen(soon, { scope: 'document' })
	// Pictures added offline go up when the connection is back, not only at the next change.
	window.addEventListener('online', soon)
	void run()
	return () => {
		unlisten()
		window.removeEventListener('online', soon)
		stopped = true
		if (timer === undefined) return
		clearTimeout(timer)
		// Closed with files still to send: one last try, since the board's edits may be up without them.
		void run()
	}
}
