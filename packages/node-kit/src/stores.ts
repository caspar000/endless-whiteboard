import { atom } from '@lifeboard/canvas'

/**
 * Records an extension keeps outside any board, named in its manifest (`Extension.stores`) and saved by
 * the app: a copy on this device and the vault's on the server, sent record by record
 * (`apps/web/src/app/extensionStores.ts`). Nothing else has to know a store exists. The server takes any
 * key of this form, so a new store needs no change there.
 *
 * Older extensions' data goes through `keyedStore` and a hand-written list in the app instead.
 *
 * Writes are not on any board's undo stack: they are not a board's data.
 */
export interface StoreRecord {
	id: string
}

/** `ext.<extension>.<store>`. */
export type StoreKey = `ext.${string}.${string}`

export interface ExtensionStore<T extends StoreRecord = StoreRecord> {
	/** `ext.<extension>.<store>`, as the vault keeps it: public and lasting. */
	readonly key: StoreKey
	get(): Readonly<Record<string, T>>
	/** Every record, in no order that means anything. */
	all(): readonly T[]
	/** One record, or `undefined`. Read through the atom, so a `useValue` follows it. */
	one(id: string): T | undefined
	/** Writes records by their ids, and saves them. */
	put(...records: readonly T[]): void
	/** Deletes records, and saves. */
	remove(...ids: readonly string[]): void
	/** Loads a stored copy without saving it back, dropping what `read` refuses. */
	replace(raw: unknown): void
	/** Where changes are saved: the app's, set once at startup. Told the ids written or deleted. */
	setPersistence(listener: ((ids: readonly string[]) => void) | null): void
}

const KEY = /^ext\.[a-z0-9-]+\.[a-z0-9-]+$/

/**
 * A store of records. `read` checks one stored record and returns it whole, or `null` to drop it: these
 * arrive from other devices and older versions, and what can't be read isn't trusted.
 */
export function extensionStore<T extends StoreRecord>(key: StoreKey, read: (raw: Record<string, unknown>) => T | null): ExtensionStore<T> {
	if (!KEY.test(key)) throw new Error(`A store's key is "ext.<extension>.<store>", not "${key}".`)
	const value = atom<Readonly<Record<string, T>>>(`lifeboard:${key}`, {})
	let persist: ((ids: readonly string[]) => void) | null = null
	const commit = (next: Readonly<Record<string, T>>, ids: readonly string[]) => {
		if (!ids.length) return
		value.set(next)
		persist?.(ids)
	}
	return {
		key,
		get: () => value.get(),
		all: () => Object.values(value.get()),
		one: (id) => value.get()[id],
		put(...records) {
			const now = value.get()
			const changed = records.filter((record) => JSON.stringify(now[record.id]) !== JSON.stringify(record))
			commit({ ...now, ...Object.fromEntries(changed.map((record) => [record.id, record])) }, [...new Set(changed.map((record) => record.id))])
		},
		remove(...ids) {
			const next = { ...value.get() }
			const gone = ids.filter((id) => next[id])
			for (const id of gone) delete next[id]
			commit(next, gone)
		},
		replace(raw) {
			const out: Record<string, T> = {}
			if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
				for (const entry of Object.values(raw as Record<string, unknown>)) {
					if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
					const record = read(entry as Record<string, unknown>)
					if (record?.id) out[record.id] = record
				}
			}
			value.set(out)
		},
		setPersistence(listener) {
			persist = listener
		},
	}
}

/** An id for a new record: unique across devices, and in the order they were made. */
export const newRecordId = (): string => `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`

/** The asset files (`asset:<sha256>`) a record names, wherever in it. */
export function filesIn(value: unknown, out: Set<string> = new Set()): Set<string> {
	if (typeof value === 'string') for (const [, hash] of value.matchAll(/asset:([0-9a-f]{64})/g)) out.add(hash!)
	else if (value && typeof value === 'object') for (const part of Object.values(value)) filesIn(part, out)
	return out
}
