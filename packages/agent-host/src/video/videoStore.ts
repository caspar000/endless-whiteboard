import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isRecord, SESSION_DIR } from '../agent.js'
import type { Video } from './youtube.js'

/** The videos still to fetch, and the ones that can't be, with why. */
export interface Queue {
	waiting: string[]
	failed: Record<string, string>
}

/** What was fetched, on this Mac, so nothing is asked of YouTube twice. */
export class VideoStore {
	private readonly folder: string

	constructor(folder = join(SESSION_DIR, 'videos')) {
		this.folder = folder
		mkdirSync(folder, { recursive: true })
		// Pictures are only kept while they are being looked at.
		rmSync(this.pictures, { recursive: true, force: true })
	}

	private get pictures(): string {
		return join(this.folder, 'pictures')
	}

	private readJson(name: string): unknown {
		try {
			return JSON.parse(readFileSync(join(this.folder, name), 'utf8'))
		} catch {
			return null
		}
	}

	private writeJson(name: string, value: unknown): void {
		const file = join(this.folder, name)
		// Whole or not at all, if this stops halfway.
		writeFileSync(`${file}.new`, JSON.stringify(value))
		renameSync(`${file}.new`, file)
	}

	read(id: string): Video | null {
		const kept = this.readJson(`${id}.json`)
		return isRecord(kept) && kept.id === id && Array.isArray(kept.lines) ? (kept as unknown as Video) : null
	}

	write(video: Video): void {
		this.writeJson(`${video.id}.json`, video)
	}

	readQueue(): Queue {
		const kept = this.readJson('queue.json')
		if (!isRecord(kept)) return { waiting: [], failed: {} }
		return {
			waiting: Array.isArray(kept.waiting) ? kept.waiting.filter((id): id is string => typeof id === 'string') : [],
			failed: isRecord(kept.failed) ? Object.fromEntries(Object.entries(kept.failed).filter((e): e is [string, string] => typeof e[1] === 'string')) : {},
		}
	}

	writeQueue(queue: Queue): void {
		this.writeJson('queue.json', queue)
	}

	/** Where a video's picture goes. */
	pictureFile(id: string): string {
		mkdirSync(this.pictures, { recursive: true })
		return join(this.pictures, `${id}.video`)
	}
}
