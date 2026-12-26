import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { launchBoxGames, readGames, records } from './launchbox.ts'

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
		const { rows, fields, start } = await readGames(inPieces(XML, 100))
		expect(rows).toEqual([
			[1, 'Vib & Ribbon', 'NanaOn-Sha', 1999, 78.2, 12, ['play.jpg', 'us.png'], [0, [0, 1], 0]],
			[5, 'Otocky', 'ASCII', 1987, 0, 0, ['', 'otocky.png'], [1, [], 1]],
		])
		expect(fields.map((f) => [f.id, f.options])).toEqual([
			['platform', [{ name: 'Sony Playstation', group: 'Consoles' }, { name: 'Nintendo Famicom Disk System', group: 'Other' }]],
			['genre', [{ name: 'Music' }, { name: 'Action' }]],
			['release', [{ name: 'Released' }, { name: 'Homebrew' }]],
		])
		expect(start.without.genre).toContain('Sports')
	})

	it('is read from the zip it downloads', async () => {
		const maker = launchBoxGames(async (path) => writeFileSync(path, zipSync({ 'Other.xml': strToU8('<x/>'), 'Metadata.xml': strToU8(XML) })))
		expect((await maker.make(mkdtempSync(join(tmpdir(), 'lb-launchbox-')))).rows).toHaveLength(2)
	})
})
