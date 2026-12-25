import { createWriteStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { createInflateRaw } from 'node:zlib'
import type { ListRow } from '@lifeboard/backlog/list-format'
import type { ListMaker, MadeList } from './lists.ts'

/**
 * A list for `lists.ts`: every console, computer and arcade game in LaunchBox's database.
 *
 * A browser can't read that database itself. There is no way to ask it for one game, and the zip it
 * publishes comes without the header that would let another site's page read it.
 *
 * The XML inside is over 500 MB, so it is read as a stream, one record at a time, and only what the
 * app shows is kept. The file is LaunchBox's own export: a flat list of records two spaces in, with
 * every field on its own line, and no attributes. That is what lets this get by without an XML parser.
 */

/** Not games you can sit down and play: add-ons, altered copies of other games, and ones never finished. */
const SKIPPED_RELEASES = new Set(['DLC', 'ROM Hack', 'Unreleased'])
/** LaunchBox has no reliable mark for these, so they are found by their words. It misses some. */
const ADULT = /hentai|eroge|erotic|strip poker|pornograph/i

/** Best first: which of a game's pictures is its screenshot, and which its box. */
const SCREENSHOTS = ['Screenshot - Gameplay', 'Screenshot - Game Title']
const BOXES = ['Box - Front', 'Box - Front - Reconstructed', 'Fanart - Box - Front', 'Advertisement Flyer - Front', 'Cart - Front']
/** Of two pictures of one kind, the one whose text is most likely readable. */
const REGIONS = ['North America', 'United States', 'World', 'Europe', 'United Kingdom']

const LAUNCHBOX_ZIP = 'https://gamesdb.launchbox-app.com/Metadata.zip'
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000

/** Rarely a game to explore, so left out until someone takes them off the filter. */
const START_WITHOUT = ['Board Game', 'Casino', 'Compilation', 'Education', 'Quiz', 'Sports']

/** Puts the zip at `path`. Replaced in tests. */
export type Download = (path: string) => Promise<void>

const downloadLaunchBox: Download = async (path) => {
	const response = await fetch(LAUNCHBOX_ZIP, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
	if (!response.ok || !response.body) throw new Error(`LaunchBox answered ${response.status}.`)
	await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(path))
}

export const launchBoxGames = (download: Download = downloadLaunchBox): ListMaker => ({
	info: {
		id: 'launchbox-games',
		name: 'Every game',
		about: 'Console, computer and arcade games, from LaunchBox',
		// Screenshots are wider than tall and boxes the other way, so either sits whole on the mat.
		kind: { noun: 'games', one: 'game', creator: 'Developer', shape: 'poster' },
	},
	make: async (dir) => {
		const zip = join(dir, 'Metadata.zip')
		await download(zip)
		return readGames(await openZipEntry(zip, 'Metadata.xml'))
	},
})

/** Opens one file of a zip on disk, as a stream of its contents. Throws when it isn't there. */
export async function openZipEntry(path: string, name: string): Promise<Readable> {
	const file = await open(path)
	try {
		const { size } = await file.stat()
		// The list of files is at the end, found by its closing record.
		const tail = Buffer.alloc(Math.min(size, 65_557))
		await file.read(tail, 0, tail.length, size - tail.length)
		const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
		if (end < 0) throw new Error('This is not a zip file.')
		const directory = Buffer.alloc(tail.readUInt32LE(end + 12))
		await file.read(directory, 0, directory.length, tail.readUInt32LE(end + 16))
		for (let at = 0; at + 46 <= directory.length && directory.readUInt32LE(at) === 0x02014b50; ) {
			const nameLength = directory.readUInt16LE(at + 28)
			if (directory.toString('utf8', at + 46, at + 46 + nameLength) === name) {
				const method = directory.readUInt16LE(at + 10)
				const packed = directory.readUInt32LE(at + 20)
				const offset = directory.readUInt32LE(at + 42)
				const local = Buffer.alloc(30)
				await file.read(local, 0, 30, offset)
				const start = offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28)
				const raw = file.createReadStream({ start, end: start + packed - 1 })
				if (method === 0) return raw
				if (method !== 8) throw new Error(`${name} is packed in a way this can't read (${method}).`)
				const inflate = createInflateRaw()
				raw.on('error', (error) => inflate.destroy(error))
				return raw.pipe(inflate)
			}
			at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32)
		}
		throw new Error(`The zip has no ${name}.`)
	} catch (error) {
		await file.close()
		throw error
	}
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(text: string): string {
	return text.includes('&')
		? text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex: string, dec: string, name: string) =>
				hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? whole)
			)
		: text
}

/** A field of a record, or ''. */
function field(record: string, name: string): string {
	const from = record.indexOf(`<${name}>`)
	if (from < 0) return ''
	const start = from + name.length + 2
	const to = record.indexOf(`</${name}>`, start)
	return to < 0 ? '' : decode(record.slice(start, to)).trim()
}

/**
 * A string of its own. A slice of a longer string keeps the whole of it in memory, so without this the
 * few names kept from each record would hold on to all 500 MB of the file.
 */
const own = (text: string): string => Buffer.from(text).toString()

/** Every record of the file, as its tag and what is inside it. */
export async function* records(chunks: AsyncIterable<Buffer | string>): AsyncGenerator<[tag: string, record: string]> {
	const decoder = new TextDecoder()
	let rest = ''
	for await (const chunk of chunks) {
		rest += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
		let from = 0
		for (;;) {
			// A record closes two spaces in; its fields close four in.
			const close = rest.indexOf('\n  </', from)
			const end = close < 0 ? -1 : rest.indexOf('>', close)
			if (end < 0) break
			const tag = rest.slice(close + 5, end)
			const start = rest.indexOf(`<${tag}>`, from)
			if (start >= 0 && start < close) yield [tag, rest.slice(start, close)]
			from = end + 1
		}
		rest = rest.slice(from)
	}
}

/** A field's options, in the order they are first met. */
class Options {
	readonly names: string[] = []
	private readonly places = new Map<string, number>()

	place(name: string): number {
		let at = this.places.get(name)
		if (at === undefined) {
			at = this.names.length
			this.names.push(own(name))
			this.places.set(this.names[at]!, at)
		}
		return at
	}
}

/** The best picture found so far, as its file name, and how good it is (lower is better). */
interface Picture {
	file: string
	rank: number
}

export async function readGames(chunks: AsyncIterable<Buffer | string>): Promise<MadeList> {
	const [platforms, genres, releases] = [new Options(), new Options(), new Options()]
	const categories = new Map<string, string>()
	/** Developers repeat, so each name is kept once. */
	const names = new Map<string, string>()
	const once = (text: string): string => {
		let kept = names.get(text)
		if (kept === undefined) {
			kept = own(text)
			names.set(kept, kept)
		}
		return kept
	}
	const games = new Map<number, { row: ListRow; shot: Picture; box: Picture }>()

	const better = (now: Picture, file: string, kinds: readonly string[], type: string, region: string) => {
		const kind = kinds.indexOf(type)
		if (kind < 0) return
		const place = REGIONS.indexOf(region)
		const rank = kind * 10 + (place < 0 ? REGIONS.length : place)
		if (rank >= now.rank) return
		now.file = own(file)
		now.rank = rank
	}

	for await (const [tag, record] of records(chunks)) {
		if (tag === 'Game') {
			const id = Number(field(record, 'DatabaseID'))
			const title = field(record, 'Name')
			const platform = field(record, 'Platform')
			const release = field(record, 'ReleaseType')
			if (!Number.isInteger(id) || id <= 0 || !title || !platform || SKIPPED_RELEASES.has(release)) continue
			if (ADULT.test(record) || field(record, 'ESRB').startsWith('AO')) continue
			const year = Number(field(record, 'ReleaseYear') || field(record, 'ReleaseDate').slice(0, 4))
			const of = field(record, 'Genres')
				.split(';')
				.map((genre) => genre.trim())
				.filter(Boolean)
				.map((genre) => genres.place(genre))
			games.set(id, {
				row: [
					id,
					own(title),
					once(field(record, 'Developer') || field(record, 'Publisher')),
					Number.isInteger(year) && year > 1900 ? year : 0,
					// Theirs is out of five.
					Math.round((Number(field(record, 'CommunityRating')) || 0) * 200) / 10,
					Number(field(record, 'CommunityRatingCount')) || 0,
					['', ''],
					[platforms.place(platform), of, releases.place(release || 'Released')],
				],
				shot: { file: '', rank: Infinity },
				box: { file: '', rank: Infinity },
			})
		} else if (tag === 'GameImage') {
			const game = games.get(Number(field(record, 'DatabaseID')))
			if (!game) continue
			const [file, type, region] = [field(record, 'FileName'), field(record, 'Type'), field(record, 'Region')]
			// The app puts this in an address, so nothing but a plain picture's name.
			if (!/^[\w-]+\.(jpe?g|png|gif|webp)$/i.test(file)) continue
			better(game.shot, file, SCREENSHOTS, type, region)
			better(game.box, file, BOXES, type, region)
		} else if (tag === 'Platform') {
			categories.set(own(field(record, 'Name')), own(field(record, 'Category')))
		}
	}

	const rows: ListRow[] = []
	for (const { row, shot, box } of games.values()) {
		// A game nobody has pictured has nothing to show on a card.
		if (!shot.file && !box.file) continue
		row[6] = [shot.file, box.file]
		rows.push(row)
	}
	return {
		rows,
		fields: [
			{ id: 'platform', label: 'Platform', noun: 'platforms', options: platforms.names.map((name) => ({ name, group: categories.get(name) || 'Other' })) },
			{ id: 'genre', label: 'Genre', noun: 'genres', options: genres.names.map((name) => ({ name })) },
			{ id: 'release', label: 'Release', noun: 'kinds of release', options: releases.names.map((name) => ({ name })) },
		],
		pictures: {
			base: 'https://images.launchbox-app.com/',
			// A box is a scan of half a megabyte, a screenshot a few kilobytes.
			kinds: [
				{ id: 'screenshot', label: 'Gameplay', small: true },
				{ id: 'box', label: 'Box art' },
			],
		},
		page: 'https://gamesdb.launchbox-app.com/games/details/{id}',
		start: { only: {}, without: { genre: START_WITHOUT } },
	}
}
