import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KvStore, PlatformAdapter } from '../platform/PlatformAdapter'
import type { BoardMeta } from './boardIndex'

const moveBoardToServer = vi.fn()
vi.mock('./moveBoard', () => ({ moveBoardToServer }))

/** The queue keeps its state in the module, so each test loads a fresh copy, as a reload would. */
const load = () => import('./moveQueue')

function memoryKv(store = new Map<string, unknown>()): KvStore {
	return {
		async get<T>(key: string) {
			return store.get(key) as T | undefined
		},
		async set<T>(key: string, value: T) {
			store.set(key, value)
		},
		async delete(key: string) {
			store.delete(key)
		},
		async keys() {
			return [...store.keys()]
		},
	}
}

const board = (id: string): BoardMeta => ({ id, name: id, createdAt: 0, updatedAt: 0 })

function runner(kv: KvStore) {
	const onMoved = vi.fn(async () => {})
	return { platform: { kv } as unknown as PlatformAdapter, isBusy: vi.fn((_id: string) => false), onMoved }
}

/** Resolves once the queue has nothing left to run. */
async function settle(queue: Awaited<ReturnType<typeof load>>) {
	await vi.waitFor(() => expect(queue.getMoves().every((job) => job.error)).toBe(true))
}

beforeEach(() => {
	vi.resetModules()
	moveBoardToServer.mockReset().mockResolvedValue(undefined)
})

describe('move queue', () => {
	it('uploads each board in order', async () => {
		const queue = await load()
		const kv = memoryKv()
		const { platform, isBusy, onMoved } = runner(kv)
		await queue.startMoves({ platform, isBusy, onMoved })
		await queue.queueMoves(kv, [board('a'), board('b')])
		await settle(queue)

		expect(moveBoardToServer.mock.calls.map((call) => call[1])).toEqual(['a', 'b'])
		expect(queue.getMoves()).toEqual([])
		expect(queue.getMoveBatch()).toEqual({ done: 0, total: 0 })
		expect(await kv.get('moves')).toEqual([])
		expect(onMoved).toHaveBeenCalledTimes(2)
	})

	it('picks up after a reload, starting a cut-off move again', async () => {
		const store = new Map<string, unknown>()
		const kv = memoryKv(store)
		store.set('moves', [
			{ board: board('a'), to: 'server', stage: 'files', filesDone: 3, filesTotal: 9 },
			// Left by the version that could move boards off the server.
			{ board: board('gone'), to: 'device', stage: 'files', filesDone: 0, filesTotal: 0 },
			{ board: board('b'), to: 'server', stage: 'waiting', filesDone: 0, filesTotal: 0 },
		])
		store.set('movesBatch', 5)

		const queue = await load()
		let release!: () => void
		moveBoardToServer.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
		const { platform, isBusy, onMoved } = runner(kv)
		await queue.startMoves({ platform, isBusy, onMoved })

		// Three of five went before the reload; the first left is under way again.
		expect(queue.getMoveBatch()).toEqual({ done: 3, total: 5 })
		await vi.waitFor(() => expect(moveBoardToServer).toHaveBeenCalledOnce())
		expect(queue.moveFor('a')?.stage).toBe('starting')
		release()
		await settle(queue)
		expect(moveBoardToServer.mock.calls.map((call) => call[1])).toEqual(['a', 'b'])
	})

	it('keeps a failed move for Retry and goes on with the rest', async () => {
		const queue = await load()
		const kv = memoryKv()
		const { platform, isBusy, onMoved } = runner(kv)
		moveBoardToServer.mockRejectedValueOnce(new Error('offline'))
		await queue.startMoves({ platform, isBusy, onMoved })
		await queue.queueMoves(kv, [board('a'), board('b')])
		await settle(queue)

		expect(queue.getMoves()).toMatchObject([{ board: { id: 'a' }, error: 'offline' }])
		expect(moveBoardToServer).toHaveBeenCalledTimes(2)

		await queue.retryMove(kv, 'a')
		await settle(queue)
		expect(queue.getMoves()).toEqual([])
		expect(moveBoardToServer).toHaveBeenCalledTimes(3)
	})

	it('tries a failed upload again when the server is found again', async () => {
		const queue = await load()
		const kv = memoryKv()
		const next = runner(kv)
		moveBoardToServer.mockRejectedValueOnce(new Error('offline'))
		await queue.startMoves(next)
		await queue.queueMoves(kv, [board('a')])
		await settle(queue)
		await queue.startMoves(next)
		await settle(queue)
		expect(queue.getMoves()).toEqual([])
	})

	it('leaves a board already queued alone, and forgets a deleted one', async () => {
		const queue = await load()
		const kv = memoryKv()
		moveBoardToServer.mockRejectedValue(new Error('offline'))
		await queue.startMoves(runner(kv))
		await queue.queueMoves(kv, [board('a')])
		await settle(queue)
		await queue.queueMoves(kv, [board('a')])
		expect(queue.getMoves()).toHaveLength(1)

		await queue.forgetMove(kv, 'a')
		expect(queue.getMoves()).toEqual([])
		expect(await kv.get('moves')).toEqual([])
	})

	it('takes a board being worked on last, and only once it is left alone', async () => {
		const queue = await load()
		const kv = memoryKv()
		const next = runner(kv)
		next.isBusy.mockImplementation((id) => id === 'a')
		await queue.startMoves(next)
		await queue.queueMoves(kv, [board('a'), board('b')])
		await vi.waitFor(() => expect(queue.getMoves()).toHaveLength(1))
		expect(queue.moveFor('a')?.stage).toBe('waiting')
		next.isBusy.mockReturnValue(false)
		await vi.waitFor(() => expect(queue.getMoves()).toEqual([]), { timeout: 3_000 })
		expect(moveBoardToServer.mock.calls.map((call) => call[1])).toEqual(['b', 'a'])
	})

	it('leaves a board another window has open', async () => {
		const queue = await load()
		const { holdBoardOpen } = await import('./boardLock')
		const kv = memoryKv()
		const release = holdBoardOpen('a')
		await queue.startMoves(runner(kv))
		await queue.queueMoves(kv, [board('a')])
		await vi.waitFor(() => expect(queue.moveFor('a')?.error).toBe('It is open in another window.'), { timeout: 8_000 })
		expect(moveBoardToServer).not.toHaveBeenCalled()
		release()
	}, 10_000)
})
