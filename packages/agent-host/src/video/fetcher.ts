import { rmSync } from 'node:fs'
import { Missing } from './run.js'
import { Routes } from './routes.js'
import { VideoStore, type Queue } from './videoStore.js'
import { downloadPicture, fetchVideo, Limited, Offline, Unavailable, type Video } from './youtube.js'

/** Between two videos fetched in the background, and between two somebody is waiting for. */
const APART = 12_000
const APART_URGENT = 2_000
/** How often it looks whether the Mac is online again. */
const LOOK_AGAIN = 60_000
/** How long a downloaded picture is kept after it was last looked at. */
const KEEP_PICTURE = 20 * 60_000
const TRIES = 3

/** No way out will be tried before `until`. */
export class Resting extends Error {
	constructor(readonly until: number) {
		super('YouTube is limiting this address.')
	}
}

export interface FetcherOptions {
	store?: VideoStore
	routes?: Routes
	fetch?: (id: string, proxy: string | null) => Promise<Video>
	picture?: (id: string, file: string, proxy: string | null) => Promise<void>
	/** Tests make it shorter. */
	apart?: number
	log?: (message: string) => void
}

/**
 * Fetches videos one at a time and unhurried, in the background, keeping each. What an agent is waiting for
 * goes first. When YouTube limits one way out it takes the other, or rests and goes on by itself, after a
 * restart as well.
 */
export class VideoFetcher {
	readonly store: VideoStore
	readonly routes: Routes
	private readonly fetch: NonNullable<FetcherOptions['fetch']>
	private readonly picture: NonNullable<FetcherOptions['picture']>
	private readonly apart: number
	private readonly log: (message: string) => void
	private queue: Queue
	private readonly urgent = new Set<string>()
	private readonly tries = new Map<string, number>()
	private readonly pictures = new Map<string, { file: string; timer: ReturnType<typeof setTimeout> }>()
	private lane: Promise<unknown> = Promise.resolve()
	private last = 0
	private wake: () => void = () => {}
	private working = false
	private closed = false
	/** Why nothing is being fetched, for `status`. */
	private held = ''
	restingUntil = 0

	constructor(options: FetcherOptions = {}) {
		this.store = options.store ?? new VideoStore()
		this.routes = options.routes ?? new Routes()
		this.fetch = options.fetch ?? fetchVideo
		this.picture = options.picture ?? downloadPicture
		this.apart = options.apart ?? APART
		this.log = options.log ?? (() => {})
		this.queue = this.store.readQueue()
		if (this.queue.waiting.length) void this.work()
	}

	/** Puts videos in the queue, those not kept yet. `now` puts them first, and tries one that failed again. */
	want(ids: readonly string[], now = false): void {
		const missing = [...new Set(ids)].filter((id) => !this.store.read(id) && (now || !this.queue.failed[id]))
		if (now) {
			// Somebody asks again, so it is tried again, whatever was wrong.
			this.held = ''
			this.restingUntil = 0
			for (const id of missing) {
				this.urgent.add(id)
				delete this.queue.failed[id]
				this.tries.delete(id)
			}
			this.queue.waiting = [...missing, ...this.queue.waiting.filter((id) => !missing.includes(id))]
		} else this.queue.waiting = [...new Set([...this.queue.waiting, ...missing])]
		this.store.writeQueue(this.queue)
		if (this.working) this.wake()
		else if (this.queue.waiting.length) void this.work()
	}

	/** Those of `ids` that are kept, once all are or can't be, or after `patience`. */
	async have(ids: readonly string[], patience: number): Promise<Video[]> {
		this.want(ids, true)
		const end = Date.now() + patience
		const pending = () => ids.some((id) => this.queue.waiting.includes(id))
		while (pending() && Date.now() < end && !this.held && !this.restingUntil && !this.closed) await new Promise((resolve) => setTimeout(resolve, 100))
		return ids.flatMap((id) => this.store.read(id) ?? [])
	}

	failure(id: string): string | undefined {
		return this.queue.failed[id]
	}

	/** There is another way out now, so it doesn't wait for the old one. */
	goOn(): void {
		this.routes.renew()
		this.restingUntil = 0
		this.wake()
	}

	/** How it stands, of all videos or of these. */
	status(of?: readonly string[]): { ready: number; waiting: number; failed: Record<string, string>; minutesLeft: number; held: string } {
		const counts = (id: string) => !of || of.includes(id)
		const waiting = this.queue.waiting.filter(counts).length
		return {
			ready: of ? of.filter((id) => this.store.read(id)).length : 0,
			waiting,
			failed: Object.fromEntries(Object.entries(this.queue.failed).filter(([id]) => counts(id))),
			// Each takes a few seconds of its own on top.
			minutesLeft: Math.ceil((waiting * (this.apart + 6_000)) / 60_000),
			held: this.held,
		}
	}

	/** One request at a time, over whichever way is open. */
	private through<T>(work: (proxy: string | null) => Promise<T>): Promise<T> {
		const turn = this.lane.then(async () => {
			for (;;) {
				const route = await this.routes.pick()
				if ('until' in route) throw new Resting(route.until)
				const early = this.last + Math.min(APART_URGENT, this.apart) - Date.now()
				if (early > 0) await new Promise((resolve) => setTimeout(resolve, early))
				try {
					const done = await work(route.proxy)
					this.routes.worked(route)
					return done
				} catch (error) {
					// A server that leads nowhere is left like one that is refused.
					if (!(error instanceof Limited || (route.proxy && error instanceof Offline))) throw error
					this.log(`YouTube limited ${route.name}: ${error.message}`)
					this.routes.limited(route)
				} finally {
					this.last = Date.now()
				}
			}
		})
		this.lane = turn.catch(() => {})
		return turn
	}

	private async nap(ms: number): Promise<void> {
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, ms)
			this.wake = () => {
				clearTimeout(timer)
				resolve()
			}
		})
		this.wake = () => {}
	}

	private async work(): Promise<void> {
		if (this.working) return
		this.working = true
		this.held = ''
		try {
			while (!this.closed) {
				const id = this.queue.waiting[0]
				if (!id) return
				const early = this.last + (this.urgent.has(id) ? 0 : this.apart) - Date.now()
				if (early > 0) {
					await this.nap(early)
					continue
				}
				try {
					this.store.write(await this.through((proxy) => this.fetch(id, proxy)))
					this.over(id)
					this.restingUntil = 0
					this.held = ''
				} catch (error) {
					if (this.closed) return
					if (error instanceof Missing) {
						this.held = error.message
						return
					}
					if (error instanceof Resting) {
						this.restingUntil = error.until
						// So one video it always refuses doesn't hold up the others.
						this.queue.waiting = [...this.queue.waiting.filter((other) => other !== id), id]
						await this.nap(Math.max(1_000, error.until - Date.now()))
					} else if (error instanceof Offline) {
						this.held = `YouTube can't be reached: ${error.message}`
						await this.nap(LOOK_AGAIN)
					} else this.missed(id, error)
				}
			}
		} finally {
			this.working = false
		}
	}

	private over(id: string, reason?: string): void {
		this.queue.waiting = this.queue.waiting.filter((other) => other !== id)
		if (reason) this.queue.failed[id] = reason
		this.urgent.delete(id)
		this.tries.delete(id)
		this.store.writeQueue(this.queue)
	}

	private missed(id: string, error: unknown): void {
		const reason = error instanceof Error ? error.message : String(error)
		const tries = (this.tries.get(id) ?? 0) + 1
		this.log(`Video ${id}: ${reason}`)
		if (error instanceof Unavailable || tries >= TRIES) return this.over(id, reason)
		this.tries.set(id, tries)
		this.queue.waiting = [...this.queue.waiting.filter((other) => other !== id), id]
	}

	/** The file with a video's picture, downloaded when it isn't here. It goes again soon after. */
	async pictureOf(id: string): Promise<string> {
		const kept = this.pictures.get(id)
		if (kept) {
			clearTimeout(kept.timer)
			kept.timer = this.forgetLater(id)
			return kept.file
		}
		const file = this.store.pictureFile(id)
		await this.through((proxy) => this.picture(id, file, proxy))
		this.pictures.set(id, { file, timer: this.forgetLater(id) })
		return file
	}

	private forgetLater(id: string): ReturnType<typeof setTimeout> {
		const timer = setTimeout(() => this.forget(id), KEEP_PICTURE)
		timer.unref?.()
		return timer
	}

	private forget(id: string): void {
		const kept = this.pictures.get(id)
		if (!kept) return
		clearTimeout(kept.timer)
		this.pictures.delete(id)
		rmSync(kept.file, { force: true })
	}

	close(): void {
		this.closed = true
		this.wake()
		this.routes.close()
		for (const id of [...this.pictures.keys()]) this.forget(id)
	}
}
