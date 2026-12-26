import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clearItemSources, registerItemSource, resolveItemSource, setAssetBridge, setNetworkBridge, sourceEntries, sourceKeyOfShape, type ServerJson } from '@lifeboard/node-kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listNodeDefinition } from './definition'
import { listFileImport } from './fileImport'
import { describe as say, matcher, withPart } from './filter'
import { NO_FILTER, type ListFilter, type ListIndex, type ListInfo, type ListRow, type ListState } from './format'
import { resetLists } from './library'
import { readList, type SavedList } from './model'
import { idOf } from './own'
import { listsSource, watchList } from './source'
import { changeItems, copyList, filterList, makeList, savedLists, takeServerList } from './store'

/* Lists, the server's and one's own, with the server's answers and the stored files given here. */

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
let files: Map<string, Blob>

beforeEach(() => {
	registerItemSource(listsSource)
	resetLists()
	savedLists.replace({})
	files = new Map()
	const store = async (blob: Blob) => {
		const src = `asset:${(files.size + 1).toString(16).padStart(64, '0')}`
		files.set(src, blob)
		return src
	}
	setAssetBridge({ store, storePhoto: store, resolveUrl: async () => null, getBlob: async (src) => files.get(src) ?? null })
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
/** Every game, under a filter, as the list `l1`. */
const hold = (filter?: ListFilter): SavedList => {
	const list: SavedList = { listId: 'l1', name: 'Every game', kind: GAMES.kind, from: 'games', ...(filter ? { filter } : {}) }
	savedLists.put('l1', list)
	return list
}
const titles = (id = 'l1') => sourceEntries(`lists:${id}`).map((e) => e.title)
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

describe('a list the server keeps', () => {
	it('stores which list it is and its filter, never its items', () => {
		const list = hold(only('Arcade', { from: 1990, score: 'best', flat: true }))
		const stored = JSON.stringify(list)
		expect(readList(JSON.parse(stored))).toEqual(list)
		expect(stored.length).toBeLessThan(400)
		expect(readList({ listId: 'x', from: '' })).toBeNull()
	})

	it('offers other cards what it holds, on any board, under one key whatever the filter', async () => {
		hold()
		expect(listsSource.emptyNote?.('l1')?.title).toBe('Loading Every game')
		const stop = watchList('l1')
		await settle()
		// The list starts without sports.
		expect(titles()).toEqual(['A Demo', 'LSD: Dream Emulator', 'Osman', 'Vib-Ribbon'])
		expect(listsSource.emptyNote?.('l1')).toBeNull()
		expect(listsSource.partial?.('l1')).toBe(true)
		expect(sourceEntries('lists:l1')).toBe(sourceEntries('lists:l1'))
		expect(listsSource.choices('any board')).toEqual([{ id: 'l1', label: 'Every game', group: '' }])
		expect(resolveItemSource('lists:l1')).toMatchObject({ name: 'Every game', kind: { noun: 'games', shape: 'poster' } })
		expect(sourceEntries('lists:l1').at(-1)).toEqual({
			id: 'games/1',
			title: 'Vib-Ribbon',
			creator: 'NanaOn-Sha',
			year: '1999',
			cover: 'https://pictures.example/vib.png',
			flip: 'https://pictures.example/vib.png',
			url: 'https://games.example/1',
			detail: 'Sony Playstation · 78%',
			group: 'Sony Playstation',
		})
		act(() => void hold(only('Sony Playstation', { picture: 'box', flat: true, from: 1999, to: 1999 })))
		const [vib] = sourceEntries('lists:l1')
		expect(vib).toMatchObject({ id: 'games/1', cover: 'https://pictures.example/vib-box.jpg', flip: 'https://pictures.example/vib.png' })
		expect(vib).not.toHaveProperty('group')
		act(() => void hold(NO_FILTER))
		expect(listsSource.partial?.('l1')).toBe(false)
		stop()
	})

	it('downloads only what its filter asks for, once, and more when the filter does', async () => {
		hold(only('Sony Playstation'))
		const stop = [watchList('l1'), watchList('l1')]
		await settle()
		expect(asked).toEqual(['/api/lists/games', '/api/lists/games/v1/0'])
		expect(titles()).toHaveLength(4)
		act(() => void hold(NO_FILTER))
		await settle()
		expect(asked.slice(2)).toEqual(['/api/lists/games/v1/all'])
		expect(titles()).toHaveLength(5)
		stop.forEach((release) => release())
	})

	it('keeps asking while the server fetches the list, and reads it again once renewed', async () => {
		vi.useFakeTimers()
		answers['/api/lists/games'] = { ok: true, data: { state: 'preparing' } }
		hold(only('Arcade'))
		const stop = watchList('l1')
		await vi.advanceTimersByTimeAsync(10)
		expect(listsSource.emptyNote?.('l1')?.title).toBe('Fetching Every game')
		// The index is read, and the list renewed before its file is asked for, with its platforms in another order.
		answers['/api/lists/games'] = ready(INDEX)
		answers['/api/lists/games/v2/0'] = { ok: true, data: [[9, 'Osman', 'Mitchell', 1996, 78, 8, ['osman.png', ''], [0, [0]]] satisfies ListRow] }
		const [ps1, arcade] = INDEX.fields[0]!.options
		const renewed = ready({ ...INDEX, version: 'v2', fields: [{ ...INDEX.fields[0]!, options: [arcade!, ps1!] }, INDEX.fields[1]!] })
		setNetworkBridge({
			getJson: async () => null,
			getBlob: async () => null,
			getText: async () => ({ ok: false, reason: 'unavailable', message: '' }),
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
		hold(only('Sony Playstation', { from: 1970, to: 1971 }))
		watchList('l1')()
		await settle()
		expect(listsSource.emptyNote?.('l1')?.title).toBe('Nothing matches')
		resetLists()
		answers['/api/lists/games'] = { ok: false, reason: 'unavailable' }
		watchList('l1')()
		await settle()
		expect(listsSource.emptyNote?.('l1')?.title).toBe('This list needs the server')
	})

	it('keeps up with 150,000 items', async () => {
		answers['/api/lists/games/v1/all'] = { ok: true, data: Array.from({ length: 150_000 }, (_, i): ListRow => [i, `Game ${i}`, 'Studio', 1990, 70, 9, [`${i}.png`, ''], [i % 2, [0]]]) }
		hold(NO_FILTER)
		const stop = watchList('l1')
		await settle()
		expect(titles()).toHaveLength(150_000)
		const start = performance.now()
		for (let i = 0; i < 1000; i++) sourceEntries('lists:l1')
		expect(performance.now() - start).toBeLessThan(200)
		stop()
	})
})

describe('a list of one’s own', () => {
	const FILMS = [{ title: 'Mirror', creator: 'Tarkovsky', year: 1975, fields: { Country: ['USSR'] } }, { title: 'Late Spring', creator: 'Ozu', year: 1949, fields: { Country: ['Japan'] } }]

	it('keeps its items in a file, and reads them back from it', async () => {
		const { listId } = await makeList('Films', 'films', FILMS)
		expect(JSON.stringify(savedLists.one(listId))).not.toContain('Mirror')
		// Another device: the record, and the file when it is asked for.
		resetLists()
		const stop = watchList(listId)
		await waitFor(() => expect(titles(listId)).toEqual(['Mirror', 'Late Spring']))
		expect(resolveItemSource(`lists:${listId}`).kind).toMatchObject({ noun: 'films', shape: 'poster' })
		act(() => filterList(listId, { only: { Country: ['Japan'] }, without: {} }))
		expect(titles(listId)).toEqual(['Late Spring'])
		stop()
	})

	it('changes one change at a time, and an item keeps its id through them', async () => {
		const { listId } = await makeList('Films', 'films', FILMS)
		const [mirror] = sourceEntries(`lists:${listId}`)
		const add = (title: string) => changeItems(listId, (items) => [...items, { title }])
		expect(await Promise.all([add('Stalker'), add('Solaris')])).toEqual([true, true])
		expect(titles(listId)).toEqual(['Mirror', 'Late Spring', 'Stalker', 'Solaris'])
		expect(sourceEntries(`lists:${listId}`)[0]!.id).toBe(mirror!.id)
		expect(mirror!.id).toBe(String(idOf(FILMS[0]!)))
	})

	it('changes nothing while its file can’t be had', async () => {
		const list = await makeList('Films', 'films', FILMS)
		resetLists()
		files.clear()
		expect(await changeItems(list.listId, () => [])).toBe(false)
		expect(savedLists.one(list.listId)).toEqual(list)
		expect(listsSource.emptyNote?.(list.listId)?.title).toBe('This list isn’t on this device yet')
	})

	it('shares its items with a copy, which then changes on its own', async () => {
		const list = await makeList('Films', 'films', FILMS)
		const copy = copyList(list, 'Films')
		expect(copy).toMatchObject({ name: 'Films 2', from: list.from })
		await changeItems(copy.listId, (items) => items.slice(1))
		expect([titles(list.listId), titles(copy.listId)]).toEqual([['Mirror', 'Late Spring'], ['Late Spring']])
	})

	it('is made of a CSV dropped on a board', async () => {
		const made: unknown[] = []
		const file = { name: 'To see.csv', text: async () => 'Title,Director\n"Hello, Dolly!",Gene Kelly\n' } as File
		await listFileImport.onFile({ editor: { createShape: (shape: unknown) => made.push(shape) } as never, file, point: { x: 5, y: 6 } })
		const [list] = Object.values(savedLists.get())
		expect(list).toMatchObject({ name: 'To see', kind: { noun: 'films' } })
		expect(made).toEqual([{ type: 'node.list', x: 5, y: 6, props: { listId: list!.listId } }])
		expect(titles(list!.listId)).toEqual(['Hello, Dolly!'])
	})
})

describe('its card', () => {
	let listId = ''
	const editor = { addOpenMenu: () => {}, deleteOpenMenu: () => {}, updateShape: (shape: { props: { listId: string } }) => (listId = shape.props.listId) }
	const shape = () => ({ id: 'shape:l', type: 'node.list', x: 0, y: 0, rotation: 0, props: { listId, autoHeight: true, w: 460, h: 400 }, meta: {} })
	const Card = listNodeDefinition.component
	const card = () => <Card shape={shape() as never} isEditing={false} editor={editor as never} />
	beforeEach(() => (listId = ''))

	it('takes a ready-made list, filters it, and keeps what that shows as a list of its own', async () => {
		const { rerender } = render(card())
		await settle()
		fireEvent.click(screen.getByRole('button', { name: /^Every game/ }))
		const whole = listId
		expect(sourceKeyOfShape(shape() as never)).toBe(`lists:${whole}`)
		rerender(card())
		await settle()
		expect(screen.getByText('4 games')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
		// It starts without sports; one click puts them back.
		fireEvent.click(screen.getByRole('button', { name: 'Sports, left out' }))
		expect(screen.getByText('5 games')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Sony Playstation' }))
		fireEvent.change(screen.getByLabelText('From year'), { target: { value: '199' } })
		fireEvent.change(screen.getByLabelText('From year'), { target: { value: '1998' } })
		fireEvent.change(screen.getByLabelText('Rating'), { target: { value: '80' } })
		fireEvent.click(screen.getByLabelText(/Draw each platform/))
		const filter = { only: { platform: ['Sony Playstation'] }, without: {}, from: 1998, score: 80, flat: true }
		expect(savedLists.one(whole)!.filter).toEqual(filter)
		expect(screen.getByText('Sony Playstation, from 1998, 80% or more')).toBeTruthy()

		fireEvent.change(screen.getByLabelText('Keep this as a list of its own'), { target: { value: 'Good late PS1' } })
		fireEvent.click(screen.getByRole('button', { name: 'Save' }))
		expect(savedLists.one(listId)).toMatchObject({ name: 'Good late PS1', from: 'games', filter })
		// The one it came from is as it was.
		expect(savedLists.one(whole)).not.toHaveProperty('filter')
		rerender(card())
		expect(screen.getByText('1 game')).toBeTruthy()
	})

	it('makes a list of what is pasted, adds to it and takes from it', async () => {
		const { rerender } = render(card())
		fireEvent.click(screen.getByRole('button', { name: 'Make the list' }))
		expect((await screen.findByRole('status')).textContent).toBe('Type or paste a title first.')
		fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'To see' } })
		fireEvent.change(screen.getByLabelText('They are'), { target: { value: 'films' } })
		fireEvent.change(screen.getByLabelText('Items, one on each line'), { target: { value: 'Mirror — Andrei Tarkovsky — 1975\nLate Spring - Yasujirō Ozu - 1949' } })
		fireEvent.click(screen.getByRole('button', { name: 'Make the list' }))
		await waitFor(() => expect(listId).not.toBe(''))
		rerender(card())
		expect(screen.getByText('2 films')).toBeTruthy()

		fireEvent.click(screen.getByRole('button', { name: 'Add to the list' }))
		fireEvent.change(screen.getByLabelText('Items, one on each line'), { target: { value: 'Stalker\nMirror — andrei tarkovsky — 1975' } })
		fireEvent.click(screen.getByRole('button', { name: 'Add' }))
		await screen.findByText('3 films')
		fireEvent.click(screen.getByRole('button', { name: 'Remove Late Spring' }))
		await screen.findByText('2 films')
		expect(titles(listId)).toEqual(['Mirror', 'Stalker'])
	})

	it('searches a long one, some at a time', async () => {
		answers['/api/lists/games/v1/all'] = { ok: true, data: Array.from({ length: 40 }, (_, i): ListRow => [i, `Game ${i}`, 'Studio', 1990, 70, 9, ['', ''], [0, [0]]]) }
		listId = takeServerList(GAMES).listId
		render(card())
		await settle()
		expect(screen.getAllByText(/^Game \d+$/)).toHaveLength(18)
		fireEvent.click(screen.getByRole('button', { name: '+22 more' }))
		expect(screen.getAllByText(/^Game \d+$/)).toHaveLength(36)
		fireEvent.change(screen.getByLabelText('Search Every game'), { target: { value: 'studio 39' } })
		expect(screen.getAllByText(/^Game \d+$/).map((e) => e.textContent)).toEqual(['Game 39'])
	})

	it('says a deleted list is gone, and offers others', () => {
		listId = 'deleted'
		render(card())
		expect(screen.getByText('This list was deleted. Choose another.')).toBeTruthy()
	})
})
