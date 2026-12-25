import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KvStore } from '../platform/PlatformAdapter'

/** Two devices' practice must both survive: what is sent, what is kept, and which copy wins. */

const server = { takes: true, sent: [] as { key: string; set: Record<string, unknown>; delete: string[] }[] }
vi.mock('../server/serverVault', () => ({
	patchVaultSetting: (key: string, change: { set: Record<string, unknown>; delete: string[] }) => {
		server.sent.push({ key, ...change })
		return Promise.resolve(server.takes)
	},
}))

const KEY = 'ext.test.log'
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const entry = (id: string, text = id) => ({ id, text })

function memory(): KvStore & { data: Map<string, unknown> } {
	const data = new Map<string, unknown>()
	return {
		data,
		get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
		set: async (key, value) => void data.set(key, structuredClone(value)),
		delete: async (key) => void data.delete(key),
		keys: async () => [...data.keys()],
	}
}

/** The app as a fresh page: its own modules, the same device storage. */
async function open(kv: KvStore) {
	vi.resetModules()
	const kit = await import('@lifeboard/node-kit')
	const store = kit.extensionStore(KEY, (raw) => (typeof raw.id === 'string' ? entry(raw.id, String(raw.text)) : null))
	kit.registerExtension({ id: 'test', name: 'Test', description: '', nodes: [], stores: [store] })
	const app = await import('./extensionStores')
	const loaded = app.startExtensionStores(kv)
	return { store, app, loaded }
}

beforeEach(() => {
	vi.stubGlobal('BroadcastChannel', undefined)
	server.takes = true
	server.sent = []
})

describe('extension stores', () => {
	it('sends a change as the records it touched, and keeps it over a reload', async () => {
		const kv = memory()
		const first = await open(kv)
		await first.loaded
		first.store.put(entry('a'))
		await settle()
		first.store.remove('a')
		first.store.put(entry('b'))
		await settle()
		expect(server.sent).toEqual([
			{ key: KEY, set: { a: entry('a') }, delete: [] },
			{ key: KEY, set: {}, delete: ['a'] },
			{ key: KEY, set: { b: entry('b') }, delete: ['a'] },
		])
		const second = await open(kv)
		await second.loaded
		expect(second.store.get()).toEqual({ b: entry('b') })
	})

	it('keeps what was logged offline here and what another device logged meanwhile', async () => {
		const kv = memory()
		server.takes = false
		const offline = await open(kv)
		await offline.loaded
		offline.store.put(entry('mine'))
		await settle()

		server.takes = true
		server.sent = []
		const back = await open(kv)
		await back.app.applyRemoteExtensionStores({ [KEY]: { theirs: entry('theirs') } }, 'v1', back.app.storesReadMark())
		await settle()
		expect(back.store.get()).toEqual({ theirs: entry('theirs'), mine: entry('mine') })
		expect(server.sent).toEqual([{ key: KEY, set: { mine: entry('mine') }, delete: [] }])
	})

	it('drops a record another device deleted', async () => {
		const { store, app, loaded } = await open(memory())
		await loaded
		store.put(entry('a'), entry('b'))
		await settle()
		await app.applyRemoteExtensionStores({ [KEY]: { b: entry('b') } }, 'v1', app.storesReadMark())
		expect(Object.keys(store.get())).toEqual(['b'])
	})

	it('is not undone by an answer read before the server took a change', async () => {
		const { store, app, loaded } = await open(memory())
		await loaded
		const mark = app.storesReadMark()
		store.put(entry('a', 'new'))
		await settle()
		await app.applyRemoteExtensionStores({ [KEY]: { a: entry('a', 'old') } }, 'v1', mark)
		expect(store.one('a')).toEqual(entry('a', 'new'))
	})

	it('seeds a vault that has none of it, and drops another vault’s', async () => {
		const kv = memory()
		server.takes = false
		const { store, app, loaded } = await open(kv)
		await loaded
		store.put(entry('a'))
		await settle()
		server.takes = true
		server.sent = []
		await app.applyRemoteExtensionStores({}, 'v1', app.storesReadMark())
		await settle()
		expect(server.sent).toEqual([{ key: KEY, set: { a: entry('a') }, delete: [] }])

		await app.applyRemoteExtensionStores({ [KEY]: { z: entry('z') } }, 'v2', app.storesReadMark())
		expect(store.get()).toEqual({ z: entry('z') })
	})
})
