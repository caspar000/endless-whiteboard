import { registerExtension, type ExtensionGroup } from '@lifeboard/node-kit'
import { describe, expect, it } from 'vitest'
import {
	closeTabs,
	duplicateTab,
	homeTabs,
	openBeside,
	paneRects,
	resizeSplit,
	rowEntries,
	splitTabs,
	unsplit,
	visibleTabs,
	dropUnknownBoards,
	EMPTY_TABS,
	followRoute,
	moveTab,
	openTab,
	otherTabIds,
	parseTabs,
	tabAlong,
	tabIdsAfter,
	type TabsState,
} from './tabsModel'

const board = (boardId: string) => ({ view: 'board' as const, boardId })
const journal = (path = '') => ({ view: 'page' as const, page: 'journal', path })

/** Tabs `a`, `b`, `c` on boards A, B, C, with `b` active. */
const three: TabsState = {
	tabs: [
		{ id: 'a', route: board('A') },
		{ id: 'b', route: board('B') },
		{ id: 'c', route: board('C') },
	],
	activeId: 'b',
	splits: [],
}

const routes = (state: TabsState) => state.tabs.map((tab) => tab.route)

describe('parseTabs', () => {
	it('reads the old list of board ids', () => {
		const state = parseTabs(JSON.stringify(['A', 'daily', 'B', 'A']))
		expect(routes(state)).toEqual([board('A'), journal(), board('B')])
		expect(state.activeId).toBeNull()
	})

	it('keeps what holds together', () => {
		const raw = JSON.stringify({
			tabs: [{ id: 'a', route: board('A') }, { id: 'x', route: { view: 'settings' } }, { id: 'n', route: { view: 'list' } }],
			activeId: 'x',
		})
		const state = parseTabs(raw)
		expect(state.tabs.map((tab) => tab.id)).toEqual(['a', 'n'])
		expect(state.activeId).toBeNull()
	})

	it('opens a tab saved on the old weekly review on its week', () => {
		const raw = JSON.stringify({ tabs: [{ id: 'd', route: { view: 'daily', day: '2026-11-29', review: true } }], activeId: 'd' })
		expect(parseTabs(raw).tabs[0]!.route).toEqual(journal('week/2026-11-29'))
	})

	it('keeps a tab on a month’s review or on the list of months', () => {
		// The journal has one tab, so each is read on its own.
		const read = (route: object) => parseTabs(JSON.stringify({ tabs: [{ id: 'j', route }], activeId: 'j' })).tabs[0]!.route
		expect(read({ view: 'daily', day: '2026-12-01', page: 'month' })).toEqual(journal('month/2026-12-01'))
		expect(read({ view: 'daily', page: 'months' })).toEqual(journal('months'))
	})

	it('falls back to no tabs', () => {
		expect(parseTabs('not json')).toEqual(EMPTY_TABS)
		expect(parseTabs(null)).toEqual(EMPTY_TABS)
	})
})

describe('followRoute', () => {
	it('opens a board at the end of the row', () => {
		const state = followRoute(three, board('D'))
		expect(routes(state).at(-1)).toEqual(board('D'))
		expect(state.activeId).toBe(state.tabs.at(-1)!.id)
	})

	it('shows a board that is already open', () => {
		expect(followRoute(three, board('A'))).toEqual({ ...three, activeId: 'a' })
	})

	it('changes nothing for the board on screen', () => {
		expect(followRoute(three, board('B'))).toBe(three)
	})

	it('turns a New tab into the board picked in it', () => {
		const withNew = openTab(three, { view: 'list' }, { id: 'n' })
		const state = followRoute(withNew, board('D'))
		expect(state.tabs.find((tab) => tab.id === 'n')!.route).toEqual(board('D'))
		expect(state.activeId).toBe('n')
	})

	it('opens a board open elsewhere in the New tab too', () => {
		const withNew = openTab(three, { view: 'list' }, { id: 'n' })
		const state = followRoute(withNew, board('A'))
		expect(routes(state)).toEqual([board('A'), board('B'), board('C'), board('A')])
		expect(state.activeId).toBe('n')
	})

	it('closes a New tab that picks the journal open elsewhere', () => {
		const withDaily = openTab(three, journal(), { id: 'j' })
		const withNew = openTab(withDaily, { view: 'list' }, { id: 'n' })
		const state = followRoute(withNew, journal('2026-12-01'))
		expect(state.tabs.map((tab) => tab.id)).toEqual(['a', 'b', 'c', 'j'])
		expect(state.activeId).toBe('j')
	})

	it('stays on the tab on screen when its board is open in another too', () => {
		const twice = duplicateTab(three, 'b', { newId: 'b2' })
		expect(followRoute(twice, board('B'))).toBe(twice)
		expect(followRoute({ ...twice, activeId: 'a' }, board('B')).activeId).toBe('b')
	})

	it('keeps a New tab on the home screen, and leaves a board tab for All Boards', () => {
		const withNew = openTab(three, { view: 'list' }, { id: 'n' })
		expect(followRoute(withNew, { view: 'list' })).toBe(withNew)
		expect(followRoute(three, { view: 'list' }).activeId).toBeNull()
		expect(followRoute(three, { view: 'settings' }).activeId).toBeNull()
	})

	it('keeps the pages of one group in one tab', () => {
		const icon = (() => null) as unknown as ExtensionGroup['icon']
		const group = { id: 'learning', label: 'Learning', icon }
		registerExtension({ id: 'test.pages', name: 'Pages', nodes: [], pages: ['one', 'two'].map((id) => ({ id, label: id, icon, group, Component: () => null })) })
		const one = followRoute(EMPTY_TABS, { view: 'page', page: 'one', path: 'log' })
		const two = followRoute(one, { view: 'page', page: 'two', path: '' })
		expect(two.tabs.map((tab) => tab.route)).toEqual([{ view: 'page', page: 'two', path: '' }])
		expect(followRoute(two, { view: 'page', page: 'journal', path: '' }).tabs).toHaveLength(2)
	})

	it('remembers the page the journal was on', () => {
		const daily = followRoute(three, journal('2026-11-24'))
		const again = followRoute(daily, journal('week/2026-11-25'))
		expect(again.tabs).toHaveLength(4)
		expect(again.tabs.at(-1)!.route).toEqual(journal('week/2026-11-25'))
	})
})

describe('openTab', () => {
	it('opens behind the active tab, once per board', () => {
		const state = openTab(three, board('D'), { background: true })
		expect(state.activeId).toBe('b')
		expect(openTab(state, board('D'), { background: true })).toBe(state)
	})

	it('always opens a new New tab', () => {
		const once = openTab(three, { view: 'list' })
		expect(openTab(once, { view: 'list' }).tabs).toHaveLength(5)
	})
})

describe('closeTabs', () => {
	it('hands over to the tab that took its place, else the one before', () => {
		expect(closeTabs(three, ['b']).activeId).toBe('c')
		expect(closeTabs({ ...three, activeId: 'c' }, ['c']).activeId).toBe('b')
		expect(closeTabs(three, ['a', 'b', 'c']).activeId).toBeNull()
	})

	it('leaves the active tab when another closes', () => {
		expect(closeTabs(three, ['a'])).toEqual({ ...three, tabs: three.tabs.slice(1) })
	})

	it('closes others and those to the right', () => {
		expect(otherTabIds(three, 'b')).toEqual(['a', 'c'])
		expect(tabIdsAfter(three, 'a')).toEqual(['b', 'c'])
		expect(tabIdsAfter(three, 'c')).toEqual([])
	})
})

describe('moveTab', () => {
	it('moves a tab along the row', () => {
		expect(moveTab(three, 'a', 2).tabs.map((tab) => tab.id)).toEqual(['b', 'c', 'a'])
		expect(moveTab(three, 'c', 0).tabs.map((tab) => tab.id)).toEqual(['c', 'a', 'b'])
		expect(moveTab(three, 'b', 1)).toBe(three)
	})
})

describe('tabAlong', () => {
	it('wraps around the row', () => {
		expect(tabAlong(three, 1)!.id).toBe('c')
		expect(tabAlong({ ...three, activeId: 'c' }, 1)!.id).toBe('a')
		expect(tabAlong({ ...three, activeId: null }, -1)!.id).toBe('c')
	})
})

describe('dropUnknownBoards', () => {
	it('drops tabs of boards that are gone', () => {
		const state = dropUnknownBoards(three, new Set(['A', 'C']))
		expect(state.tabs.map((tab) => tab.id)).toEqual(['a', 'c'])
		expect(state.activeId).toBeNull()
		expect(dropUnknownBoards(three, new Set(['A', 'B', 'C']))).toBe(three)
	})
})

const ids = (state: TabsState) => state.tabs.map((tab) => tab.id)
const row = (state: TabsState) =>
	rowEntries(state).map((entry) => (entry.kind === 'split' ? entry.tabs.map((tab) => tab.id).join('|') : entry.tab.id))

describe('splits', () => {
	it('shows two tabs side by side, together in the row, the left one focused', () => {
		const state = splitTabs(three, 'c', 'a')
		expect(state.splits).toEqual([{ tabs: ['c', 'a'], size: 50 }])
		expect(state.activeId).toBe('c')
		expect(ids(state)).toEqual(['b', 'c', 'a'])
		expect(row(state)).toEqual(['b', 'c|a'])
		expect(visibleTabs(state).map((tab) => tab.id)).toEqual(['c', 'a'])
		expect(visibleTabs({ ...state, activeId: 'b' }).map((tab) => tab.id)).toEqual(['b'])
	})

	it('takes a tab out of the split it was in', () => {
		const ab = splitTabs(three, 'a', 'b')
		const bc = splitTabs(ab, 'b', 'c')
		expect(bc.splits).toEqual([{ tabs: ['b', 'c'], size: 50 }])
	})

	it('opens a page beside a tab, and stacks more in the right column', () => {
		const once = openBeside(three, 'a', board('D'), 'd')
		expect(once.splits).toEqual([{ tabs: ['a', 'd'], size: 50 }])
		expect(once.activeId).toBe('d')
		expect(ids(once)).toEqual(['a', 'd', 'b', 'c'])
		// A board already open joins rather than opening twice.
		const twice = openBeside(once, 'd', board('C'))
		expect(twice.splits).toEqual([{ tabs: ['a', 'd', 'c'], size: 50 }])
		expect(ids(twice)).toEqual(['a', 'd', 'c', 'b'])
		expect(paneRects(twice.splits[0]!).get('c')).toEqual({ left: 50, width: 50, top: 50, height: 50 })
	})

	it('hands focus to a partner pane when the focused one closes, and ends a split left alone', () => {
		const state = { ...splitTabs(three, 'a', 'c'), activeId: 'c' }
		const closed = closeTabs(state, ['c'])
		expect(closed.activeId).toBe('a')
		expect(closed.splits).toEqual([])
	})

	it('moves a split as one label', () => {
		const state = splitTabs(three, 'a', 'b')
		// Row without the split: c. After it.
		expect(ids(moveTab(state, 'b', 1))).toEqual(['c', 'a', 'b'])
		// c before the split.
		expect(ids(moveTab(state, 'c', 0))).toEqual(['c', 'a', 'b'])
	})

	it('resizes within bounds, and ends on Exit split', () => {
		const state = splitTabs(three, 'a', 'b')
		expect(resizeSplit(state, 'a', 95).splits[0]!.size).toBe(80)
		expect(unsplit(state, 'b').splits).toEqual([])
	})

	it('keeps a New tab’s pane when a board is picked in it', () => {
		const withNew = openBeside(three, 'a', { view: 'list' }, 'n')
		const picked = followRoute(withNew, board('D'))
		expect(picked.splits).toEqual([{ tabs: ['a', 'n'], size: 50 }])
		expect(picked.tabs.find((tab) => tab.id === 'n')!.route).toEqual(board('D'))
		// A board open in another tab opens in the pane too.
		expect(followRoute(withNew, board('C'))).toMatchObject({ activeId: 'n', splits: [{ tabs: ['a', 'n'], size: 50 }] })
	})

	it('opens a board beside its own tab in a second tab', () => {
		const state = openBeside(three, 'b', board('B'), 'b2')
		expect(state.splits).toEqual([{ tabs: ['b', 'b2'], size: 50 }])
		expect(state.activeId).toBe('b2')
		expect(routes(state)).toEqual([board('A'), board('B'), board('B'), board('C')])
		// The journal beside its own tab stays as it is.
		const daily = openTab(three, journal(), { id: 'j' })
		expect(openBeside(daily, 'j', journal())).toBe(daily)
	})

	it('duplicates a tab next to it, or beside it in a split', () => {
		const next = duplicateTab(three, 'a', { newId: 'a2' })
		expect(ids(next)).toEqual(['a', 'a2', 'b', 'c'])
		expect(next.activeId).toBe('a2')
		const beside = duplicateTab(three, 'c', { beside: true, newId: 'c2' })
		expect(beside.splits).toEqual([{ tabs: ['c', 'c2'], size: 50 }])
		expect(beside.activeId).toBe('c2')
		// After a split, not inside it.
		const split = splitTabs(three, 'a', 'b')
		expect(ids(duplicateTab(split, 'a', { newId: 'a2' }))).toEqual(['a', 'b', 'a2', 'c'])
		expect(duplicateTab(openTab(three, { view: 'list' }, { id: 'n' }), 'n')).toMatchObject({ activeId: 'n' })
	})

	it('keeps a board’s home tab while it is open, and hands it to the first tab left', () => {
		const twice = duplicateTab(three, 'b', { newId: 'b2' })
		expect(homeTabs(twice, new Map()).get('B')).toBe('b')
		const moved = moveTab(twice, 'b', 3)
		expect(homeTabs(moved, new Map([['B', 'b']])).get('B')).toBe('b')
		expect(homeTabs(moved, new Map()).get('B')).toBe('b2')
		expect(homeTabs(closeTabs(twice, ['b']), new Map([['B', 'b']])).get('B')).toBe('b2')
	})

	it('reads a board saved in two tabs', () => {
		const raw = JSON.stringify({ tabs: [{ id: 'a', route: board('A') }, { id: 'a2', route: board('A') }], activeId: 'a2' })
		expect(parseTabs(raw)).toMatchObject({ activeId: 'a2', tabs: [{ id: 'a' }, { id: 'a2' }] })
	})

	it('reads saved splits, dropping the broken and keeping their tabs together', () => {
		const raw = JSON.stringify({
			tabs: [{ id: 'a', route: board('A') }, { id: 'b', route: board('B') }, { id: 'c', route: board('C') }],
			activeId: 'a',
			splits: [
				{ tabs: ['a', 'c'], size: 5 },
				{ tabs: ['c', 'b'], size: 50 },
				{ tabs: ['b', 'gone'], size: 50 },
			],
		})
		const state = parseTabs(raw)
		expect(state.splits).toEqual([{ tabs: ['a', 'c'], size: 20 }])
		expect(ids(state)).toEqual(['a', 'c', 'b'])
	})
})
