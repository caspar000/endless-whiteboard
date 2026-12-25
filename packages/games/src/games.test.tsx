import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { baseSourceKey, resolveItemSource, setNetworkBridge, sourceEntries, type ServerJson } from '@lifeboard/node-kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_FILTER, choiceOf, describe as say, filterOf, matcher, type GameFilter } from './filter'
import type { GameRow, GamesIndex } from './format'
import { GameFilters } from './GameFilters'
// The barrel, as the app loads it: this is what registers the source.
import './index'
import { emptyNote, gamesOf, resetGames, watchGames } from './library'

const INDEX: GamesIndex = {
	state: 'ready',
	version: 'v1',
	genres: ['Action', 'Puzzle', 'Sports'],
	platforms: [
		{ slug: 'arcade', name: 'Arcade', category: 'Arcade', count: 1, best: 0 },
		{ slug: 'sony-playstation', name: 'Sony Playstation', category: 'Consoles', count: 4, best: 4 },
	],
}
const PS1: GameRow[] = [
	[1, 'Vib-Ribbon', 1999, 'NanaOn-Sha', [0], 3.9, 12, 'vib.png', 'vib-box.jpg', 0],
	[2, 'LSD: Dream Emulator', 1998, 'Asmik Ace', [1], 4.2, 40, 'lsd.png', '', 0],
	[3, 'Some Football', 0, 'EA', [2], 4.8, 99, '', 'football.jpg', 0],
	[4, 'A Demo', 2010, '', [0], 0, 0, 'demo.png', '', 1],
]
const ARCADE: GameRow[] = [[9, 'Osman', 1996, 'Mitchell', [0], 3.9, 8, 'osman.png', '', 0]]

let answers: Record<string, ServerJson>
let asked: string[]

beforeEach(() => {
	resetGames()
	asked = []
	answers = {
		'/api/games': { ok: true, data: INDEX },
		'/api/games/v1/sony-playstation': { ok: true, data: { 'sony-playstation': PS1 } },
		'/api/games/v1/all': { ok: true, data: { arcade: ARCADE, 'sony-playstation': PS1 } },
	}
	setNetworkBridge({
		getJson: async () => null,
		getBlob: async () => null,
		getText: async () => ({ ok: false, reason: 'unavailable', message: '' }),
		getServerJson: async (path) => {
			asked.push(path)
			return answers[path] ?? { ok: false, reason: 'missing' }
		},
	})
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
const titles = (choiceId: string) => gamesOf(choiceId).map((e) => e.title)

describe('filters', () => {
	it('are the same after a trip through a choice id', () => {
		const filter: GameFilter = { platforms: ['arcade', 'sony-playstation'], from: 1990, to: 1999, genres: ["Beat 'em Up", 'Puzzle'], rating: 'best', skip: false, homebrew: false, picture: 'box' }
		expect(filterOf(choiceOf(filter))).toEqual(filter)
		expect(choiceOf(NO_FILTER)).toBe('all')
		expect(filterOf('all')).toEqual(NO_FILTER)
		expect(filterOf('something-else')).toBeNull()
	})

	it('are said in the card’s header', () => {
		const platforms = INDEX.state === 'ready' ? INDEX.platforms : []
		expect(say(NO_FILTER, platforms)).toBe('All games')
		expect(say({ ...NO_FILTER, platforms: ['sony-playstation'], from: 1994, to: 1999 }, platforms)).toBe('Sony Playstation, 1994 to 1999')
		expect(say({ ...NO_FILTER, platforms: ['a', 'b', 'c'], to: 1989, genres: ['Puzzle'] }, platforms)).toBe('3 platforms, up to 1989, Puzzle')
	})

	it.each<[string, Partial<GameFilter>, number[]]>([
		['nothing but the genres nobody asked for', {}, [1, 2, 4]],
		['a skipped genre comes back when picked', { genres: ['Sports'] }, [3]],
		['every genre', { skip: false }, [1, 2, 3, 4]],
		['years leave out a game of unknown year', { from: 1999, skip: false }, [1, 4]],
		['homebrew', { homebrew: false }, [1, 2]],
		['80% or more', { rating: '80' }, [2]],
		['the best of its platform', { rating: 'best' }, [2]],
		['hardly rated', { rating: 'few' }, [4]],
	])('match: %s', (_, change, ids) => {
		if (INDEX.state !== 'ready') return
		const matches = matcher({ ...NO_FILTER, ...change }, { best: 4 }, INDEX.genres)
		expect(PS1.filter(matches).map((row) => row[0])).toEqual(ids)
	})
})

describe('reading games', () => {
	it('downloads only the platform a card draws from, once', async () => {
		const choice = 'all?p=sony-playstation'
		expect(emptyNote(choice)?.title).toBe('Loading games')
		const stop = [watchGames(choice), watchGames(choice)]
		await settle()
		expect(asked).toEqual(['/api/games', '/api/games/v1/sony-playstation'])
		expect(titles(choice)).toEqual(['Vib-Ribbon', 'LSD: Dream Emulator', 'A Demo'])
		expect(gamesOf(choice)).toBe(gamesOf(choice))
		stop.forEach((release) => release())
	})

	it('shows a game’s screenshot, or its box when asked, and flips past screenshots alone', async () => {
		const stop = watchGames('all?p=sony-playstation')
		await settle()
		expect(gamesOf('all?p=sony-playstation')[0]).toEqual({
			id: '1',
			title: 'Vib-Ribbon',
			creator: 'NanaOn-Sha',
			year: '1999',
			cover: 'https://images.launchbox-app.com/vib.png',
			flip: 'https://images.launchbox-app.com/vib.png',
			url: 'https://gamesdb.launchbox-app.com/games/details/1',
			detail: 'Sony Playstation · 78%',
			group: 'Sony Playstation',
		})
		const football = gamesOf('all?p=sony-playstation&g=Sports&pic=box')[0]!
		expect([football.cover, football.flip]).toEqual(['https://images.launchbox-app.com/football.jpg', ''])
		stop()
	})

	it('keeps asking while the server fetches the games for the first time', async () => {
		vi.useFakeTimers()
		answers['/api/games'] = { ok: true, data: { state: 'preparing' } }
		const stop = watchGames('all')
		await vi.advanceTimersByTimeAsync(10)
		expect(emptyNote('all')?.title).toBe('Fetching every game')
		answers['/api/games'] = { ok: true, data: INDEX }
		await vi.advanceTimersByTimeAsync(3100)
		expect(gamesOf('all').map((e) => e.group)).toEqual(['Arcade', 'Sony Playstation', 'Sony Playstation', 'Sony Playstation'])
		stop()
	})

	it('reads the index again when the server has renewed its lists', async () => {
		vi.useFakeTimers()
		const stop = watchGames('all?p=arcade')
		answers['/api/games'] = { ok: true, data: INDEX }
		await vi.advanceTimersByTimeAsync(10)
		expect(emptyNote('all?p=arcade')?.title).toBe('Couldn’t read the games')
		answers['/api/games/v1/arcade'] = { ok: true, data: { arcade: ARCADE } }
		await vi.advanceTimersByTimeAsync(60_100)
		expect(titles('all?p=arcade')).toEqual(['Osman'])
		stop()
	})

	it('says so without a server, and when nothing matches', async () => {
		const stop = watchGames('all?p=sony-playstation&from=1970&to=1971')
		await settle()
		expect(emptyNote('all?p=sony-playstation&from=1970&to=1971')?.title).toBe('No game matches')
		stop()
		resetGames()
		answers['/api/games'] = { ok: false, reason: 'unavailable' }
		watchGames('all')
		await settle()
		expect(emptyNote('all')?.title).toBe('Games need the server')
	})
})

describe('the source', () => {
	it('keeps stamps under one key whatever the filters', async () => {
		expect(baseSourceKey('games:all?p=arcade&r=best')).toBe('games:all')
		expect(baseSourceKey('feeds:all')).toBe('feeds:all')
		const stop = watchGames('all')
		await settle()
		expect(resolveItemSource('games:all?p=arcade').name).toBe('Arcade')
		expect(sourceEntries('games:all?p=arcade').map((e) => e.title)).toEqual(['Osman'])
		stop()
	})
})

describe('the filter form', () => {
	it('writes each change into the choice', async () => {
		const changes: string[] = []
		render(<GameFilters choiceId="all?r=80" onChange={(id) => changes.push(id)} />)
		await settle()
		fireEvent.click(screen.getByLabelText(/Sony Playstation/))
		fireEvent.click(screen.getByRole('button', { name: 'Puzzle' }))
		fireEvent.change(screen.getByLabelText('From year'), { target: { value: '199' } })
		fireEvent.change(screen.getByLabelText('From year'), { target: { value: '1994' } })
		fireEvent.change(screen.getByLabelText('Picture'), { target: { value: 'box' } })
		expect(changes).toEqual(['all?p=sony-playstation&r=80', 'all?g=Puzzle&r=80', 'all?from=1994&r=80', 'all?r=80&pic=box'])
		fireEvent.change(screen.getByLabelText('Find a platform'), { target: { value: 'arc' } })
		expect(screen.queryByLabelText(/Sony Playstation/)).toBeNull()
	})
})
