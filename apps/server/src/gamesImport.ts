import { open } from 'node:fs/promises'
import type { Readable } from 'node:stream'
import { createInflateRaw } from 'node:zlib'
import { MIN_VOTES, type GamePlatform, type GameRow, type GamesFile } from '@lifeboard/games/format'

/**
 * LaunchBox's `Metadata.zip` read into the app's game lists (`@lifeboard/games/format`).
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

export interface GameLists {
	platforms: GamePlatform[]
	genres: string[]
	files: GamesFile
}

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

export function slugOf(name: string): string {
	return name
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
}

/** The rating the best quarter of a platform's games reach, or 0 when fewer than eight have enough votes. */
export function bestQuarter(rows: readonly GameRow[]): number {
	const rated = rows
		.filter((row) => row[6] >= MIN_VOTES)
		.map((row) => row[5])
		.sort((a, b) => b - a)
	return rated.length < 8 ? 0 : rated[Math.floor((rated.length - 1) / 4)]!
}

/** The best picture found so far, as its file name, and how good it is (lower is better). */
interface Picture {
	file: string
	rank: number
}

export async function readGames(chunks: AsyncIterable<Buffer | string>): Promise<GameLists> {
	const genres = new Map<string, number>()
	const categories = new Map<string, string>()
	/** Developers and platforms repeat, so each name is kept once. */
	const names = new Map<string, string>()
	const once = (text: string): string => {
		let kept = names.get(text)
		if (kept === undefined) {
			kept = own(text)
			names.set(kept, kept)
		}
		return kept
	}
	const games = new Map<number, { platform: string; row: GameRow; shot: Picture; box: Picture }>()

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
			const indexes = field(record, 'Genres')
				.split(';')
				.map((genre) => genre.trim())
				.filter(Boolean)
				.map((genre) => genres.get(genre) ?? (genres.set(own(genre), genres.size), genres.size - 1))
			games.set(id, {
				platform: once(platform),
				row: [
					id,
					own(title),
					Number.isInteger(year) && year > 1900 ? year : 0,
					once(field(record, 'Developer') || field(record, 'Publisher')),
					indexes,
					Math.round((Number(field(record, 'CommunityRating')) || 0) * 100) / 100,
					Number(field(record, 'CommunityRatingCount')) || 0,
					'',
					'',
					release === 'Homebrew' ? 1 : 0,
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

	const files: GamesFile = {}
	const platformNames = new Map<string, string>()
	for (const { platform, row, shot, box } of games.values()) {
		// A game nobody has pictured has nothing to show on the card.
		if (!shot.file && !box.file) continue
		const slug = slugOf(platform)
		if (!slug) continue
		row[7] = shot.file
		row[8] = box.file
		platformNames.set(slug, platform)
		;(files[slug] ??= []).push(row)
	}
	const platforms = Object.entries(files)
		.map(([slug, rows]) => {
			rows.sort((a, b) => a[1].localeCompare(b[1], 'en') || a[0] - b[0])
			const name = platformNames.get(slug)!
			return { slug, name, category: categories.get(name) || 'Other', count: rows.length, best: bestQuarter(rows) }
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'en'))
	return { platforms, genres: [...genres.keys()], files }
}
