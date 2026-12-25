import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { LISTS_API, MIN_VOTES, WHOLE, type ListIndex, type ListInfo, type ListRow, type ListState } from '@lifeboard/backlog/list-format'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'

/**
 * The large lists a backlog can hold (`@lifeboard/backlog/list-format`), kept here so that no browser
 * has to fetch a whole database, and no vault has to hold one.
 *
 * Nothing here knows what a list is of. A `ListMaker` fetches one from wherever it comes from and hands
 * over its rows and what they mean; this keeps the files, serves them, and renews them.
 *
 * Nothing is fetched until someone first asks for a list, so a server nobody uses one on never does.
 * After that it is renewed when it is a month old, with the old one serving meanwhile.
 *
 * On disk, under `<data dir>/lists/<list id>`: a folder per version, and `current.json`, the index
 * naming the one being served. It can all be deleted: the next request builds it again.
 */

const MONTH_MS = 30 * 24 * 60 * 60 * 1000
/** After a failure, how long before trying again. */
const RETRY_MS = 10 * 60 * 1000
/** What a version or a part can be called: these become paths. */
const NAME = /^[a-z0-9-]{1,80}$/

const gzipped = promisify(gzip)

/** A list as it was fetched. The counts, the scores to beat and the files are worked out from the rows. */
export interface MadeList extends Pick<ListIndex, 'pictures' | 'page' | 'start'> {
	fields: Array<{ id: string; label: string; noun: string; options: Array<{ name: string; group?: string }> }>
	rows: ListRow[]
}

export interface ListMaker {
	info: ListInfo
	/** Fetches the list. `dir` is an empty folder for its downloads, deleted afterwards. */
	make(dir: string): Promise<MadeList>
}

type Kept = ListIndex & { importedAt: number }
type Log = Pick<FastifyBaseLogger, 'info' | 'warn'>

/** The score the best quarter of some rows reach, or 0 when fewer than eight have enough votes. */
export function bestQuarter(rows: readonly ListRow[]): number {
	const scores = rows
		.filter((row) => row[5] >= MIN_VOTES)
		.map((row) => row[4])
		.sort((a, b) => b - a)
	return scores.length < 8 ? 0 : scores[Math.floor((scores.length - 1) / 4)]!
}

const valuesOf = (row: ListRow, field: number): readonly number[] => {
	const value = row[7][field]
	return value === undefined ? [] : typeof value === 'number' ? [value] : value
}

export class KeptList {
	private current: Kept | null = null
	private running: Promise<void> | null = null
	private failure: { message: string; at: number } | null = null
	private readonly dir: string
	private readonly log: Log
	readonly maker: ListMaker

	constructor(dir: string, maker: ListMaker, log: Log) {
		this.dir = dir
		this.maker = maker
		this.log = log
		try {
			this.current = JSON.parse(readFileSync(join(dir, 'current.json'), 'utf8')) as Kept
		} catch {
			// Never fetched, or deleted: the first request fetches it.
		}
	}

	/** What there is now. Starts fetching when there is nothing, or it is a month old. */
	state(now = Date.now()): ListState {
		const stale = !this.current || now - this.current.importedAt > MONTH_MS
		const waiting = this.failure !== null && now - this.failure.at < RETRY_MS
		if (stale && !waiting) void this.refresh()
		if (this.current) {
			const { importedAt: _, ...index } = this.current
			return { state: 'ready', ...index }
		}
		return this.failure && !this.running ? { state: 'failed', message: this.failure.message } : { state: 'preparing' }
	}

	/** A file of the version being served, gzipped, or null. */
	file(version: string, part: string): string | null {
		if (!NAME.test(version) || !NAME.test(part)) return null
		const path = join(this.dir, version, `${part}.json.gz`)
		return existsSync(path) ? path : null
	}

	/** Fetches now, unless that is already happening. Never rejects: a failure is kept for `state`. */
	refresh(): Promise<void> {
		this.running ??= this.build()
			.then(() => {
				this.failure = null
			})
			.catch((error: unknown) => {
				this.log.warn(`${this.maker.info.name} could not be fetched: ${String(error)}`)
				this.failure = { message: `${this.maker.info.name} could not be fetched.`, at: Date.now() }
			})
			.finally(() => {
				this.running = null
			})
		return this.running
	}

	private async build(): Promise<void> {
		const importedAt = Date.now()
		const version = `v${importedAt.toString(36)}`
		const downloads = join(this.dir, `${version}.download`)
		const building = join(this.dir, `${version}.part`)
		await mkdir(downloads, { recursive: true })
		await mkdir(building, { recursive: true })
		try {
			const { rows, fields, pictures, page, start } = await this.maker.make(downloads)
			if (!rows.length) throw new Error('It held nothing.')
			const collator = new Intl.Collator('en')
			rows.sort((a, b) => collator.compare(a[1], b[1]) || a[0] - b[0])
			const parts = fields[0]!.options.map((): ListRow[] => [])
			for (const row of rows) for (const at of valuesOf(row, 0)) parts[at]!.push(row)
			const counts = fields.map((field) => field.options.map(() => 0))
			for (const row of rows) fields.forEach((_, f) => valuesOf(row, f).forEach((at) => counts[f]![at]!++))

			const write = async (part: string, held: ListRow[]) => writeFile(join(building, `${part}.json.gz`), await gzipped(JSON.stringify(held)))
			for (const [at, held] of parts.entries()) await write(String(at), held)
			await write(WHOLE, rows)
			await rename(building, join(this.dir, version))

			const next: Kept = {
				version,
				count: rows.length,
				fields: fields.map((field, f) => ({
					...field,
					options: field.options.map((option, at) => ({ ...option, count: counts[f]![at]!, ...(f === 0 ? { best: bestQuarter(parts[at]!) } : {}) })),
				})),
				pictures,
				page,
				start,
				importedAt,
			}
			await writeFile(join(this.dir, 'current.json.part'), JSON.stringify(next))
			await rename(join(this.dir, 'current.json.part'), join(this.dir, 'current.json'))
			const previous = this.current?.version
			this.current = next
			// The version before stays, for a page that read its index a moment ago.
			for (const name of await readdir(this.dir)) {
				if (name !== 'current.json' && name !== version && name !== previous) await rm(join(this.dir, name), { recursive: true, force: true })
			}
			this.log.info(`Fetched ${this.maker.info.name}: ${rows.length} ${this.maker.info.kind.noun}.`)
		} finally {
			await rm(downloads, { recursive: true, force: true })
			await rm(building, { recursive: true, force: true })
		}
	}
}

export function registerLists(app: FastifyInstance, dir: string, makers: readonly ListMaker[]): void {
	const lists = new Map(makers.map((maker) => [maker.info.id, new KeptList(join(dir, maker.info.id), maker, app.log)]))
	const missing = { error: 'No such list.' }

	app.get(LISTS_API, async (): Promise<ListInfo[]> => makers.map((maker) => maker.info))

	app.get<{ Params: { id: string } }>(`${LISTS_API}/:id`, async (request, reply) => {
		const list = lists.get(request.params.id)
		return list ? reply.header('cache-control', 'no-store').send(list.state()) : reply.code(404).send(missing)
	})

	app.get<{ Params: { id: string; version: string; part: string } }>(`${LISTS_API}/:id/:version/:part`, async (request, reply) => {
		const { id, version, part } = request.params
		const path = lists.get(id)?.file(version, part)
		if (!path) return reply.code(404).send(missing)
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
