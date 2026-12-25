import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KvStore } from '../platform/PlatformAdapter'
import type { BoardMeta } from './boardIndex'

/** A server in memory: what it has, whether it can be reached, and whether an answer gets lost. */
const server = vi.hoisted(() => ({
	boards: new Map<string, Record<string, unknown> & { id: string; name: string }>(),
	reachable: true,
	/** The next request is carried out, but its answer never arrives. */
	loseAnswer: false,
	refuse: null as { status: number; message: string } | null,
	vault: 'v1',
	posts: 0,
}))

vi.mock('@lifeboard/canvas-sync', () => ({ clearSyncCache: vi.fn(async () => {}) }))
vi.mock('../server/accounts', () => {
	let me: { vault: { id: string } } | null = null
	return {
		currentAccount: { get: () => me },
		loadCurrentAccount: async () => {
			me = { vault: { id: server.vault } }
		},
	}
})
vi.mock('../server/serverVault', () => {
	class ServerError extends Error {
		status: number
		constructor(status: number, message: string) {
			super(message)
			this.status = status
		}
	}
	const ask = async <T,>(run: () => T): Promise<T> => {
		if (!server.reachable) throw new TypeError('Failed to fetch')
		if (server.refuse) throw new ServerError(server.refuse.status, server.refuse.message)
		const answer = run()
		if (server.loseAnswer) {
			server.loseAnswer = false
			throw new TypeError('Failed to fetch')
		}
		return answer
	}
	const find = (id: string) => {
		const board = server.boards.get(id)
		if (!board) throw new ServerError(404, 'No such board.')
		return board
	}
	const KEY = 'serverBoards'
	return {
		ServerError,
		hasEverHadServer: () => true,
		fetchServerBoards: async () => (server.reachable ? [...server.boards.values()].map((board) => ({ ...board, vault: 'server' })) : null),
		lastServerBoards: (kv: KvStore) => kv.get(KEY),
		rememberServerBoards: (kv: KvStore, boards: unknown) => kv.set(KEY, boards),
		forgetServerBoardList: (kv: KvStore) => kv.delete(KEY),
		createServerBoard: (name: string, id: string, rest: object) =>
			ask(() => {
				if (server.boards.has(id)) throw new ServerError(409, 'That board already exists.')
				server.posts++
				const board = { ...rest, id, name }
				server.boards.set(id, board)
				return { ...board, vault: 'server' }
			}),
		updateServerBoard: (id: string, patch: object) =>
			ask(() => {
				const board = { ...find(id), ...patch }
				server.boards.set(id, board)
				return { ...board, vault: 'server' }
			}),
		deleteServerBoard: (id: string) =>
			ask(() => {
				find(id)
				server.boards.delete(id)
			}),
		deleteUntouchedServerBoard: (id: string) => ask(() => server.boards.delete(id)),
		leaveServerBoard: (id: string) => ask(() => server.boards.delete(id)),
	}
})

/** The module holds its state, so a fresh import is a reload. */
const load = async () => {
	vi.resetModules()
	return import('./serverBoards')
}

function memoryKv(store = new Map<string, unknown>()): KvStore {
	return {
		get: async <T>(key: string) => structuredClone(store.get(key)) as T | undefined,
		set: async (key, value) => void store.set(key, structuredClone(value)),
		delete: async (key) => void store.delete(key),
		keys: async () => [...store.keys()],
	}
}

const put = (id: string, name = id) => server.boards.set(id, { id, name, createdAt: 1, updatedAt: 1 })
const names = (boards: BoardMeta[] | null) => boards?.map((board) => board.name).sort()

beforeEach(() => {
	server.boards.clear()
	Object.assign(server, { reachable: true, loseAnswer: false, refuse: null, vault: 'v1', posts: 0 })
})

describe('the server’s boards on this device', () => {
	it('makes a board on the server when it is there', async () => {
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		const made = await boards.makeServerBoard(kv, 'Plans')
		expect(made).toMatchObject({ name: 'Plans', vault: 'server' })
		expect(made.waiting).toBeUndefined()
		expect(server.boards.get(made.id)?.name).toBe('Plans')
		expect(boards.getServerBoards().unsent).toBe(0)
	})

	it('keeps a board made offline through a reload, with what was done to it, and uploads it once', async () => {
		put('old')
		const kv = memoryKv()
		let boards = await load()
		await boards.refreshServerBoards(kv)
		server.reachable = false
		await boards.refreshServerBoards(kv)

		const made = await boards.makeServerBoard(kv, 'Trip')
		expect(made.waiting).toBe(true)
		expect(boards.isWaitingBoard(made.id)).toBe(true)
		await boards.changeServerBoard(kv, made.id, { name: 'Trip to Oslo', favorite: true, color: '#112233' })

		boards = await load()
		await boards.refreshServerBoards(kv)
		expect(boards.getServerBoards()).toMatchObject({ online: false, unsent: 1 })
		expect(boards.getServerBoards().boards).toContainEqual(expect.objectContaining({ id: made.id, name: 'Trip to Oslo', waiting: true }))

		server.reachable = true
		await boards.refreshServerBoards(kv)
		expect(server.boards.get(made.id)).toMatchObject({ name: 'Trip to Oslo', favorite: true, color: '#112233' })
		const listed = boards.getServerBoards().boards?.find((board) => board.id === made.id)
		expect(listed?.waiting).toBeUndefined()
		expect(await kv.keys()).toEqual(['serverBoards'])
		await boards.refreshServerBoards(kv)
		expect(server.posts).toBe(1)
	})

	it('makes one board, not two, when the answer is lost', async () => {
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		server.loseAnswer = true
		const made = await boards.makeServerBoard(kv, 'Once')
		expect(made.waiting).toBe(true)
		await boards.changeServerBoard(kv, made.id, { name: 'Once only' })
		await boards.refreshServerBoards(kv)
		expect([...server.boards.values()].map((board) => board.name)).toEqual(['Once only'])
		expect(boards.getServerBoards().unsent).toBe(0)
	})

	it('shows and later sends a rename, a star and a delete made offline', async () => {
		put('a')
		put('b')
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		server.reachable = false
		await boards.changeServerBoard(kv, 'a', { name: 'A2' })
		await boards.changeServerBoard(kv, 'a', { favorite: true })
		await boards.removeServerBoard(kv, 'b', 'delete')
		expect(names(boards.getServerBoards().boards)).toEqual(['A2'])

		server.reachable = true
		await boards.refreshServerBoards(kv)
		expect(server.boards.get('a')).toMatchObject({ name: 'A2', favorite: true })
		expect(server.boards.has('b')).toBe(false)
		expect(boards.getServerBoards().unsent).toBe(0)
	})

	it('lets a deletion elsewhere win over a change made here', async () => {
		put('a')
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		server.reachable = false
		await boards.changeServerBoard(kv, 'a', { name: 'A2' })
		server.boards.delete('a')
		server.reachable = true
		await boards.refreshServerBoards(kv)
		expect(boards.getServerBoards()).toMatchObject({ boards: [], unsent: 0 })
	})

	it('keeps a change made while the one before it was being sent', async () => {
		put('a')
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		await Promise.all([boards.changeServerBoard(kv, 'a', { name: 'one' }), boards.changeServerBoard(kv, 'a', { color: '#445566' })])
		await boards.sendBoardChanges(kv)
		expect(server.boards.get('a')).toMatchObject({ name: 'one', color: '#445566' })
		expect(boards.getServerBoards().unsent).toBe(0)
	})

	it('never drops a board the server refuses, and says why', async () => {
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		server.refuse = { status: 400, message: 'A board needs a name.' }
		const made = await boards.makeServerBoard(kv, 'x')
		expect(boards.getServerBoards().boards).toContainEqual(
			expect.objectContaining({ id: made.id, waiting: true, uploadError: 'A board needs a name.' })
		)
		server.refuse = null
		await boards.refreshServerBoards(kv)
		expect(server.boards.has(made.id)).toBe(true)
	})

	it('keeps changes while the session is over or the server is failing', async () => {
		put('a')
		const kv = memoryKv()
		const boards = await load()
		await boards.refreshServerBoards(kv)
		for (const status of [401, 503]) {
			server.refuse = { status, message: 'no' }
			await boards.changeServerBoard(kv, 'a', { name: `after ${status}` })
			await boards.sendBoardChanges(kv)
			expect(boards.getServerBoards()).toMatchObject({ unsent: 1, boards: [{ name: `after ${status}` }] })
		}
	})

	it('never shows or sends another vault’s waiting board, and leaves it for them', async () => {
		const kv = memoryKv()
		let boards = await load()
		await boards.refreshServerBoards(kv)
		server.reachable = false
		const made = await boards.makeServerBoard(kv, 'Private')

		server.vault = 'v2'
		server.reachable = true
		boards = await load()
		await boards.refreshServerBoards(kv)
		expect(boards.getServerBoards()).toMatchObject({ boards: [], unsent: 0 })
		expect(server.boards.size).toBe(0)
		expect(boards.othersWaitingBoards()).toEqual([made.id])
		await boards.forgetServerBoards(kv)

		server.vault = 'v1'
		boards = await load()
		await boards.refreshServerBoards(kv)
		expect(server.boards.get(made.id)?.name).toBe('Private')
	})

	it('clears this device’s copy of a board only once the server stops listing it', async () => {
		const { clearSyncCache } = await import('@lifeboard/canvas-sync')
		vi.mocked(clearSyncCache).mockClear()
		put('a')
		put('b')
		const kv = memoryKv()
		const boards = await load()
		const { clearSyncCache: clear } = await import('@lifeboard/canvas-sync')
		await boards.refreshServerBoards(kv)
		server.reachable = false
		await boards.makeServerBoard(kv, 'waiting')
		server.reachable = true
		server.boards.delete('b')
		await boards.refreshServerBoards(kv)
		expect(vi.mocked(clear).mock.calls).toEqual([['b']])
	})
})
