import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { clearItemSources, registerItemSource, resolveItemSource, setNetworkBridge, sourceEntries, type ServerJson } from '@lifeboard/node-kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlogNodeDefinition } from '../definition'
import { addItem, addList, addTyped, filterList, newBacklog, readBacklog, type Backlog, type BacklogList } from '../model'
import { backlogSource, entriesOfBacklog, watchBacklog } from '../source'
import { backlogs } from '../store'
import { describe as say, matcher, withPart } from './filter'
import { NO_FILTER, type ListFilter, type ListIndex, type ListInfo, type ListRow, type ListState } from './format'
import { entriesOfList, resetLists } from './library'

/* A backlog holding a large list, with the server's answers given here. */

const GAMES: ListInfo = { id: 'games', name: 'Every game', about: 'From somewhere', kind: { noun: 'games', one: 'game', creator: 'Developer', shape: 'poster' } }
const INDEX: ListIndex = {
	version: 'v1',
	count: 5,
	fields: [
		{
			id: 'platform',
			label: 'Platform',
			noun: 'platforms',
			options: [
				{ name: 'Sony Playstation', group: 'Consoles', count: 4, best: 84 },
				{ name: 'Arcade', group: 'Arcade', count: 1, best: 0 },
			],
		},
		{ id: 'genre', label: 'Genre', noun: 'genres', options: [{ name: 'Action', count: 3 }, { name: 'Puzzle', count: 1 }, { name: 'Sports', count: 1 }] },
	],
	pictures: { base: 'https://pictures.example/', kinds: [{ id: 'screenshot', label: 'Gameplay', small: true }, { id: 'box', label: 'Box art' }] },
	page: 'https://games.example/{id}',
	start: { only: {}, without: { genre: ['Sports'] } },
}
const DEMO: ListRow = [4, 'A Demo', '', 2010, 0, 0, ['demo.png', ''], [0, [0]]]
const LSD: ListRow = [2, 'LSD: Dream Emulator', 'Asmik Ace', 1998, 84, 40, ['lsd.png', ''], [0, [1]]]
const OSMAN: ListRow = [9, 'Osman', 'Mitchell', 1996, 78, 8, ['osman.png', ''], [1, [0]]]
const FOOTBALL: ListRow = [3, 'Some Football', 'EA', 0, 96, 99, ['', 'football.jpg'], [0, [2]]]
const VIB: ListRow = [1, 'Vib-Ribbon', 'NanaOn-Sha', 1999, 78.2, 12, ['vib.png', 'vib-box.jpg'], [0, [0]]]
const PS1 = [DEMO, LSD, FOOTBALL, VIB]
const ALL = [DEMO, LSD, OSMAN, FOOTBALL, VIB]

const ready = (index: ListIndex): ServerJson => ({ ok: true, data: { state: 'ready', ...index } satisfies ListState })
let answers: Record<string, ServerJson>
let asked: string[]

beforeEach(() => {
	registerItemSource(backlogSource)
	resetLists()
	backlogs.replace({})
	asked = []
	answers = {
		'/api/lists': { ok: true, data: [GAMES] },
		'/api/lists/games': ready(INDEX),
		'/api/lists/games/v1/0': { ok: true, data: PS1 },
		'/api/lists/games/v1/all': { ok: true, data: ALL },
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
	clearItemSources()
	vi.useRealTimers()
})

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
const holding = (filter?: ListFilter): Backlog => {
	const backlog = { ...addList(newBacklog('b1', 'board-1'), GAMES), name: 'To play' }
	return filter ? filterList(backlog, 'games', filter) : backlog
}
const titles = () => entriesOfBacklog('b1').map((e) => e.title)
const only = (platform: string, more: Partial<ListFilter> = {}): ListFilter => ({ only: { platform: [platform] }, without: {}, ...more })

describe('a filter', () => {
	it.each<[string, Partial<ListFilter>, string[]]>([
		['everything', {}, ['A Demo', 'LSD: Dream Emulator', 'Osman', 'Some Football', 'Vib-Ribbon']],
		['one option of a field', { only: { genre: ['Puzzle'] } }, ['LSD: Dream Emulator']],
		['what is left out', { without: { genre: ['Sports', 'Action'] } }, ['LSD: Dream Emulator']],
		['an option the list no longer has', { only: { genre: ['Gone'] } }, []],
		['years, without an item of unknown year', { from: 1999 }, ['A Demo', 'Vib-Ribbon']],
		['years, both included', { from: 1996, to: 1998 }, ['LSD: Dream Emulator', 'Osman']],
		['a score', { score: 80 }, ['LSD: Dream Emulator', 'Some Football']],
		['the best of its platform, where enough are scored', { score: 'best' }, ['LSD: Dream Emulator', 'Some Football']],
		['the hardly scored', { score: 'few' }, ['A Demo']],
	])('matches %s', (_, filter, found) => {
		expect(ALL.filter(matcher({ ...NO_FILTER, ...filter }, INDEX)).map((row) => row[1])).toEqual(found)
	})

	it('moves an option between wanted, left out and neither, and keeps nothing empty', () => {
		const wanted = withPart(NO_FILTER, 'genre', 'Puzzle', 'only')
		expect(wanted).toEqual({ only: { genre: ['Puzzle'] }, without: {} })
		expect(withPart(wanted, 'genre', 'Puzzle', 'without')).toEqual({ only: {}, without: { genre: ['Puzzle'] } })
		expect(withPart(wanted, 'genre', 'Puzzle', 'any')).toEqual(NO_FILTER)
	})

	it('is said in a few words', () => {
		expect(say(NO_FILTER, INDEX)).toBe('')
		expect(say(only('Arcade', { from: 1994, to: 1999, score: 'best' }), INDEX)).toBe('Arcade, 1994 to 1999, the best rated')
		expect(say({ only: { platform: ['a', 'b', 'c'] }, without: {}, to: 1989 }, INDEX)).toBe('3 platforms, up to 1989')
		expect(say(INDEX.start, INDEX)).toBe('Sports left out')
	})
})

describe('a backlog holding a large list', () => {
	it('stores the list and its filter, never its items', () => {
		const stored = JSON.parse(JSON.stringify(holding(only('Arcade', { from: 1990, score: 'best', flat: true })))) as Record<string, unknown>
		expect(readBacklog(stored)).toEqual(holding(only('Arcade', { from: 1990, score: 'best', flat: true })))
		expect(readBacklog(JSON.parse(JSON.stringify(holding())))).toEqual(holding())
		expect(JSON.stringify(stored).length).toBeLessThan(400)
		// Added again, it keeps its filter.
		expect(addList(holding(only('Arcade')), GAMES)).toEqual(holding(only('Arcade')))
	})

	it('offers other cards what the list holds, under one key whatever the filter', async () => {
		backlogs.put('b1', holding())
		expect(backlogSource.emptyNote?.('b1')?.title).toBe('Loading every game')
		const stop = watchBacklog('b1')
		await settle()
		// The list starts without sports.
		expect(titles()).toEqual(['A Demo', 'LSD: Dream Emulator', 'Osman', 'Vib-Ribbon'])
		expect(sourceEntries('backlog:b1')).toBe(sourceEntries('backlog:b1'))
		expect(resolveItemSource('backlog:b1')).toMatchObject({ name: 'To play', kind: { noun: 'games', shape: 'poster' } })
		expect(entriesOfBacklog('b1').at(-1)).toEqual({
			id: 'games|1',
			title: 'Vib-Ribbon',
			creator: 'NanaOn-Sha',
			year: '1999',
			cover: 'https://pictures.example/vib.png',
			flip: 'https://pictures.example/vib.png',
			url: 'https://games.example/1',
			detail: 'Sony Playstation · 78%',
			group: 'Sony Playstation',
		})
		act(() => backlogs.put('b1', holding(only('Sony Playstation', { picture: 'box', flat: true, from: 1999, to: 1999 }))))
		const [vib] = entriesOfBacklog('b1')
		expect(vib).toMatchObject({ id: 'games|1', cover: 'https://pictures.example/vib-box.jpg', flip: 'https://pictures.example/vib.png' })
		expect(vib).not.toHaveProperty('group')
		stop()
	})

	it('downloads only what its filter asks for, once, and more when the filter does', async () => {
		backlogs.put('b1', holding(only('Sony Playstation')))
		const stop = [watchBacklog('b1'), watchBacklog('b1')]
		await settle()
		expect(asked).toEqual(['/api/lists/games', '/api/lists/games/v1/0'])
		expect(titles()).toHaveLength(4)
		act(() => backlogs.put('b1', holding(NO_FILTER)))
		await settle()
		expect(asked.slice(2)).toEqual(['/api/lists/games/v1/all'])
		expect(titles()).toHaveLength(5)
		stop.forEach((release) => release())
	})

	it('lists what was picked by hand once, and a game made for two machines twice', async () => {
		answers['/api/lists/games/v1/all'] = { ok: true, data: [OSMAN, [10, 'Osman', 'Mitchell', 1997, 0, 0, ['osman-ps.png', ''], [0, [0]]] satisfies ListRow, VIB] }
		backlogs.put('b1', holding(NO_FILTER))
		const stop = watchBacklog('b1')
		await settle()
		expect(titles()).toEqual(['Osman', 'Osman', 'Vib-Ribbon'])
		const picked = addItem(holding(NO_FILTER), { id: 'x', title: 'Vib Ribbon', creator: 'nanaon-sha', year: '', cover: '', url: '' }, 'feeds:all', 'Feeds')
		act(() => backlogs.put('b1', { ...picked, entries: [...picked.entries].reverse() }))
		expect(titles()).toEqual(['Osman', 'Osman', 'Vib Ribbon'])
		stop()
	})

	it('keeps asking while the server fetches the list, and reads it again once renewed', async () => {
		vi.useFakeTimers()
		answers['/api/lists/games'] = { ok: true, data: { state: 'preparing' } }
		backlogs.put('b1', holding(only('Arcade')))
		const stop = watchBacklog('b1')
		await vi.advanceTimersByTimeAsync(10)
		expect(backlogSource.emptyNote?.('b1')?.title).toBe('Fetching every game')
		// The index is read, and the list renewed before its file is asked for, with its platforms in another order.
		answers['/api/lists/games'] = ready(INDEX)
		answers['/api/lists/games/v2/0'] = { ok: true, data: [[9, 'Osman', 'Mitchell', 1996, 78, 8, ['osman.png', ''], [0, [0]]] satisfies ListRow] }
		const [ps1, arcade] = INDEX.fields[0]!.options
		const renewed = ready({ ...INDEX, version: 'v2', fields: [{ ...INDEX.fields[0]!, options: [arcade!, ps1!] }, INDEX.fields[1]!] })
		const bridge = { getJson: async () => null, getBlob: async () => null, getText: async () => ({ ok: false as const, reason: 'unavailable' as const, message: '' }) }
		setNetworkBridge({
			...bridge,
			getServerJson: async (path) => {
				const answer = answers[path]
				answers['/api/lists/games'] = renewed
				return answer ?? { ok: false, reason: 'missing' }
			},
		})
		await vi.advanceTimersByTimeAsync(3100)
		expect(titles()).toEqual(['Osman'])
		stop()
	})

	it('says why it shows nothing', async () => {
		backlogs.put('b1', holding(only('Sony Playstation', { from: 1970, to: 1971 })))
		watchBacklog('b1')()
		await settle()
		expect(backlogSource.emptyNote?.('b1')?.title).toBe('Nothing matches')
		resetLists()
		answers['/api/lists/games'] = { ok: false, reason: 'unavailable' }
		watchBacklog('b1')()
		await settle()
		expect(backlogSource.emptyNote?.('b1')?.title).toBe('This list needs the server')
		expect(backlogSource.partial?.('b1')).toBe(true)
	})

	it('keeps up with a list of 150,000', async () => {
		const many = Array.from({ length: 150_000 }, (_, i): ListRow => [i, `Game ${i}`, 'Studio', 1990, 70, 9, [`${i}.png`, ''], [i % 2, [0]]])
		answers['/api/lists/games/v1/all'] = { ok: true, data: many }
		const list = holding(NO_FILTER).entries[0] as BacklogList
		backlogs.put('b1', addTyped(holding(NO_FILTER), 'Game 7 — Studio')!)
		const stop = watchBacklog('b1')
		await settle()
		expect(entriesOfList(list)).toHaveLength(150_000)
		expect(entriesOfBacklog('b1')).toHaveLength(150_000)
		const start = performance.now()
		for (let i = 0; i < 1000; i++) entriesOfBacklog('b1')
		expect(performance.now() - start).toBeLessThan(200)
		stop()
	})
})

describe('its card', () => {
	const editor = { addOpenMenu: () => {}, deleteOpenMenu: () => {} }
	const mount = () => {
		const Card = backlogNodeDefinition.component
		const shape = { id: 'shape:bl', type: 'node.backlog', x: 0, y: 0, rotation: 0, props: { backlogId: 'b1', autoHeight: true, w: 380, h: 400 }, meta: {} }
		render(<Card shape={shape as never} isEditing={false} editor={editor as never} />)
	}

	it('adds the list from +, opens it, searches it and filters it', async () => {
		mount()
		fireEvent.click(screen.getByRole('button', { name: 'Add to the backlog' }))
		await settle()
		fireEvent.change(screen.getByLabelText('Or a large list'), { target: { value: 'games' } })
		await settle()
		expect(screen.getByRole('button', { name: /^Every game, a collection of 4 games/ })).toBeTruthy()
		const panel = within(screen.getByRole('region', { name: 'Every game: what it holds' }))
		fireEvent.click(panel.getByRole('button', { name: 'Filters' }))

		// It starts without sports; one click puts them back.
		fireEvent.click(panel.getByRole('button', { name: 'Sports, left out' }))
		expect(screen.getByRole('button', { name: /^Every game, a collection of 5 games/ })).toBeTruthy()
		fireEvent.click(panel.getByRole('button', { name: 'Sony Playstation' }))
		expect(panel.getByRole('button', { name: 'Sony Playstation, only these' })).toBeTruthy()
		fireEvent.change(panel.getByLabelText('From year'), { target: { value: '199' } })
		fireEvent.change(panel.getByLabelText('From year'), { target: { value: '1998' } })
		fireEvent.change(panel.getByLabelText('Rating'), { target: { value: '80' } })
		fireEvent.click(panel.getByLabelText(/Draw each platform/))
		expect((backlogs.one('b1')!.entries[0] as BacklogList).filter).toEqual({ only: { platform: ['Sony Playstation'] }, without: {}, from: 1998, score: 80, flat: true })
		expect(screen.getByText('Sony Playstation, from 1998, 80% or more')).toBeTruthy()
		expect(panel.getByText('LSD: Dream Emulator')).toBeTruthy()
	})

	it('searches a long one, a dozen at a time', async () => {
		answers['/api/lists/games/v1/all'] = { ok: true, data: Array.from({ length: 40 }, (_, i): ListRow => [i, `Game ${i}`, 'Studio', 1990, 70, 9, ['', ''], [0, [0]]]) }
		backlogs.put('b1', holding())
		mount()
		await settle()
		fireEvent.click(screen.getByRole('button', { name: /^Every game, a collection/ }))
		const panel = within(screen.getByRole('region', { name: 'Every game: what it holds' }))
		expect(panel.getAllByText(/^Game \d+$/)).toHaveLength(12)
		fireEvent.click(panel.getByRole('button', { name: /^\+28 more/ }))
		expect(panel.getAllByText(/^Game \d+$/)).toHaveLength(24)
		fireEvent.change(panel.getByLabelText('Search Every game'), { target: { value: 'studio 39' } })
		expect(panel.getAllByText(/^Game \d+$/).map((e) => e.textContent)).toEqual(['Game 39'])
	})
})
