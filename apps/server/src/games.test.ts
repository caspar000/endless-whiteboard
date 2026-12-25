import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import Fastify from 'fastify'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Games, registerGames } from './games.ts'
import { bestQuarter, readGames, records, slugOf } from './gamesImport.ts'
import type { GameRow, GamesIndex } from '@lifeboard/games/format'

const game = (id: number, name: string, platform: string, more = '') => `
  <Game>
    <Name>${name}</Name>
    <Overview>Two lines,
  the second two spaces in.</Overview>
    <DatabaseID>${id}</DatabaseID>
    <Platform>${platform}</Platform>${more}
  </Game>`
const image = (id: number, file: string, type: string, region = '') => `
  <GameImage>
    <DatabaseID>${id}</DatabaseID>
    <FileName>${file}</FileName>
    <Type>${type}</Type>${region ? `\n    <Region>${region}</Region>` : ''}
  </GameImage>`

const XML = `<?xml version="1.0" standalone="yes"?>
<LaunchBox>${[
	game(
		1,
		'Vib &amp; Ribbon',
		'Sony Playstation',
		`
    <ReleaseDate>1999-12-09T00:00:00-08:00</ReleaseDate>
    <ReleaseType>Released</ReleaseType>
    <CommunityRating>3.9123</CommunityRating>
    <CommunityRatingCount>12</CommunityRatingCount>
    <Genres>Music; Action</Genres>
    <Developer>NanaOn-Sha</Developer>`
	),
	game(2, 'No Picture', 'Sony Playstation'),
	game(3, 'A Hack', 'Sony Playstation', '\n    <ReleaseType>ROM Hack</ReleaseType>'),
	game(4, 'Beach Strip Poker', 'Sony Playstation'),
	game(5, 'Otocky', 'Nintendo Famicom Disk System', '\n    <ReleaseYear>1987</ReleaseYear>\n    <Genres />\n    <ReleaseType>Homebrew</ReleaseType>\n    <Publisher>ASCII</Publisher>'),
].join('')}
  <Platform>
    <Name>Sony Playstation</Name>
    <Category>Consoles</Category>
  </Platform>${[
		image(1, 'jp.png', 'Box - Front', 'Japan'),
		image(1, 'us.png', 'Box - Front', 'North America'),
		image(1, 'title.png', 'Screenshot - Game Title'),
		image(1, 'play.jpg', 'Screenshot - Gameplay'),
		image(1, 'back.jpg', 'Box - Back'),
		image(3, 'hack.jpg', 'Box - Front'),
		image(4, 'poker.jpg', 'Box - Front'),
		image(5, '../../etc/passwd', 'Screenshot - Gameplay'),
		image(5, 'otocky.png', 'Box - Front'),
	].join('')}
</LaunchBox>`

/** The file in pieces that end anywhere, as a stream gives it. */
async function* inPieces(text: string, size: number) {
	const bytes = Buffer.from(text)
	for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size)
}

describe('reading LaunchBox’s file', () => {
	it('finds the same records however the stream is cut', async () => {
		const read = async (size: number) => {
			const out: string[] = []
			for await (const [tag, record] of records(inPieces(XML, size))) out.push(`${tag} ${record}`)
			return out
		}
		const whole = await read(1 << 20)
		expect(whole).toHaveLength(5 + 1 + 9)
		expect(await read(7)).toEqual(whole)
	})

	it('keeps playable games that have a picture, with the best picture of each kind', async () => {
		const { platforms, genres, files } = await readGames(inPieces(XML, 100))
		expect(genres).toEqual(['Music', 'Action'])
		expect(files).toEqual({
			'sony-playstation': [[1, 'Vib & Ribbon', 1999, 'NanaOn-Sha', [0, 1], 3.91, 12, 'play.jpg', 'us.png', 0]],
			'nintendo-famicom-disk-system': [[5, 'Otocky', 1987, 'ASCII', [], 0, 0, '', 'otocky.png', 1]],
		})
		expect(platforms.map((p) => [p.name, p.category, p.count])).toEqual([
			['Nintendo Famicom Disk System', 'Other', 1],
			['Sony Playstation', 'Consoles', 1],
		])
	})

	it('names files plainly, and says what a platform’s best quarter is', () => {
		expect(slugOf('Sega Mega Drive / Genesis')).toBe('sega-mega-drive-genesis')
		const rated = (rating: number, votes = 9): GameRow => [1, '', 0, '', [], rating, votes, '', '', 0]
		expect(bestQuarter([1, 2, 3, 4, 5, 1, 2, 3, 4].map((r) => rated(r)))).toBe(4)
		expect(bestQuarter([5, 5, 5].map((r) => rated(r)))).toBe(0)
		expect(bestQuarter(Array.from({ length: 20 }, () => rated(5, 2)))).toBe(0)
	})
})

describe('serving the games', () => {
	const log = { info: () => {}, warn: () => {} } as never
	const zip = () => zipSync({ 'Other.xml': strToU8('<x/>'), 'Metadata.xml': strToU8(XML) })

	it('imports on the first request, then serves each platform’s file', async () => {
		const dir = join(mkdtempSync(join(tmpdir(), 'lb-games-')), 'games')
		let downloads = 0
		const games = new Games(dir, log, async (path) => {
			downloads++
			writeFileSync(path, zip())
		})
		const app = Fastify()
		registerGames(app, games)
		expect(downloads).toBe(0)
		expect((await app.inject('/api/games')).json()).toEqual({ state: 'preparing' })
		await games.refresh()
		const index = (await app.inject('/api/games')).json<GamesIndex>()
		if (index.state !== 'ready') throw new Error(index.state)
		expect(index).not.toHaveProperty('importedAt')
		const file = await app.inject(`/api/games/${index.version}/sony-playstation`)
		expect(file.headers['content-encoding']).toBe('gzip')
		expect(file.headers['cache-control']).toContain('immutable')
		expect(Object.keys(JSON.parse(gunzipSync(file.rawPayload).toString()) as object)).toEqual(['sony-playstation'])
		const all = await app.inject(`/api/games/${index.version}/all`)
		expect(Object.keys(JSON.parse(gunzipSync(all.rawPayload).toString()) as object)).toHaveLength(2)
		expect((await app.inject(`/api/games/${index.version}/nope`)).statusCode).toBe(404)
		expect((await app.inject(`/api/games/${index.version}/..%2f..%2fcurrent`)).statusCode).toBe(404)
		// The zip is gone, and a restarted server has the lists without fetching them again.
		expect(readdirSync(dir).sort()).toEqual(['current.json', index.version])
		expect(new Games(dir, log).index()).toEqual(index)
		expect(downloads).toBe(1)
	})

	it('renews lists a month old, serving the old ones meanwhile', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'lb-games-'))
		let downloads = 0
		const games = new Games(dir, log, async (path) => {
			downloads++
			writeFileSync(path, zip())
		})
		await games.refresh()
		const first = games.index()
		expect(downloads).toBe(1)
		expect(games.index(Date.now() + 31 * 24 * 60 * 60 * 1000)).toEqual(first)
		await games.refresh()
		expect(downloads).toBe(2)
	})

	it('says when it failed, and waits before trying again', async () => {
		let downloads = 0
		const games = new Games(mkdtempSync(join(tmpdir(), 'lb-games-')), log, async () => {
			downloads++
			throw new Error('offline')
		})
		await games.refresh()
		expect(games.index()).toMatchObject({ state: 'failed' })
		expect(downloads).toBe(1)
		expect(games.index(Date.now() + 11 * 60 * 1000)).toEqual({ state: 'preparing' })
		await games.refresh()
		expect(downloads).toBe(2)
	})
})
