import { createWriteStream, existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { ALL_PLATFORMS, GAMES_API, type GamesIndex } from '@lifeboard/games/format'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { openZipEntry, readGames } from './gamesImport.ts'

/**
 * The games a randomizer can draw (`@lifeboard/games`): LaunchBox's database, kept here as one small
 * file per platform.
 *
 * A browser can't read LaunchBox's database itself. There is no way to ask it for one game, and the zip
 * it publishes comes without the header that would let another site's page read it. So the server
 * fetches the zip, keeps what the app shows, and deletes the zip.
 *
 * Nothing is fetched until someone first asks for games, so a server nobody uses them on never does.
 * After that the lists are renewed when they are a month old, with the old ones serving meanwhile.
 *
 * On disk, under `<data dir>/games`: a folder per version, and `current.json`, the index naming the one
 * being served. It can all be deleted: the next request builds it again.
 */

const LAUNCHBOX_ZIP = 'https://gamesdb.launchbox-app.com/Metadata.zip'
const MONTH_MS = 30 * 24 * 60 * 60 * 1000
/** After a failure, how long before trying again. */
const RETRY_MS = 10 * 60 * 1000
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000
/** What a version or a platform's file can be called: these become paths. */
const NAME = /^[a-z0-9-]{1,80}$/

const gzipped = promisify(gzip)

/** Puts the zip at `path`. Replaced in tests. */
export type Download = (path: string) => Promise<void>

const downloadLaunchBox: Download = async (path) => {
	const response = await fetch(LAUNCHBOX_ZIP, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
	if (!response.ok || !response.body) throw new Error(`LaunchBox answered ${response.status}.`)
	await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(path))
}

type ReadyIndex = Extract<GamesIndex, { state: 'ready' }>

export class Games {
	private current: (ReadyIndex & { importedAt: number }) | null = null
	private running: Promise<void> | null = null
	private failure: { message: string; at: number } | null = null
	private readonly dir: string
	private readonly log: Pick<FastifyBaseLogger, 'info' | 'warn'>
	private readonly download: Download

	constructor(dir: string, log: Pick<FastifyBaseLogger, 'info' | 'warn'>, download: Download = downloadLaunchBox) {
		this.dir = dir
		this.log = log
		this.download = download
		try {
			this.current = JSON.parse(readFileSync(join(dir, 'current.json'), 'utf8')) as ReadyIndex & { importedAt: number }
		} catch {
			// Never imported, or deleted: the first request imports.
		}
	}

	/** What there is now. Starts an import when there is nothing, or it is a month old. */
	index(now = Date.now()): GamesIndex {
		const stale = !this.current || now - this.current.importedAt > MONTH_MS
		const waiting = this.failure !== null && now - this.failure.at < RETRY_MS
		if (stale && !waiting) void this.refresh()
		if (this.current) {
			const { importedAt: _, ...index } = this.current
			return index
		}
		return this.failure && !this.running ? { state: 'failed', message: this.failure.message } : { state: 'preparing' }
	}

	/** A file of the version being served, gzipped, or null. */
	file(version: string, name: string): string | null {
		if (!NAME.test(version) || !NAME.test(name)) return null
		const path = join(this.dir, version, `${name}.json.gz`)
		return existsSync(path) ? path : null
	}

	/** Imports now, unless that is already happening. Never rejects: a failure is kept for `index`. */
	refresh(): Promise<void> {
		this.running ??= this.import()
			.then(() => {
				this.failure = null
			})
			.catch((error: unknown) => {
				this.log.warn(`The games could not be imported: ${String(error)}`)
				this.failure = { message: 'The games could not be fetched from LaunchBox.', at: Date.now() }
			})
			.finally(() => {
				this.running = null
			})
		return this.running
	}

	private async import(): Promise<void> {
		const importedAt = Date.now()
		const version = `v${importedAt.toString(36)}`
		const zip = join(this.dir, `${version}.zip`)
		const building = join(this.dir, `${version}.part`)
		await mkdir(building, { recursive: true })
		try {
			await this.download(zip)
			const { platforms, genres, files } = await readGames(await openZipEntry(zip, 'Metadata.xml'))
			if (!platforms.length) throw new Error('The file held no games.')
			for (const [slug, rows] of Object.entries(files)) {
				await writeFile(join(building, `${slug}.json.gz`), await gzipped(JSON.stringify({ [slug]: rows })))
			}
			await writeFile(join(building, `${ALL_PLATFORMS}.json.gz`), await gzipped(JSON.stringify(files)))
			await rename(building, join(this.dir, version))
			const next = { state: 'ready' as const, version, platforms, genres, importedAt }
			await writeFile(join(this.dir, 'current.json.part'), JSON.stringify(next))
			await rename(join(this.dir, 'current.json.part'), join(this.dir, 'current.json'))
			const previous = this.current?.version
			this.current = next
			// The version before stays, for a page that read its index a moment ago.
			for (const name of await readdir(this.dir)) {
				if (name !== 'current.json' && name !== version && name !== previous) await rm(join(this.dir, name), { recursive: true, force: true })
			}
			this.log.info(`Imported ${platforms.reduce((sum, p) => sum + p.count, 0)} games on ${platforms.length} platforms.`)
		} finally {
			await rm(zip, { force: true })
			await rm(building, { recursive: true, force: true })
		}
	}
}

export function registerGames(app: FastifyInstance, games: Games): void {
	app.get(GAMES_API, async (_request, reply) => reply.header('cache-control', 'no-store').send(games.index()))

	app.get<{ Params: { version: string; name: string } }>(`${GAMES_API}/:version/:name`, async (request, reply) => {
		const path = games.file(request.params.version, request.params.name)
		if (!path) return reply.code(404).send({ error: 'No such list of games.' })
		return (
			reply
				.header('content-type', 'application/json; charset=utf-8')
				.header('content-encoding', 'gzip')
				// A version's files never change, so a browser asks for each once.
				.header('cache-control', 'private, max-age=31536000, immutable')
				.send(readFileSync(path))
		)
	})
}
