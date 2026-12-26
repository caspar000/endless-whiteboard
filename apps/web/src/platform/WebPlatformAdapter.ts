import type { ExternalText, ServerJson } from '@lifeboard/node-kit'
import { clear, createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import type {
	BlobStore,
	KvStore,
	PlatformAdapter,
	RawExchangeRates,
	StorageEstimate,
} from './PlatformAdapter'

/**
 * The only MVP implementation of `PlatformAdapter`. Two IndexedDB stores of our own — deliberately
 * separate from the database tldraw manages for canvas documents, so that deleting a board's canvas
 * can never take the board index or a shared blob with it.
 */
const DB_NAME = 'lifeboard'
const BLOB_STORE = 'blobs'
const KV_STORE = 'kv'

/**
 * A Blob as IndexedDB can keep it everywhere: its type and its bytes. Safari (WebKit) refuses to store
 * a Blob in some sessions — "Error preparing Blob/File data to be stored in object store" — and every
 * picture on an iPhone went missing with it. Plain bytes it stores like any other browser.
 */
interface StoredBytes {
	type: string
	bytes: ArrayBuffer
}

async function toStored(blob: Blob): Promise<StoredBytes> {
	return { type: blob.type, bytes: await blob.arrayBuffer() }
}

const isStoredBytes = (value: unknown): value is StoredBytes =>
	!!value && typeof value === 'object' && (value as StoredBytes).bytes instanceof ArrayBuffer

/** A value as it was stored, as a Blob again. Blobs written before the change still read as they were. */
function fromStored(value: unknown): Blob | undefined {
	if (value instanceof Blob) return value
	if (isStoredBytes(value)) return new Blob([value.bytes], { type: value.type })
	return undefined
}

function idbBlobStore(store: UseStore): BlobStore {
	return {
		async get(hash) {
			return fromStored(await get(hash, store))
		},
		async put(hash, blob) {
			// Content-addressed: identical content always yields the same key, so re-putting is a
			// no-op rather than a duplicate. Skipping the write keeps re-import cheap.
			if (await get(hash, store)) return
			await set(hash, await toStored(blob), store)
		},
		async has(hash) {
			return (await get(hash, store)) !== undefined
		},
		async delete(hash) {
			await del(hash, store)
		},
		async list() {
			return (await keys(store)) as string[]
		},
		async size() {
			let total = 0
			for (const key of (await keys(store)) as string[]) {
				const blob = fromStored(await get(key, store))
				if (blob) total += blob.size
			}
			return total
		},
	}
}

/** Settings and the index, plus board previews: the only Blobs here, kept as bytes for Safari's sake. */
function idbKvStore(store: UseStore): KvStore {
	return {
		async get<T>(key: string) {
			const value = await get(key, store)
			return (isStoredBytes(value) ? fromStored(value) : value) as T | undefined
		},
		async set<T>(key: string, value: T) {
			await set(key, value instanceof Blob ? await toStored(value) : value, store)
		},
		async delete(key: string) {
			await del(key, store)
		},
		async keys() {
			return (await keys(store)) as string[]
		},
	}
}

export function createWebPlatformAdapter(): PlatformAdapter {
	const blobIdb = createStore(DB_NAME, BLOB_STORE)
	const kvIdb = createStore(`${DB_NAME}-kv`, KV_STORE)

	return {
		blobs: idbBlobStore(blobIdb),
		kv: idbKvStore(kvIdb),

		async saveFile(name, data) {
			const url = URL.createObjectURL(data)
			try {
				const anchor = document.createElement('a')
				anchor.href = url
				anchor.download = name
				anchor.rel = 'noopener'
				document.body.append(anchor)
				anchor.click()
				anchor.remove()
			} finally {
				// Revoking immediately can cancel the download in some browsers, so give the click
				// a turn of the event loop first.
				setTimeout(() => URL.revokeObjectURL(url), 10_000)
			}
		},

		async openFile(accept) {
			return new Promise<Blob | null>((resolve) => {
				const input = document.createElement('input')
				input.type = 'file'
				input.accept = accept.join(',')
				input.style.display = 'none'

				let settled = false
				const finish = (blob: Blob | null) => {
					if (settled) return
					settled = true
					input.remove()
					resolve(blob)
				}

				input.addEventListener('change', () => finish(input.files?.[0] ?? null))
				// `cancel` fires when the user dismisses the picker; without handling it the promise
				// would never settle and the caller's "importing…" state would hang forever.
				input.addEventListener('cancel', () => finish(null))

				document.body.append(input)
				input.click()
			})
		},

		async requestPersistentStorage() {
			if (!navigator.storage?.persist) return false
			if (await navigator.storage.persisted?.()) return true
			try {
				return await navigator.storage.persist()
			} catch {
				return false
			}
		},

		/**
		 * Rates from open.er-api.com — no API key, `access-control-allow-origin: *` so a browser can call
		 * it directly, and 166 currencies including GEL. Most free rate APIs are ECB-derived and carry
		 * only the majors, which would leave the very currency this board is priced in unconvertible.
		 *
		 * `time_next_update_unix` is the provider telling us exactly when the numbers change, which is a
		 * better cache key than a clock of our own: no stale-for-a-day window, and no pointless refetch.
		 *
		 * Never throws. Offline is the expected case for a local-first app, and a total that fails
		 * because the network is down would be worse than one that admits its rates are from Tuesday.
		 */
		async fetchExchangeRates(base: string): Promise<RawExchangeRates | null> {
			try {
				const response = await fetch(
					`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`,
					{ headers: { accept: 'application/json' } }
				)
				if (!response.ok) return null
				const body: unknown = await response.json()
				if (!body || typeof body !== 'object') return null
				const raw = body as {
					result?: unknown
					base_code?: unknown
					rates?: unknown
					time_last_update_unix?: unknown
					time_next_update_unix?: unknown
				}
				if (raw.result !== 'success' || typeof raw.base_code !== 'string') return null
				if (!raw.rates || typeof raw.rates !== 'object') return null

				// Validated rather than trusted: this is third-party JSON, and one NaN in the table would
				// silently poison every total that touches it.
				const rates: Record<string, number> = {}
				for (const [code, value] of Object.entries(raw.rates as Record<string, unknown>)) {
					if (typeof value === 'number' && Number.isFinite(value) && value > 0) rates[code] = value
				}
				if (!Object.keys(rates).length) return null

				const seconds = (value: unknown, fallback: number) =>
					typeof value === 'number' && Number.isFinite(value) ? value * 1000 : fallback
				const asOf = seconds(raw.time_last_update_unix, Date.now())
				return {
					base: raw.base_code,
					rates,
					asOf,
					// A day on from the last update if the provider didn't say, so a missing field can
					// never mean "cache forever".
					nextUpdate: seconds(raw.time_next_update_unix, asOf + 86_400_000),
				}
			} catch {
				return null
			}
		},

		/**
		 * The generic outbound calls extensions make (see `PlatformAdapter`). Same posture as the
		 * rates call above and for the same reasons: cross-origin, no credentials, and `null` rather
		 * than a throw — an app that works offline cannot treat "no network" as an exception.
		 *
		 * `credentials: 'omit'` is deliberate: these are third-party services an extension chose, and
		 * they have no business receiving cookies from this origin.
		 */
		async fetchExternalJson(url: string): Promise<unknown | null> {
			try {
				const response = await fetch(url, {
					headers: { accept: 'application/json' },
					credentials: 'omit',
				})
				if (!response.ok) return null
				return (await response.json()) as unknown
			} catch {
				return null
			}
		},

		async fetchExternalBlob(url: string): Promise<Blob | null> {
			try {
				const response = await fetch(url, { credentials: 'omit' })
				if (!response.ok) return null
				const blob = await response.blob()
				// A zero-byte body is how some CDNs answer "no such image"; treat it as a miss.
				return blob.size > 0 ? blob : null
			} catch {
				return null
			}
		},

		/**
		 * Same origin, unlike the two above: the server reads the site, and it needs the session to.
		 * Without a server the app answers `/api` itself (the dev server's page, or nothing at all from
		 * disk), which is why anything but JSON means there is none.
		 */
		async fetchExternalText(url: string): Promise<ExternalText> {
			const unavailable = { ok: false, reason: 'unavailable', message: 'Reading other sites needs the Lifeboard server.' } as const
			let response: Response
			try {
				response = await fetch(`/api/external/text?url=${encodeURIComponent(url)}`, { cache: 'no-store' })
			} catch {
				return { ok: false, reason: 'failed', message: "Couldn't reach the server." }
			}
			if (!(response.headers.get('content-type') ?? '').includes('application/json')) return unavailable
			if (response.status === 401 || response.status === 404) return unavailable
			try {
				const body = (await response.json()) as { url?: string; text?: string; error?: string }
				if (!response.ok || typeof body.text !== 'string') return { ok: false, reason: 'failed', message: body.error ?? `The server answered ${response.status}.` }
				return { ok: true, url: body.url ?? url, text: body.text }
			} catch {
				return { ok: false, reason: 'failed', message: 'The server sent something unreadable.' }
			}
		},

		/** As above, anything but JSON means there is no server. How long an answer is kept is the server's to say. */
		async fetchServerJson(path: string): Promise<ServerJson> {
			try {
				const response = await fetch(path)
				if (!(response.headers.get('content-type') ?? '').includes('application/json') || response.status === 401) return { ok: false, reason: 'unavailable' }
				if (response.status === 404) return { ok: false, reason: 'missing' }
				if (!response.ok) return { ok: false, reason: 'failed' }
				return { ok: true, data: (await response.json()) as unknown }
			} catch {
				return { ok: false, reason: 'failed' }
			}
		},

		async estimateStorage(): Promise<StorageEstimate> {
			const persisted = (await navigator.storage?.persisted?.()) ?? false
			if (!navigator.storage?.estimate) return { usage: null, quota: null, persisted }
			try {
				const { usage, quota } = await navigator.storage.estimate()
				return { usage: usage ?? null, quota: quota ?? null, persisted }
			} catch {
				return { usage: null, quota: null, persisted }
			}
		},

	}
}

/** Test-only: wipes our own stores. Never wipes tldraw's canvas databases. */
export async function clearWebPlatformStores(): Promise<void> {
	await clear(createStore(DB_NAME, BLOB_STORE))
	await clear(createStore(`${DB_NAME}-kv`, KV_STORE))
}
