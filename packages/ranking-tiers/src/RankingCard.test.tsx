import { pickOption, selectOptions } from '@lifeboard/node-kit/testing'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { atom } from '@lifeboard/canvas'
import {
	ITEM_DRAG_TYPE,
	clearItemMarks,
	clearItemSources,
	offeredItemSources,
	registerItemReaction,
	registerItemSource,
	registerItemStamps,
	setBoardOf,
	setExtensionEnabled,
	type RankedItem,
	type SourceEntry,
} from '@lifeboard/node-kit'
import { useMemo, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { rankingNodeDefinition } from './definition'
import { newRanking } from './model'
import { setPrefs } from './prefs'
import type { RankingProps } from './props'
import { RANKING_EXTENSION_ID, rankingSource } from './source'
import { claimRanking, rankings } from './store'

/*
 * The card as a person uses it, rendered: a source chosen from the picker, covers moved between tiers
 * by keyboard and by drag, tiers added, renamed and removed, weighted shuffle turned on, and the
 * ranking then offered to randomizers. Its items come from a source registered here, in the kit's
 * registry, as Feeds or the Syllabus would register theirs: no other extension is loaded.
 */

const ALBUMS = 'shelf:albums'

let albums: SourceEntry[] = []
const album = (i: number): SourceEntry => ({ id: `a${i}`, title: `Album ${i}`, creator: `Band ${i}`, year: '', cover: '', url: '' })

/** What the card put on the board's undo stack, oldest first. */
let steps: Array<{ undo: () => void; redo: () => void }> = []

/** A ranking card on a board: the editor opens its picker, as the real one does. */
function Board({ rankingId }: { rankingId: string }) {
	const [editing, setEditing] = useState(false)
	const shape = { id: 'shape:rank', type: 'node.ranking', x: 0, y: 0, rotation: 0, props: { rankingId, autoHeight: true, w: 620, h: 400 } as RankingProps, meta: {} }
	const editor = useMemo(
		() => ({
			select: () => {},
			setEditingShape: (id: string | null) => setEditing(id !== null),
			addOpenMenu: () => {},
			deleteOpenMenu: () => {},
			getShapePageBounds: () => ({ x: 0, y: 0, w: 620, h: 400 }),
			getViewportScreenBounds: () => ({ x: 0, y: 0, w: 1440, h: 900 }),
			pageToScreen: (p: { x: number; y: number }) => p,
			getContainer: () => document.body,
			recordOutside: (step: { undo: () => void; redo: () => void }) => void steps.push(step),
		}),
		[]
	)
	// The board it is on, as the app says it when the board opens (DARK-14).
	setBoardOf(editor as never, 'board-1')
	const Card = rankingNodeDefinition.component
	return <Card shape={shape as never} isEditing={editing} editor={editor as never} />
}

const card = () => screen.getByLabelText('Ranking tiers')
const band = (name: string) => within(card()).getByRole('region', { name: `${name} tier` })
const coversIn = (name: string) => within(band(name)).queryAllByRole('listitem').map((el) => el.getAttribute('data-item-id'))
const ranking = () => Object.values(rankings.get())[0]!

/** A drag's data, as the browser hands it from dragstart to drop. */
function dataTransfer() {
	const data = new Map<string, string>()
	return {
		setData: (type: string, value: string) => void data.set(type, value),
		getData: (type: string) => data.get(type) ?? '',
		get types() {
			return [...data.keys()]
		},
		effectAllowed: 'all',
		dropEffect: 'none',
	}
}

/** Opens the card, and ranks the shelf's albums with it. */
function rankAlbums() {
	render(<Board rankingId="r1" />)
	fireEvent.click(within(card()).getByRole('button', { name: 'Choose what to rank' }))
	pickOption(screen.getByLabelText('Rank from'), ALBUMS)
	fireEvent.click(screen.getByRole('button', { name: 'Done' }))
}

beforeEach(() => {
	albums = [1, 2, 3, 4, 5].map(album)
	registerItemSource(rankingSource)
	registerItemSource({
		id: 'shelf',
		label: 'Shelf',
		choices: () => [{ id: 'albums', label: 'My albums', group: '' }],
		entries: () => albums,
		kind: () => ({ noun: 'albums', one: 'album', creator: 'Artist', tag: '', shape: 'square' }),
	})
	rankings.replace({})
	steps = []
	setPrefs({ percent: false, open: [] })
})

afterEach(() => {
	cleanup()
	clearItemSources()
	clearItemMarks()
	setExtensionEnabled(RANKING_EXTENSION_ID, true)
})

describe('a ranking card', () => {
	it('keeps what was stamped or ranked when its source filters it out, but not what the source lost', () => {
		let partial = true
		registerItemSource({
			id: 'shelf',
			label: 'Shelf',
			choices: () => [{ id: 'albums', label: 'My albums', group: '' }],
			entries: () => albums,
			kind: () => ({ noun: 'albums', one: 'album', creator: 'Artist', tag: '', shape: 'square' }),
			partial: () => partial,
		})
		registerItemStamps({
			sourceId: 'stamped',
			kinds: [{ id: 'liked', label: 'Liked', ink: '#2f9e44' }],
			stampOf: (entry) => (['Album 1', 'Album 2'].includes(entry.title) ? { kind: 'liked', date: '2026-12-01' } : null),
			stampedFrom: (source, boardId) => (source === ALBUMS && boardId === 'board-1' ? [album(1), album(2)] : []),
		})
		// Album 1 is in a tier, album 2 waits in the queue, and neither is in what the source lists now.
		albums = [3, 4].map(album)
		const first = newRanking('r1', undefined, 'board-1')
		rankings.put('r1', { ...first, source: ALBUMS, placed: { [ALBUMS]: { [first.tiers[0]!.id]: ['a1'] } } })
		const { unmount } = render(<Board rankingId="r1" />)
		expect(coversIn(first.tiers[0]!.name)).toEqual(['a1'])
		expect(within(card()).getByLabelText('Rank queue, 1 waiting')).toBeTruthy()
		unmount()
		partial = false
		render(<Board rankingId="r1" />)
		expect(coversIn(first.tiers[0]!.name)).toEqual([])
	})

	it('queues the one version that was stamped, of several with the same name', () => {
		albums = [1, 2, 3].map((i) => ({ ...album(i), title: 'Doom', creator: 'id Software' }))
		registerItemStamps({
			sourceId: 'stamped',
			kinds: [{ id: 'liked', label: 'Liked', ink: '#2f9e44' }],
			// By name, as the randomizer finds them.
			stampOf: () => ({ kind: 'liked', date: '2026-12-01' }),
			stampedFrom: () => [{ ...albums[1]! }],
		})
		rankings.put('r1', { ...newRanking('r1', undefined, 'board-1'), source: ALBUMS })
		render(<Board rankingId="r1" />)
		expect(within(within(card()).getByRole('list', { name: 'Rank queue' })).getAllByRole('listitem').map((el) => el.getAttribute('data-item-id'))).toEqual(['a2'])
	})

	it('ranks any source in the registry, but never a ranking', () => {
		render(<Board rankingId="r1" />)
		expect(within(card()).getByText('Nothing to rank yet')).toBeTruthy()
		fireEvent.click(within(card()).getByRole('button', { name: 'Choose what to rank' }))
		const offered = selectOptions(screen.getByLabelText('Rank from')).map((o) => o.value)
		expect(offered).toContain(ALBUMS)
		expect(offered.some((key) => key.startsWith('ranking:'))).toBe(false)
	})

	it('starts with everything in the Unranked block, closed, and the four listening tiers', () => {
		rankAlbums()
		expect(within(card()).getByText('5 albums')).toBeTruthy()
		expect(within(card()).getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
			'Unranked, 5',
			'Heavy rotation tier',
			'Often tier',
			'Now and then tier',
			'Rarely tier',
		])
		fireEvent.click(within(card()).getByRole('button', { name: 'Unranked 5' }))
		expect(within(screen.getByRole('list', { name: 'Unranked' })).getAllByRole('listitem')).toHaveLength(5)
	})

	it('moves a cover between tiers with the arrow keys', () => {
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: /^Unranked/ }))
		const first = within(screen.getByRole('list', { name: 'Unranked' })).getAllByRole('listitem')[0]!
		fireEvent.keyDown(first, { key: 'ArrowDown' })
		expect(coversIn('Heavy rotation')).toEqual(['a1'])
		fireEvent.keyDown(within(band('Heavy rotation')).getAllByRole('listitem')[0]!, { key: 'ArrowDown' })
		expect(coversIn('Often')).toEqual(['a1'])
		expect(coversIn('Heavy rotation')).toEqual([])
	})

	it('moves a cover between tiers by dragging it, and carries it as an item other cards take', () => {
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: /^Unranked/ }))
		const drag = dataTransfer()
		fireEvent.dragStart(within(screen.getByRole('list', { name: 'Unranked' })).getAllByRole('listitem')[1]!, { dataTransfer: drag })
		expect(JSON.parse(drag.getData(ITEM_DRAG_TYPE))).toMatchObject({ entry: { id: 'a2', title: 'Album 2' }, from: ALBUMS, via: 'Shelf' })
		fireEvent.dragOver(band('Often'), { dataTransfer: drag })
		fireEvent.drop(band('Often'), { dataTransfer: drag })
		expect(coversIn('Often')).toEqual(['a2'])
	})

	it('never hides a cover: a full tier shows every one of them', () => {
		albums = Array.from({ length: 40 }, (_, i) => album(i))
		rankAlbums()
		act(() => rankings.put('r1', { ...ranking(), placed: { [ALBUMS]: { t1: albums.map((a) => a.id) } } }))
		expect(coversIn('Heavy rotation')).toHaveLength(40)
		expect(within(card()).queryByText(/more$/)).toBeNull()
	})

	it('adds, renames, moves and removes tiers, and a removed tier’s covers go back to Unranked', () => {
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: 'Add a tier' }))
		expect(band('New tier')).toBeTruthy()

		fireEvent.click(within(band('New tier')).getByRole('button', { name: 'New tier' }))
		const name = within(band('New tier')).getByRole('textbox', { name: 'Tier name' })
		fireEvent.change(name, { target: { value: 'Once a year' } })
		fireEvent.blur(name)
		expect(band('Once a year')).toBeTruthy()

		fireEvent.click(within(band('Once a year')).getByRole('button', { name: 'Once a year options' }))
		fireEvent.click(screen.getByRole('menuitem', { name: /Move up/ }))
		expect(within(card()).getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
			'Unranked, 5',
			'Heavy rotation tier',
			'Often tier',
			'Now and then tier',
			'Once a year tier',
			'Rarely tier',
		])

		act(() => rankings.put('r1', { ...ranking(), placed: { [ALBUMS]: { t1: ['a1', 'a2'] } } }))
		fireEvent.click(within(band('Heavy rotation')).getByRole('button', { name: 'Heavy rotation options' }))
		fireEvent.click(screen.getByRole('menuitem', { name: /Remove tier/ }))
		expect(within(card()).queryByRole('region', { name: 'Heavy rotation tier' })).toBeNull()
		expect(within(card()).getByRole('button', { name: 'Unranked 5' })).toBeTruthy()
	})

	it('shows weights and odds only with weighted shuffle on, and only then is offered to randomizers', () => {
		rankAlbums()
		act(() => rankings.put('r1', { ...ranking(), placed: { [ALBUMS]: { t1: ['a1'], t2: ['a2', 'a3'], t4: ['a4'] } } }))
		expect(within(card()).queryByText('1 in 3')).toBeNull()
		expect(within(band('Often')).queryByRole('button', { name: /weight/ })).toBeNull()
		// Unweighted, a randomizer can still draw from one tier at a time (DARK-14), but not the whole.
		expect(rankingSource.choices('board-1').map((c) => c.id)).not.toContain('r1')
		expect(rankingSource.choices('board-1').map((c) => c.label)).toContain('My albums, ranked: Often')
		expect(rankingSource.entries('r1#t2').map((e) => e.id)).toEqual(['a2', 'a3'])

		fireEvent.click(within(card()).getByRole('button', { name: 'Ranking settings' }))
		fireEvent.click(screen.getByRole('checkbox', { name: /Weighted shuffle/ }))
		// 4×1, 3×2, 1×1 of 11: Heavy rotation 1 in 3, Often 1 in 2, Rarely 1 in 11.
		expect(within(band('Heavy rotation')).getByText('1 in 3')).toBeTruthy()
		expect(within(band('Often')).getByText('1 in 2')).toBeTruthy()
		expect(within(band('Rarely')).getByText('1 in 11')).toBeTruthy()
		expect(rankingSource.choices('board-1').map((c) => c.id)[0]).toBe('r1')
		// Never on another board.
		expect(rankingSource.choices('board-2')).toEqual([])
		// Its items are ranked: a randomizer drawing from it doesn't count that as taking them out (DARK-13).
		expect(rankingSource.ranked).toBe(true)
		expect(rankingSource.entries('r1').map((e) => [e.id, e.weight])).toEqual([
			['a1', 4],
			['a2', 3],
			['a3', 3],
			['a4', 1],
		])

		fireEvent.click(within(band('Heavy rotation')).getByRole('button', { name: /weight 4 of 5/ }))
		expect(rankingSource.entries('r1')[0]?.weight).toBe(3)
	})

	it('stops being offered while Ranking Tiers is off, and keeps working on the board', () => {
		rankAlbums()
		act(() => rankings.put('r1', { ...ranking(), weighted: true, placed: { [ALBUMS]: { t1: ['a1'] } } }))
		expect(offeredItemSources().map((s) => s.id)).toContain('ranking')
		act(() => setExtensionEnabled(RANKING_EXTENSION_ID, false))
		expect(offeredItemSources().map((s) => s.id)).not.toContain('ranking')
		expect(coversIn('Heavy rotation')).toEqual(['a1'])
	})

	it('searches the unranked by title or artist', () => {
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: /^Unranked/ }))
		const search = within(card()).getByRole('searchbox', { name: 'Search unranked' })
		fireEvent.change(search, { target: { value: 'band 3' } })
		const listed = () => within(screen.getByRole('list', { name: 'Unranked' }))
		expect(listed().getAllByRole('listitem').map((el) => el.getAttribute('data-item-id'))).toEqual(['a3'])
		fireEvent.change(search, { target: { value: 'nothing like it' } })
		expect(listed().queryAllByRole('listitem')).toHaveLength(0)
		expect(listed().getByText('Nothing matches')).toBeTruthy()
		fireEvent.keyDown(search, { key: 'Escape' })
		expect(listed().getAllByRole('listitem')).toHaveLength(5)
	})

	it('tells the other extensions when a cover is ranked out of Unranked, and only then', () => {
		const heard: RankedItem[] = []
		registerItemReaction({ id: 'test.heard', ranked: (item) => void heard.push(item) })
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: /^Unranked/ }))
		fireEvent.change(within(card()).getByRole('searchbox', { name: 'Search unranked' }), { target: { value: 'Album 4' } })
		const drag = dataTransfer()
		fireEvent.dragStart(within(screen.getByRole('list', { name: 'Unranked' })).getAllByRole('listitem')[0]!, { dataTransfer: drag })
		fireEvent.dragOver(band('Often'), { dataTransfer: drag })
		fireEvent.drop(band('Often'), { dataTransfer: drag })
		expect(heard).toEqual([{ entry: albums[3], from: ALBUMS, rankingId: 'r1', boardId: 'board-1', editor: expect.anything(), shapeId: 'shape:rank' }])

		// Between tiers, or back to Unranked, it is already ranked.
		fireEvent.keyDown(within(band('Often')).getAllByRole('listitem')[0]!, { key: 'ArrowUp' })
		fireEvent.keyDown(within(band('Heavy rotation')).getAllByRole('listitem')[0]!, { key: 'ArrowDown' })
		expect(heard).toHaveLength(1)
	})

	it('shows stamp badges, keeps a cover in its tier whatever is switched off, and shapes its covers', () => {
		stampAlbums({ 'Album 1': 'liked', 'Album 2': 'disliked' })
		rankAlbums()
		act(() => rankings.put('r1', { ...ranking(), placed: { [ALBUMS]: { t1: ['a1', 'a2', 'a3'] } } }))
		expect(within(band('Heavy rotation')).getAllByRole('listitem')[0]!.getAttribute('aria-label')).not.toMatch(/Stamped/)

		fireEvent.click(within(card()).getByRole('button', { name: 'Ranking settings' }))
		fireEvent.click(screen.getByRole('checkbox', { name: /Stamp badges/ }))
		expect(within(band('Heavy rotation')).getAllByRole('listitem')[0]!.getAttribute('aria-label')).toMatch(/Stamped Liked/)

		// The switches choose what waits in the queue: a cover already in a tier stays put (DARK-14).
		fireEvent.click(screen.getByRole('switch', { name: 'Disliked' }))
		expect(coversIn('Heavy rotation')).toEqual(['a1', 'a2', 'a3'])

		pickOption(screen.getByLabelText('Cover shape'), '16:9')
		expect(ranking().aspect).toBe('16:9')
		expect(card().style.getPropertyValue('--lb-rank-aspect')).toBe(String(16 / 9))
	})
})

/** Stamps the randomizer would have given, by title, and the kinds it gives. */
function stampAlbums(stamps: Record<string, string>, dates: Record<string, string> = {}) {
	const KINDS = [
		{ id: 'liked', label: 'Liked', ink: '#2f9e44' },
		{ id: 'disliked', label: 'Disliked', ink: '#e03131' },
		{ id: 'unsure', label: 'Unsure', ink: '#f08c00' },
	]
	const latest = atom<Record<string, string>>('test:stamps', stamps)
	const seen: string[] = []
	registerItemStamps({
		sourceId: 'stamped',
		kinds: KINDS,
		stampOf: (e, boardId) => {
			seen.push(boardId)
			const kind = latest.get()[e.title]
			return kind ? { kind, date: dates[e.title] ?? '2026-11-01' } : null
		},
	})
	return { latest, seen }
}

const queued = () => within(within(card()).getByRole('list', { name: 'Rank queue' })).queryAllByRole('listitem').map((el) => el.getAttribute('data-item-id'))
const unrankedIds = () => within(screen.getByRole('list', { name: 'Unranked' })).queryAllByRole('listitem').map((el) => el.getAttribute('data-item-id'))

describe('the rank queue (DARK-14)', () => {
	it('holds what was stamped, newest first, ready to drag into a tier, and Unranked the rest', () => {
		const { seen } = stampAlbums({ 'Album 1': 'liked', 'Album 2': 'unsure', 'Album 3': 'disliked' }, { 'Album 1': '2026-11-01', 'Album 2': '2026-11-03', 'Album 3': '2026-11-02' })
		rankAlbums()
		expect(queued()).toEqual(['a2', 'a3', 'a1'])
		// The stamps are this board's.
		expect(new Set(seen)).toEqual(new Set(['board-1']))
		fireEvent.click(within(card()).getByRole('button', { name: 'Unranked 2' }))
		expect(unrankedIds()).toEqual(['a4', 'a5'])

		const drag = dataTransfer()
		fireEvent.dragStart(within(within(card()).getByRole('list', { name: 'Rank queue' })).getAllByRole('listitem')[0]!, { dataTransfer: drag })
		fireEvent.dragOver(band('Often'), { dataTransfer: drag })
		fireEvent.drop(band('Often'), { dataTransfer: drag })
		expect(coversIn('Often')).toEqual(['a2'])
		expect(queued()).toEqual(['a3', 'a1'])
	})

	it('shows only the kinds switched on, and all of them again once switched back', () => {
		stampAlbums({ 'Album 1': 'liked', 'Album 2': 'unsure', 'Album 3': 'disliked' })
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: 'Ranking settings' }))
		fireEvent.click(screen.getByRole('switch', { name: 'Unsure' }))
		fireEvent.click(screen.getByRole('switch', { name: 'Disliked' }))
		expect(queued()).toEqual(['a1'])
		expect(ranking().stampFilter).toEqual({ unsure: false, disliked: false })
		fireEvent.click(screen.getByRole('switch', { name: 'Unsure' }))
		fireEvent.click(screen.getByRole('switch', { name: 'Disliked' }))
		expect(queued().sort()).toEqual(['a1', 'a2', 'a3'])
	})

	it('is not stamped again by moving between tiers, and only tells the others when it leaves the queue', () => {
		const heard: RankedItem[] = []
		registerItemReaction({ id: 'test.heard', ranked: (item) => void heard.push(item) })
		stampAlbums({ 'Album 1': 'liked' })
		rankAlbums()
		fireEvent.keyDown(within(within(card()).getByRole('list', { name: 'Rank queue' })).getAllByRole('listitem')[0]!, { key: 'ArrowDown' })
		expect(coversIn('Heavy rotation')).toEqual(['a1'])
		fireEvent.keyDown(within(band('Heavy rotation')).getAllByRole('listitem')[0]!, { key: 'ArrowDown' })
		fireEvent.keyDown(within(band('Often')).getAllByRole('listitem')[0]!, { key: 'ArrowDown' })
		expect(coversIn('Now and then')).toEqual(['a1'])
		expect(heard).toHaveLength(1)
		// Up past the first tier, it waits in the queue again.
		act(() => rankings.put('r1', { ...ranking(), placed: { [ALBUMS]: { t1: ['a1'] } } }))
		fireEvent.keyDown(within(band('Heavy rotation')).getAllByRole('listitem')[0]!, { key: 'ArrowUp' })
		expect(queued()).toEqual(['a1'])
	})
})

describe('the stamp a tier gives, and undo', () => {
	const drop = (id: string, to: HTMLElement) => {
		const drag = dataTransfer()
		fireEvent.dragStart(card().querySelector(`[data-item-id="${id}"]`)!, { dataTransfer: drag })
		fireEvent.dragOver(to, { dataTransfer: drag })
		fireEvent.drop(to, { dataTransfer: drag })
	}
	const setStamp = (tier: string, stamp: string) => {
		fireEvent.click(within(band(tier)).getByRole('button', { name: `${tier} options` }))
		fireEvent.click(within(screen.getByRole('radiogroup', { name: `${tier} stamp` })).getByRole('radio', { name: stamp }))
		fireEvent.keyDown(document, { key: 'Escape' })
	}
	/** Stamps kept by album id, given and taken back as the randomizer does. */
	function keepStamps(start: Record<string, string> = {}) {
		const kept = atom<Record<string, string>>('test:kept', start)
		const set = (id: string, kind: string | null) => {
			const { [id]: before, ...rest } = kept.get()
			if ((before ?? null) === kind) return null
			act(() => void kept.set(kind ? { ...rest, [id]: kind } : rest))
			return () => void set(id, before ?? null)
		}
		registerItemStamps({
			sourceId: 'stamped',
			kinds: [
				{ id: 'liked', label: 'Liked', ink: '#2f9e44' },
				{ id: 'unsure', label: 'Unsure', ink: '#f08c00' },
				{ id: 'disliked', label: 'Disliked', ink: '#e03131' },
			],
			stampOf: (e) => {
				const kind = kept.get()[(e as SourceEntry).id]
				return kind ? { kind, date: '2026-12-26' } : null
			},
			stamp: ({ entry, kind }) => set(entry.id, kind),
		})
		return kept
	}
	const undo = () => act(() => steps.at(-1)!.undo())

	it('stamps nothing until the tier is set to, and then what it is set to', () => {
		const kept = keepStamps()
		rankAlbums()
		fireEvent.click(within(card()).getByRole('button', { name: 'Unranked 5' }))
		drop('a1', band('Often'))
		expect(kept.get()).toEqual({})
		setStamp('Rarely', 'Disliked')
		drop('a2', band('Rarely'))
		expect(kept.get()).toEqual({ a2: 'disliked' })
		// From another tier too, and over the stamp it had.
		setStamp('Often', 'Unsure')
		drop('a2', band('Often'))
		expect(kept.get()).toEqual({ a2: 'unsure' })
		// A tier with no stamp leaves it.
		drop('a2', band('Heavy rotation'))
		expect(kept.get()).toEqual({ a2: 'unsure' })
	})

	it('puts the cover and its stamp back with one undo, and does it again', () => {
		const kept = keepStamps()
		rankAlbums()
		setStamp('Often', 'Liked')
		fireEvent.click(within(card()).getByRole('button', { name: 'Unranked 5' }))
		const before = steps.length
		drop('a3', band('Often'))
		expect(steps).toHaveLength(before + 1)
		expect(kept.get()).toEqual({ a3: 'liked' })
		undo()
		expect(kept.get()).toEqual({})
		expect(coversIn('Often')).toEqual([])
		act(() => steps.at(-1)!.redo())
		expect(kept.get()).toEqual({ a3: 'liked' })
		expect(coversIn('Often')).toEqual(['a3'])
		undo()
		expect(kept.get()).toEqual({})
		// The setting itself is a step before it.
		act(() => steps.at(-2)!.undo())
		expect(ranking().tiers[1]!.stamp).toBe('')
	})

	it('takes the stamp back when the cover is dropped on Unranked, and keeps it in the queue', () => {
		const kept = keepStamps({ a1: 'liked' })
		rankings.put('r1', { ...newRanking('r1', undefined, 'board-1'), source: ALBUMS, placed: { [ALBUMS]: { t1: ['a1'] } } })
		render(<Board rankingId="r1" />)
		drop('a1', within(card()).getByRole('region', { name: /^Rank queue/ }))
		expect(queued()).toEqual(['a1'])
		expect(kept.get()).toEqual({ a1: 'liked' })
		drop('a1', within(card()).getByRole('region', { name: /^Unranked/ }))
		expect(kept.get()).toEqual({})
		expect(within(card()).getByRole('button', { name: 'Unranked 5' })).toBeTruthy()
		undo()
		expect(kept.get()).toEqual({ a1: 'liked' })
	})

	it('stamps the covers that were there before in one step', () => {
		const kept = keepStamps({ a1: 'liked' })
		rankings.put('r1', { ...newRanking('r1', undefined, 'board-1'), source: ALBUMS, placed: { [ALBUMS]: { t4: ['a1', 'a2'] } } })
		render(<Board rankingId="r1" />)
		setStamp('Rarely', 'Disliked')
		expect(kept.get()).toEqual({ a1: 'liked' })
		fireEvent.click(within(band('Rarely')).getByRole('button', { name: 'Rarely options' }))
		fireEvent.click(screen.getByRole('button', { name: 'Stamp the 2 already here Disliked' }))
		expect(kept.get()).toEqual({ a1: 'disliked', a2: 'disliked' })
		undo()
		expect(kept.get()).toEqual({ a1: 'liked' })
	})
})

describe('a tier’s look and the shelf (DARK-14)', () => {
	it('takes a background, a border and an icon from its menu', () => {
		rankAlbums()
		fireEvent.click(within(band('Often')).getByRole('button', { name: 'Often options' }))
		fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Often background' })).getByRole('radio', { name: 'Plum' }))
		fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Often border' })).getByRole('radio', { name: 'Rose' }))
		fireEvent.click(screen.getByRole('radio', { name: 'Trophy' }))
		expect(ranking().tiers[1]).toMatchObject({ color: 'plum', border: 'rose', icon: 'trophy' })
		expect(band('Often').style.getPropertyValue('--lb-tier-bg')).toBe('#7a3f8c')
		expect(band('Often').style.getPropertyValue('--lb-tier-border')).toBe('#a8436a')
		fireEvent.click(screen.getByRole('radio', { name: 'No icon' }))
		expect(ranking().tiers[1]!.icon).toBe('')
	})

	it('draws as a bookcase, a shelf a tier with the crate on top, and still moves covers by dragging', () => {
		stampAlbums({ 'Album 1': 'liked' })
		rankAlbums()
		fireEvent.click(within(within(card()).getByRole('group', { name: 'Display' })).getByRole('button', { name: 'Shelf' }))
		expect(ranking().display).toBe('shelf')
		expect(card().classList.contains('lb-rank--shelf')).toBe(true)
		expect(within(card()).getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
			'Unranked, 4',
			'Rank queue, 1 waiting',
			'Heavy rotation tier',
			'Often tier',
			'Now and then tier',
			'Rarely tier',
		])
		expect(within(band('Often')).getByText('Often')).toBeTruthy()

		const drag = dataTransfer()
		fireEvent.dragStart(within(within(card()).getByRole('list', { name: 'Rank queue' })).getAllByRole('listitem')[0]!, { dataTransfer: drag })
		fireEvent.dragOver(band('Rarely'), { dataTransfer: drag })
		fireEvent.drop(band('Rarely'), { dataTransfer: drag })
		expect(coversIn('Rarely')).toEqual(['a1'])
		// It settles with a wobble.
		expect(within(band('Rarely')).getAllByRole('listitem')[0]!.className).toMatch(/lb-rank__cover--settle/)

		fireEvent.click(within(card()).getByRole('button', { name: 'Tiers' }))
		expect(ranking().display).toBe('tiers')
	})
})

describe('a ranking from before rankings had boards (DARK-14)', () => {
	it('belongs to the board that opens showing it, and a stamped list from before becomes that board’s, tiers and all', () => {
		registerItemStamps({
			sourceId: 'stamped',
			kinds: [{ id: 'liked', label: 'Liked', ink: '#2f9e44' }],
			stampOf: () => null,
			scopeToBoard: (key, boardId) => (key === 'stamped:liked' ? `stamped:liked|${boardId}|*` : null),
		})
		rankings.put('old', { ...newRanking('old'), source: 'stamped:liked', placed: { 'stamped:liked': { t1: ['x'] } } })
		claimRanking('old', 'board-1')
		expect(rankings.one('old')).toMatchObject({ boardId: 'board-1', source: 'stamped:liked|board-1|*', placed: { 'stamped:liked|board-1|*': { t1: ['x'] } } })
		// Opened again, or on another board where a copy of its card is: as it is.
		const once = rankings.one('old')
		claimRanking('old', 'board-2')
		expect(rankings.one('old')).toBe(once)
	})
})

describe('a full crate (DARK-14)', () => {
	it('opens into the whole queue, so every stamped cover can be dragged onto a shelf', () => {
		albums = Array.from({ length: 11 }, (_, i) => album(i + 1))
		stampAlbums(Object.fromEntries(albums.map((a) => [a.title, 'liked'])), Object.fromEntries(albums.map((a, i) => [a.title, `2026-11-${String(30 - i).padStart(2, '0')}`])))
		rankAlbums()
		fireEvent.click(within(within(card()).getByRole('group', { name: 'Display' })).getByRole('button', { name: 'Shelf' }))
		expect(queued()).toHaveLength(10)
		expect(queued()).not.toContain('a11')

		fireEvent.click(within(card()).getByRole('button', { name: 'Show all 11 waiting' }))
		expect(queued()).toHaveLength(11)
		const drag = dataTransfer()
		fireEvent.dragStart(within(within(card()).getByRole('list', { name: 'Rank queue' })).getAllByRole('listitem').find((el) => el.getAttribute('data-item-id') === 'a11')!, { dataTransfer: drag })
		fireEvent.dragOver(band('Often'), { dataTransfer: drag })
		fireEvent.drop(band('Often'), { dataTransfer: drag })
		expect(coversIn('Often')).toEqual(['a11'])
		// Ten left: they fit the crate again.
		expect(within(card()).queryByRole('button', { name: /Show all|Put the queue back/ })).toBeNull()
		expect(queued()).toHaveLength(10)
	})
})
