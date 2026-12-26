import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ITEM_DRAG_TYPE, clearItemMarks, clearItemSources, offeredItemSources, registerItemSource, registerItemStamps, setExtensionEnabled, setNetworkBridge, type SourceEntry } from '@lifeboard/node-kit'
import { atom } from '@lifeboard/canvas'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backlogNodeDefinition } from './definition'
import { itemKey } from './model'
import type { BacklogProps } from './props'
import { BACKLOG_EXTENSION_ID, backlogSource } from './source'
import { backlogs, claimBacklog } from './store'

/*
 * The card as a person uses it, rendered: typed in, a cover dropped on it from another card, a whole
 * syllabus track added and dropped on it as a card, and the backlog then offered to other cards. The
 * syllabus is a source registered here, in the kit's registry, as the Syllabus extension registers its
 * tracks: no other extension is loaded.
 */

const TRACK = 'syllabus:mucore'
const works: SourceEntry[] = Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, title: `Album ${i}`, creator: 'Band', year: '', cover: '', url: '' }))

const editor = {
	addOpenMenu: () => {},
	deleteOpenMenu: () => {},
	getShapePageBounds: () => ({ x: 0, y: 0, w: 380, h: 400 }),
	getViewportScreenBounds: () => ({ x: 0, y: 0, w: 1440, h: 900 }),
	pageToScreen: (p: { x: number; y: number }) => p,
	getContainer: () => document.body,
}

function mount() {
	const shape = { id: 'shape:bl', type: 'node.backlog', x: 0, y: 0, rotation: 0, props: { backlogId: 'b1', autoHeight: true, w: 380, h: 400 } as BacklogProps, meta: {} }
	const Card = backlogNodeDefinition.component
	render(<Card shape={shape as never} isEditing={false} editor={editor as never} />)
	return shape
}

const card = () => screen.getByLabelText('Backlog')
const tiles = () => within(screen.getByRole('list', { name: 'Backlog items' })).getAllByRole('listitem')
const backlog = () => backlogs.get().b1!

function dataTransfer(item: unknown) {
	const data = new Map<string, string>([[ITEM_DRAG_TYPE, JSON.stringify(item)]])
	return { getData: (type: string) => data.get(type) ?? '', types: [...data.keys()], dropEffect: 'none' }
}

beforeEach(() => {
	registerItemSource(backlogSource)
	registerItemSource({
		id: 'syllabus',
		label: 'Syllabi',
		choices: () => [{ id: 'mucore', label: '/mu/core', group: 'Music listener' }],
		entries: () => works,
		kind: () => ({ noun: 'albums', one: 'album', creator: 'Artist', tag: '', shape: 'square' }),
		fromShape: { types: ['node.track'], choiceOf: (shape) => (shape.props as { trackId: string }).trackId || null },
	})
	backlogs.replace({})
})

afterEach(() => {
	cleanup()
	clearItemSources()
	setExtensionEnabled(BACKLOG_EXTENSION_ID, true)
})

describe('a backlog card', () => {
	it('takes a typed item, with its creator', () => {
		mount()
		expect(within(card()).getByText('Nothing here yet')).toBeTruthy()
		fireEvent.click(within(card()).getByRole('button', { name: 'Add to the backlog' }))
		const field = screen.getByRole('textbox', { name: 'Add an item' })
		fireEvent.change(field, { target: { value: 'Late Spring — Yasujirō Ozu — 1949' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		expect(tiles()).toHaveLength(1)
		expect(within(tiles()[0]!).getByText('Late Spring')).toBeTruthy()
		expect(within(tiles()[0]!).getByText('Yasujirō Ozu')).toBeTruthy()
		expect(within(tiles()[0]!).getByText('typed')).toBeTruthy()
	})

	it('takes a cover dragged from another card, and says where it came from', () => {
		mount()
		const drag = dataTransfer({ entry: { id: 'v1', title: 'Solaris', creator: 'Andrei Tarkovsky', year: '', cover: '', url: '' }, from: 'feeds:all', via: 'Feeds' })
		fireEvent.dragOver(card(), { dataTransfer: drag })
		fireEvent.drop(card(), { dataTransfer: drag })
		expect(within(tiles()[0]!).getByText('Solaris')).toBeTruthy()
		expect(within(tiles()[0]!).getByText('from Feeds')).toBeTruthy()
		expect(backlog().entries[0]?.id).toBe(itemKey('feeds:all', 'v1'))
	})

	it('says so, and adds nothing, when something it already holds is added again', () => {
		mount()
		fireEvent.click(within(card()).getByRole('button', { name: 'Add to the backlog' }))
		fireEvent.change(screen.getByLabelText('Or a whole collection'), { target: { value: TRACK } })
		// Dropped: an album the /mu/core collection already holds, spelled another way.
		const drag = dataTransfer({ entry: { id: 'r1', title: 'ALBUM 3 (Remastered)', creator: 'band', year: '', cover: '', url: '' }, from: 'ranking:r', via: 'Rankings' })
		fireEvent.dragOver(card(), { dataTransfer: drag })
		fireEvent.drop(card(), { dataTransfer: drag })
		const notice = () => card().querySelector('.lb-backlog__notice')?.textContent
		expect(notice()).toBe('ALBUM 3 (Remastered) by band is already in Backlog, in /mu/core.')
		expect(backlog().entries.map((e) => e.id)).toEqual([TRACK])
		// Typed: one already here as an item moves to the top.
		const field = screen.getByRole('textbox', { name: 'Add an item' })
		fireEvent.change(field, { target: { value: 'Mirror' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		fireEvent.change(field, { target: { value: 'mirror' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		expect(notice()).toBe('mirror was already in Backlog: moved to the top.')
		expect(backlog().entries).toHaveLength(2)
		expect(within(card()).getByText('31')).toBeTruthy()
	})

	it('keeps a whole syllabus track as one tile, in the same square cell as an album', () => {
		mount()
		fireEvent.click(within(card()).getByRole('button', { name: 'Add to the backlog' }))
		const field = screen.getByRole('textbox', { name: 'Add an item' })
		fireEvent.change(field, { target: { value: 'Mirror' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		fireEvent.change(screen.getByLabelText('Or a whole collection'), { target: { value: TRACK } })

		const [collection, item] = tiles()
		expect(tiles()).toHaveLength(2)
		expect(within(collection!).getByText('/mu/core')).toBeTruthy()
		expect(within(collection!).getByText('30 albums')).toBeTruthy()
		// One cell of the grid, its picture the same square box as an album's: no span, no wide tile.
		for (const tile of [collection!, item!]) {
			expect(tile.querySelectorAll('.lb-backlog__thumb')).toHaveLength(1)
			expect(tile.style.gridColumn).toBe('')
		}
		expect(collection!.className).not.toMatch(/wide/)
		// Its first covers fanned in it, and opened, what it holds.
		expect(collection!.querySelectorAll('.lb-backlog__fan')).toHaveLength(3)
		fireEvent.click(within(collection!).getByRole('button', { name: /a collection of 30 albums/ }))
		expect(within(screen.getByRole('region', { name: '/mu/core: what it holds' })).getByText('+18 more · from Syllabi')).toBeTruthy()
		expect(within(card()).getByText('31')).toBeTruthy()
	})

	it('takes a syllabus track’s card dropped on it, and puts the card back where it was picked up', () => {
		const shape = mount()
		const track = { id: 'shape:track', type: 'node.track', x: 600, y: 40, props: { trackId: 'mucore' } }
		const moved: unknown[] = []
		const boardEditor = {
			getSelectedShapes: () => [track],
			getShape: () => track,
			updateShapes: (partials: unknown[]) => moved.push(...partials),
			inputs: { originPagePoint: { x: 700, y: 60 }, currentPagePoint: { x: 100, y: 80 } },
		}
		const drop = backlogNodeDefinition.drop!
		expect(drop.acceptsType?.('node.track')).toBe(true)
		expect(drop.acceptsType?.('sticky')).toBe(false)
		const target = drop.targetAt({ editor: boardEditor as never, shape: shape as never, point: { x: 100, y: 80 } })
		expect(target?.key).toBe(TRACK)
		act(() => drop.apply({ editor: boardEditor as never, shape: shape as never, shapes: [track as never], target: target! }))
		expect(backlog().entries).toEqual([{ kind: 'collection', id: TRACK, via: 'Syllabi' }])
		// Dragged 600 left and 20 down; it goes back by as much.
		expect(moved).toEqual([{ id: 'shape:track', type: 'node.track', x: 1200, y: 20 }])
		expect(within(tiles()[0]!).getByText('/mu/core')).toBeTruthy()
	})

	it('is a source for other cards on its board while Backlog is on, everything in it at once', () => {
		mount()
		act(() => backlogs.put('b1', { backlogId: 'b1', boardId: 'board-1', name: 'To hear', entries: [{ kind: 'collection', id: TRACK, via: 'Syllabi' }] }))
		expect(backlogSource.choices('board-1')).toEqual([{ id: 'b1', label: 'To hear', group: '' }])
		// Another board's cards are not offered it (DARK-14), though one already on it still reads it.
		expect(backlogSource.choices('board-2')).toEqual([])
		expect(backlogSource.choice?.('b1')).toEqual({ id: 'b1', label: 'To hear', group: '' })
		expect(backlogSource.entries('b1')).toHaveLength(30)
		expect(offeredItemSources().map((s) => s.id)).toContain('backlog')
		act(() => setExtensionEnabled(BACKLOG_EXTENSION_ID, false))
		expect(offeredItemSources().map((s) => s.id)).not.toContain('backlog')
		expect(within(screen.getByLabelText('To hear')).getByText('/mu/core')).toBeTruthy()
	})
})

describe('a collection of thousands', () => {
	const games: SourceEntry[] = Array.from({ length: 5000 }, (_, i) => ({ id: `${i}`, title: `Game ${i % 4999}`, creator: 'Studio', year: '', cover: '', url: `https://games.example/${i}`, group: 'Arcade' }))
	let entries: readonly SourceEntry[]
	beforeEach(() => {
		entries = games
		registerItemSource({
			id: 'lists',
			label: 'Lists',
			choices: () => [{ id: 'l1', label: 'Every game', group: '' }],
			entries: () => entries,
			kind: () => ({ noun: 'games', one: 'game', creator: 'Developer', tag: '', shape: 'poster' }),
			distinct: () => true,
			partial: () => true,
			emptyNote: () => (entries.length ? null : { title: 'Fetching Every game', hint: 'Give it a minute.' }),
		})
		backlogs.put('b1', { backlogId: 'b1', boardId: 'board-1', name: 'Backlog', entries: [{ kind: 'collection', id: 'lists:l1', via: 'Lists' }] })
	})

	it('is spoken of, drawn from and passed on as its source says', () => {
		expect(backlogSource.kind('b1')).toMatchObject({ noun: 'games', shape: 'poster' })
		expect(backlogSource.partial?.('b1')).toBe(true)
		// Two of a name are two games. The same array until something changes.
		expect(backlogSource.entries('b1')).toHaveLength(5000)
		expect(backlogSource.entries('b1')).toBe(backlogSource.entries('b1'))
		expect(backlogSource.entries('b1')[0]).toMatchObject({ id: itemKey('lists:l1', '0'), group: 'Arcade' })
		// Something of another kind beside it, and they are just items.
		backlogs.put('b1', { ...backlog(), entries: [...backlog().entries, { kind: 'collection', id: TRACK, via: 'Syllabi' }] })
		expect(backlogSource.kind('b1').noun).toBe('items')
	})

	it('is searched in its open panel, a dozen at a time', () => {
		mount()
		fireEvent.click(screen.getByRole('button', { name: /^Every game, a collection of 5,000 games/ }))
		const panel = within(screen.getByRole('region', { name: 'Every game: what it holds' }))
		fireEvent.click(panel.getByRole('button', { name: /^\+4,988 more/ }))
		expect(panel.getAllByText(/^Game \d+$/)).toHaveLength(24)
		fireEvent.change(panel.getByLabelText('Search Every game'), { target: { value: 'studio 4321' } })
		expect(panel.getAllByText(/^Game \d+$/).map((e) => e.textContent)).toEqual(['Game 4321'])
	})

	it('says why it has nothing yet', () => {
		entries = []
		mount()
		expect(screen.getByText('Fetching Every game')).toBeTruthy()
		expect(backlogSource.emptyNote?.('b1')?.title).toBe('Fetching Every game')
	})
})

describe('a backlog of one media type', () => {
	it('searches online for films once Film is chosen, and adds the one clicked with its poster', async () => {
		const asked: string[] = []
		setNetworkBridge({
			getJson: async (url) => {
				asked.push(url)
				if (url.includes('list=search')) return { query: { search: [{ title: 'Q1138968' }] } }
				if (url.includes('wbgetentities'))
					return {
						entities: {
							Q1138968: {
								labels: { en: { value: 'Nostalghia' } },
								descriptions: { en: { value: '1983 film by Andrei Tarkovsky' } },
								claims: { P577: [{ mainsnak: { datavalue: { value: { time: '+1983-05-17T00:00:00Z' } } } }], P345: [{ mainsnak: { datavalue: { value: 'tt0086022' } } }] },
								sitelinks: { enwiki: { site: 'enwiki', title: 'Nostalghia' } },
							},
						},
					}
				if (url.includes('pageimages')) return { query: { pages: [{ title: 'Nostalghia', thumbnail: { source: 'https://upload.wikimedia.org/nostalghia.jpeg' } }] } }
				return null
			},
			getBlob: async () => null,
			getText: async () => ({ ok: false, reason: 'unavailable', message: '' }),
		})
		mount()
		fireEvent.click(within(card()).getByRole('button', { name: 'Add to the backlog' }))
		fireEvent.click(screen.getByRole('radio', { name: 'Film' }))
		expect(backlog().media).toBe('film')
		fireEvent.change(screen.getByRole('combobox', { name: 'Search films' }), { target: { value: 'Ностальгия' } })
		const result = await screen.findByRole('option', { name: /Nostalghia/ })
		expect(within(result).getByText('Andrei Tarkovsky · 1983')).toBeTruthy()
		fireEvent.click(result)
		expect(tiles()).toHaveLength(1)
		expect(within(tiles()[0]!).getByText('from Wikidata')).toBeTruthy()
		expect(backlog().entries[0]).toMatchObject({ id: 'found|wikidata:Q1138968', title: 'Nostalghia', creator: 'Andrei Tarkovsky', year: '1983', cover: 'https://upload.wikimedia.org/nostalghia.jpeg', url: 'https://www.imdb.com/title/tt0086022/' })
		expect(card().className).toContain('lb-backlog--film')
		expect(backlogSource.kind('b1').noun).toBe('films')
		expect(asked.every((u) => u.includes('wiki'))).toBe(true)
	})
})

describe('a backlog from before backlogs had boards (DARK-14)', () => {
	it('belongs to the board that opens showing it, and a stamped list it collected becomes that board’s', () => {
		registerItemStamps({
			sourceId: 'stamped',
			kinds: [{ id: 'liked', label: 'Liked', ink: '#2f9e44' }],
			stampOf: () => null,
			scopeToBoard: (key, boardId) => (key === 'stamped:liked' ? `stamped:liked|${boardId}|*` : null),
		})
		// The randomizer's lists: the one from before boards, and board 1's, giving the album the same id.
		const liked = [{ id: 'list|a', title: 'Ran', creator: 'Akira Kurosawa', year: '', cover: '', url: '' }]
		registerItemSource({
			id: 'stamped',
			label: 'Randomizer stamps',
			choices: () => [],
			choice: (id) => ({ id, label: id, group: '' }),
			entries: (id) => (id === 'liked' || id === 'liked|board-1|*' ? liked : []),
			kind: () => ({ noun: 'items', one: 'item', creator: 'Creator', tag: '', shape: 'square' }),
		})
		backlogs.put('old', { backlogId: 'old', boardId: '', name: 'Old', entries: [{ kind: 'collection', id: 'stamped:liked', via: 'Randomizer stamps' }, { kind: 'collection', id: TRACK, via: 'Syllabi' }] })
		// A ranking of the backlog placed the album under the id the backlog gives it.
		const before = backlogSource.entries('old').map((e) => e.id)
		expect(before).toContain('stamped:liked|list|a')
		claimBacklog('old', 'board-1')
		// It reads board 1's list now, and keeps its id, so its items keep theirs (review #38).
		expect(backlogs.one('old')).toMatchObject({
			boardId: 'board-1',
			entries: [{ id: 'stamped:liked', key: 'stamped:liked|board-1|*' }, { id: TRACK }],
		})
		expect(backlogSource.entries('old').map((e) => e.id)).toEqual(before)
		clearItemMarks()
	})
})

describe('a backlog moved onto its board’s stamped list (DARK-14)', () => {
	it('counts only its board’s stamps in its header, whatever another board likes', () => {
		const album = (id: string): SourceEntry => ({ id, title: id, creator: '', year: '', cover: '', url: '' })
		// Board 1 liked one album; board 2 liked another, and goes on liking.
		const onBoard2 = atom<SourceEntry[]>('test:board-2-likes', [album('b2-first')])
		registerItemSource({
			id: 'stamped',
			label: 'Randomizer stamps',
			choices: () => [],
			choice: (id) => ({ id, label: 'Liked', group: '' }),
			entries: (id) => (id === 'liked|board-1|*' ? [album('b1-only')] : id === 'liked' ? [album('b1-only'), ...onBoard2.get()] : []),
			kind: () => ({ noun: 'items', one: 'item', creator: 'Creator', tag: '', shape: 'square' }),
		})
		backlogs.put('b1', { backlogId: 'b1', boardId: 'board-1', name: 'To hear', entries: [{ kind: 'collection', id: 'stamped:liked', key: 'stamped:liked|board-1|*', via: 'Randomizer stamps' }] })
		mount()
		const count = () => screen.getByLabelText('To hear').querySelector('.lb-backlog__count')!.textContent
		expect(count()).toBe('1')
		act(() => onBoard2.set([...onBoard2.get(), album('b2-second')]))
		expect(count()).toBe('1')
	})
})
