import { getAssetBridge } from '@lifeboard/node-kit'
import { hashOfSrc } from './model'

/**
 * The journal's pictures (the food log's, DARK-17, and those put on a page), kept as a board's are:
 * stored by the hash of their bytes, through the kit's `AssetBridge`. A record keeps only the hash.
 * `Extension.usedFiles` names every hash in use, so the app sends the pictures to the server and its
 * clean-up leaves them alone; the server's own clean-up (`gc.ts`) reads the same records.
 */

/**
 * The kinds of picture the food log keeps: photos, which are re-encoded on the way in. Anything else is
 * refused, an SVG above all: it is a document that can run script, and the log opens its pictures in a
 * tab of the app's own origin (docs/fork-parity.md X1).
 */
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/heic', 'image/heif']

export function isPhotoType(type: string): boolean {
	return PHOTO_TYPES.includes(type.toLowerCase())
}

/**
 * What the file picker asks for: HEIC left out, so an iPhone hands over a JPEG it converts itself
 * rather than its camera's HEIC, which only Safari can shrink. A HEIC chosen anyway is still kept.
 */
export const PHOTO_ACCEPT = PHOTO_TYPES.filter((type) => !type.includes('hei')).join(',')

/** Keeps a photo, shrunk, and returns its hash, or `null` for a file that isn't a photo. */
export async function storePhoto(file: Blob, maxEdge = 1280): Promise<string | null> {
	if (!isPhotoType(file.type)) return null
	return hashOfSrc(await getAssetBridge().storePhoto(file, maxEdge))
}

/** `HH:MM` now. */
export function clockNow(date = new Date()): string {
	return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
