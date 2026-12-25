import type { KvStore, PlatformAdapter } from '../platform/PlatformAdapter'
import type { BoardMeta } from './boardIndex'
import { withBoardAlone } from './boardLock'
import { moveBoardToServer, type MoveStage } from './moveBoard'

/**
 * Boards only this browser has, on their way to the server: with a server every board is on it, so one
 * made before there was one, or imported from a backup, goes up by itself. The queue is kept in this
 * browser's own store so a reload neither loses it nor hides it: it picks up where it was, and the
 * board list and sidebar show it. One board at a time, so a failure says which board and leaves the
 * rest where they were. Each step is safe to run twice (boards/moveBoard.ts).
 */
export interface MoveJob {
	board: BoardMeta
	stage: 'waiting' | 'starting' | MoveStage
	filesDone: number
	filesTotal: number
	/** Why it stopped. The queue goes on without it, and tries it again on Retry or the next visit. */
	error?: string
}

const KEY = 'moves'
const BATCH_KEY = 'movesBatch'

let jobs: readonly MoveJob[] = []
/** How many boards the current run of moves started with, for "3 of 7". Back to 0 once it is done. */
let batchTotal = 0
let loaded = false
const listeners = new Set<() => void>()

export function getMoves(): readonly MoveJob[] {
	return jobs
}

/** Boards moved so far in this run, and how many it has in all. */
export function getMoveBatch(): { done: number; total: number } {
	return { done: Math.max(0, batchTotal - jobs.length), total: Math.max(batchTotal, jobs.length) }
}

export function subscribeToMoves(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The move a board is in, if any. */
export function moveFor(boardId: string): MoveJob | undefined {
	return jobs.find((job) => job.board.id === boardId)
}

/** Whether a move has hold of its board, which must not be open meanwhile. */
export const isUnderWay = (job: MoveJob | undefined): boolean => !!job && !job.error && job.stage !== 'waiting'

async function setJobs(kv: KvStore, next: readonly MoveJob[]): Promise<void> {
	jobs = next
	if (!next.length) batchTotal = 0
	for (const listener of listeners) listener()
	await kv.set(KEY, next)
	await kv.set(BATCH_KEY, batchTotal)
}

function update(kv: KvStore, boardId: string, patch: Partial<MoveJob>): Promise<void> {
	return setJobs(
		kv,
		jobs.map((job) => (job.board.id === boardId ? { ...job, ...patch } : job))
	)
}

export interface MoveRunner {
	platform: PlatformAdapter
	/** Whether the user is in the middle of something on this board: it waits its turn until they stop. */
	isBusy(boardId: string): boolean
	/** Called as each board arrives or fails, so the lists show it where it now is. */
	onMoved(): Promise<void>
}

let runner: MoveRunner | null = null
let running = false

const again = ({ error: _error, ...job }: MoveJob): MoveJob => ({ ...job, stage: 'waiting' })

/**
 * Restores the queue from the last visit and starts on it, giving failed moves another try. Called each
 * time the app finds its server.
 */
export async function startMoves(next: MoveRunner): Promise<void> {
	runner = next
	if (!loaded) {
		loaded = true
		const saved = (await next.platform.kv.get<(MoveJob & { to?: string })[]>(KEY)) ?? []
		batchTotal = saved.length ? ((await next.platform.kv.get<number>(BATCH_KEY)) ?? saved.length) : 0
		// Boards could once be moved off the server too. One that was on its way stays on the server.
		jobs = [...saved.filter((job) => job.to !== 'device').map(({ to: _to, ...job }) => job), ...jobs]
	}
	// A move cut off mid-step starts that step again; the steps don't mind.
	if (!running) await setJobs(next.platform.kv, jobs.map(again))
	void run()
}

/** Queues these boards to go to the server. Boards already queued are left be. */
export async function queueMoves(kv: KvStore, boards: readonly BoardMeta[]): Promise<void> {
	const fresh = boards
		.filter((board) => !moveFor(board.id))
		.map((board): MoveJob => ({ board, stage: 'waiting', filesDone: 0, filesTotal: 0 }))
	if (!fresh.length) return
	batchTotal = Math.max(batchTotal, jobs.length) + fresh.length
	await setJobs(kv, [...jobs, ...fresh])
	void run()
}

export async function retryMove(kv: KvStore, boardId: string): Promise<void> {
	if (!moveFor(boardId)) return
	await setJobs(
		kv,
		jobs.map((job) => (job.board.id === boardId ? again(job) : job))
	)
	void run()
}

/** A board that has gone up, or was deleted before it did. */
export async function forgetMove(kv: KvStore, boardId: string): Promise<void> {
	if (!moveFor(boardId)) return
	await setJobs(
		kv,
		jobs.filter((job) => job.board.id !== boardId)
	)
}

/** How long before looking again at a board someone is busy on. */
const BUSY_MS = 1_000

async function run(): Promise<void> {
	if (running || !runner) return
	running = true
	const { platform, isBusy, onMoved } = runner
	try {
		for (;;) {
			const waiting = jobs.filter((job) => !job.error)
			if (!waiting.length) return
			const job = waiting.find((job) => !isBusy(job.board.id))
			if (!job) {
				await new Promise((resolve) => setTimeout(resolve, BUSY_MS))
				continue
			}
			const id = job.board.id
			const progress = (stage: MoveStage, filesDone?: number, filesTotal?: number) =>
				void update(platform.kv, id, {
					stage,
					...(filesDone !== undefined ? { filesDone } : {}),
					...(filesTotal !== undefined ? { filesTotal } : {}),
				})
			try {
				// Under way from here, which closes the board wherever this window has it open.
				await update(platform.kv, id, { stage: 'starting' })
				if (!(await withBoardAlone(id, () => moveBoardToServer(platform, id, progress)))) {
					throw new Error('It is open in another window.')
				}
				// The lists first: the board is on the server for them before it stops being under way.
				await onMoved()
				await forgetMove(platform.kv, id)
			} catch (error) {
				await update(platform.kv, id, { error: error instanceof Error ? error.message : String(error) })
				await onMoved()
			}
		}
	} finally {
		running = false
	}
}
