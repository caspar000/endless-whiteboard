import { react } from '@lifeboard/canvas'
import { getExtensionFiles } from '@lifeboard/node-kit'
import type { BlobStore } from '../platform/PlatformAdapter'
import { isServerAvailable, missingServerAssets, uploadServerAsset } from '../server/serverVault'

/**
 * The files extensions keep outside any board (`Extension.usedFiles`: the journal's pictures), sent to
 * the server so another device can show them. A board's own files go with the board.
 */

/** Hashes this session knows the server has. */
const onServer = new Set<string>()

/** How many hashes one question to the server asks about: under its own limit of 5,000. */
const ASK_AT_ONCE = 1000

/**
 * Sends the files the server lacks, all of them, not only those on screen: a photo taken offline on
 * Monday has to reach the server whichever page is open when it answers again.
 * Without a server, or offline, they wait for the next time; one that fails is asked about again then.
 */
export async function sendFiles(blobs: BlobStore, hashes: Iterable<string>): Promise<void> {
	const fresh = [...new Set(hashes)].filter((hash) => !onServer.has(hash))
	if (!fresh.length || !isServerAvailable()) return
	try {
		for (let at = 0; at < fresh.length; at += ASK_AT_ONCE) {
			const batch = fresh.slice(at, at + ASK_AT_ONCE)
			const missing = new Set(await missingServerAssets(batch))
			for (const hash of batch) {
				if (missing.has(hash)) {
					const blob = await blobs.get(hash)
					// One this device doesn't have is another device's to send.
					if (!blob) continue
					await uploadServerAsset(hash, blob)
				}
				onServer.add(hash)
			}
		}
	} catch (error) {
		console.warn('Lifeboard: could not send a picture to the server; it is kept on this device.', error)
	}
}

/** How often files still waiting are tried again while the app is open. */
const RETRY_MS = 5 * 60_000

/**
 * Keeps every file extensions use on the server, whatever is on screen: when a record changes (here, or arriving from the vault), when the browser comes back online or the window back
 * into focus (which is also when the vault is read again), and every few minutes. Started once by the
 * app; returns its stop.
 */
export function startExtensionFileSync(blobs: BlobStore): () => void {
	const run = () => void sendFiles(blobs, getExtensionFiles())
	const stopReacting = react('lifeboard:extension-file-sync', () => {
		// Read for the stores it follows.
		getExtensionFiles()
		// After the store change has settled, never inside it.
		queueMicrotask(run)
	})
	window.addEventListener('online', run)
	window.addEventListener('focus', run)
	const timer = setInterval(run, RETRY_MS)
	return () => {
		stopReacting()
		window.removeEventListener('online', run)
		window.removeEventListener('focus', run)
		clearInterval(timer)
	}
}

/** For tests: forget what the server was known to have. */
export function forgetSentFiles(): void {
	onServer.clear()
}
