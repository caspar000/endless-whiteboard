/**
 * The SDK's view of the outside world (§4.5).
 *
 * Extensions must not call `fetch` any more than they may call IndexedDB: outbound requests are a
 * platform capability, and the Tauri port has its own HTTP stack. This is the same shape of seam as
 * `AssetBridge` — the app installs a transport, the extension supplies the URLs and makes sense of
 * what comes back.
 *
 * Deliberately *transport only*. Nothing here knows what a book is; the domain — which service,
 * which fields, how to validate them — belongs to the extension asking.
 */
export interface NetworkBridge {
	/**
	 * Parsed JSON, or `null` for anything that went wrong: offline, blocked, non-2xx, unparseable.
	 * Never throws. A lookup that cannot reach the network is a normal answer in a local-first app,
	 * not an error state to propagate.
	 */
	getJson(url: string): Promise<unknown | null>
	/** Raw bytes — an image, typically — or `null`. Never throws, for the same reason. */
	getBlob(url: string): Promise<Blob | null>
	/**
	 * A page or feed on another site, as text: what a browser may not read itself when the site sends
	 * no CORS headers (a YouTube channel's feed). The web app reads it through its server, so without
	 * one the answer is `unavailable`, which an extension should say rather than call a failure. Never
	 * throws.
	 */
	getText(url: string): Promise<ExternalText>
	/**
	 * JSON from the app's own server, by path (`/api/lists`), with the session. Left out by a host that
	 * has no server; `unavailable` means there is none here. Never throws.
	 */
	getServerJson?(path: string): Promise<ServerJson>
}

export type ServerJson = { ok: true; data: unknown } | { ok: false; reason: 'unavailable' | 'missing' | 'failed' }

/** `url` is where the text was read, after redirects. */
export type ExternalText =
	| { ok: true; url: string; text: string }
	| { ok: false; reason: 'unavailable' | 'failed'; message: string }

let bridge: NetworkBridge | null = null

/** Installed once by the app's composition root, before any board mounts. */
export function setNetworkBridge(next: NetworkBridge): void {
	bridge = next
}

/**
 * The installed transport, or `null` when the host has not provided one.
 *
 * Nullable on purpose, unlike `getAssetBridge`: a host may legitimately ship without network access
 * (a locked-down build, a test), and an extension that reaches the outside world has to be able to
 * degrade — its feature is unavailable, not broken.
 */
export function getNetworkBridge(): NetworkBridge | null {
	return bridge
}
