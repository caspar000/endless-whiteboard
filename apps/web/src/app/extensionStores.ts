import { getExtensionStores, type ExtensionStore, type StoreRecord } from '@lifeboard/node-kit'
import type { KvStore } from '../platform/PlatformAdapter'
import { patchVaultSetting } from '../server/serverVault'

/**
 * Saves the records extensions name in their manifest (`Extension.stores`): the whole of each store in
 * this device's IndexedDB, which has room localStorage hasn't, and each change to the server vault as
 * the records it touched.
 *
 * A record the server hasn't taken yet is on the store's `unsent` list, by id. When the vault answers,
 * its copy wins for every record but those, which are sent again. So two devices that both practised
 * offline keep both days: neither replaces the other's store with its own.
 *
 * All of it is one vault's. Another vault answering, or a log-out, drops it, unsent records included, so
 * one vault's data is never shown to, or sent into, another.
 */
interface Saved {
	records: Readonly<Record<string, StoreRecord>>
	unsent: string[]
	/** The vault it is of, or `null` before any has answered. */
	vaultId: string | null
}

const cacheKey = (store: ExtensionStore) => `extensionStore:${store.key}`

const unsent = new Map<string, Set<string>>()
const unsentOf = (store: ExtensionStore) => {
	let ids = unsent.get(store.key)
	if (!ids) unsent.set(store.key, (ids = new Set()))
	return ids
}

let kv: KvStore | null = null
let vaultId: string | null = null
let channel: BroadcastChannel | null = null
let loading: Promise<void> = Promise.resolve()

/**
 * Counts what the server took, so an answer read before it took a record can't put the older one back:
 * a record taken after the reading began keeps this device's copy.
 */
let taken = 0
const takenAt = new Map<string, number>()
export const storesReadMark = (): number => taken

const recordKey = (store: ExtensionStore, id: string) => `${store.key} ${id}`

function save(store: ExtensionStore): void {
	const saved: Saved = { records: store.get(), unsent: [...unsentOf(store)], vaultId }
	kv?.set(cacheKey(store), saved).catch((error) => console.error(`Lifeboard: could not keep ${store.key} on this device.`, error))
}

/** Sends every record the server hasn't taken. One changed again while on its way stays on the list. */
async function send(store: ExtensionStore): Promise<void> {
	const ids = [...unsentOf(store)]
	if (!ids.length) return
	const sent = new Map(ids.map((id) => [id, store.one(id)]))
	const set = Object.fromEntries([...sent].filter(([, record]) => record))
	const gone = ids.filter((id) => !sent.get(id))
	if (!(await patchVaultSetting(store.key, { set, delete: gone }))) return
	taken++
	for (const [id, record] of sent) {
		takenAt.set(recordKey(store, id), taken)
		if (store.one(id) === record) unsentOf(store).delete(id)
	}
	save(store)
}

/** Loads this device's copies, then saves every change. Once, at startup; the stores fill in when it is done. */
export function startExtensionStores(storage: KvStore): Promise<void> {
	kv = storage
	const stores = getExtensionStores()
	for (const store of stores) {
		store.setPersistence((ids) => {
			for (const id of ids) unsentOf(store).add(id)
			save(store)
			channel?.postMessage({ key: store.key, set: Object.fromEntries(ids.map((id) => [id, store.one(id) ?? null])) })
			void send(store)
		})
	}
	// The app open in another tab of this browser shows the change too, without waiting for the vault.
	if (typeof BroadcastChannel !== 'undefined') {
		channel = new BroadcastChannel('lifeboard:extension-stores')
		channel.onmessage = ({ data }: MessageEvent<{ key: string; set: Record<string, StoreRecord | null> }>) => {
			const store = stores.find((s) => s.key === data.key)
			if (store) store.replace(withChanges(store.get(), data.set))
		}
	}
	loading = Promise.all(
		stores.map(async (store) => {
			const saved = await storage.get<Saved>(cacheKey(store)).catch(() => undefined)
			if (!saved) return
			vaultId ??= saved.vaultId
			// Something written before this finished is newer than the copy it is loading.
			const early = Object.fromEntries([...unsentOf(store)].map((id) => [id, store.one(id) ?? null]))
			for (const id of saved.unsent) unsentOf(store).add(id)
			store.replace(withChanges(saved.records, early))
		})
	).then(() => undefined)
	return loading
}

/** Records with some replaced, and those given as `null` gone. */
function withChanges(records: Readonly<Record<string, StoreRecord>>, changes: Record<string, StoreRecord | null>): Record<string, StoreRecord> {
	return Object.fromEntries(Object.entries({ ...records, ...changes }).filter((entry): entry is [string, StoreRecord] => entry[1] !== null))
}

/**
 * The vault answered. Its records win, except those this device has changed since; a store the vault has
 * never had is seeded from here. `mark` is `storesReadMark()` from before the vault was read.
 */
export async function applyRemoteExtensionStores(remote: Readonly<Record<string, unknown>>, answered: string | null, mark: number): Promise<void> {
	await loading
	if (answered && vaultId && answered !== vaultId) forgetExtensionStores()
	if (answered) vaultId = answered
	for (const store of getExtensionStores()) {
		const theirs = remote[store.key]
		const mine: Record<string, StoreRecord | null> = {}
		for (const id of unsentOf(store)) mine[id] = store.one(id) ?? null
		if (theirs && typeof theirs === 'object') {
			for (const id of new Set([...Object.keys(store.get()), ...Object.keys(theirs)])) {
				if ((takenAt.get(recordKey(store, id)) ?? 0) > mark) mine[id] = store.one(id) ?? null
			}
			store.replace(withChanges(theirs as Record<string, StoreRecord>, mine))
		} else {
			for (const id of Object.keys(store.get())) unsentOf(store).add(id)
		}
		save(store)
		void send(store)
	}
}

/** Drops everything this browser holds of the stores, unsent records included, without sending anything. */
export function forgetExtensionStores(): void {
	vaultId = null
	takenAt.clear()
	for (const store of getExtensionStores()) {
		unsentOf(store).clear()
		store.replace({})
		void kv?.delete(cacheKey(store))
	}
}
