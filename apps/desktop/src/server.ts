/** Where the app's interface and boards come from, until the menu's Server Address says otherwise. */
export const DEFAULT_SERVER = 'https://lifeboard.darkroomlab.net'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The origin of a typed server address, or `null` for one that can't be a server. Plain http only on this
 * machine: elsewhere it would send the password in the open, and the page's service worker needs https.
 */
export function parseServer(address: string): string | null {
	const typed = address.trim()
	if (!typed) return null
	let url: URL
	try {
		url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`)
	} catch {
		return null
	}
	if (url.protocol === 'https:') return url.origin
	return url.protocol === 'http:' && LOOPBACK.has(url.hostname) ? url.origin : null
}

export function isFrom(origin: string, url: string): boolean {
	try {
		return new URL(url).origin === origin
	} catch {
		return false
	}
}

/** Links the rest of the Mac may be asked to open. Anything else (`file:`, an app's own scheme) is dropped. */
export function isExternalLink(url: string): boolean {
	try {
		return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol)
	} catch {
		return false
	}
}

/** Whether a Lifeboard server answers there. */
export async function answers(origin: string, timeoutMs = 10_000): Promise<boolean> {
	try {
		const response = await fetch(`${origin}/api/status`, { signal: AbortSignal.timeout(timeoutMs) })
		const status: unknown = await response.json()
		return typeof status === 'object' && status !== null && 'ok' in status && status.ok === true
	} catch {
		return false
	}
}
