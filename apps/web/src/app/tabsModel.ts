import { getExtensionPage } from '@lifeboard/node-kit'
import type { Route } from './useHashRoute'

/**
 * The tab strip's tabs as plain data and pure transitions, without React or the router.
 *
 * A tab holds the route it shows: a board, an extension's page (the journal, with the place in it), or the
 * home screen, which is what a New tab shows until a board is picked in it. A board can be open in several
 * tabs, each with its own view of it (`homeTabs`); an extension's page is open in one at most, and the pages of
 * one group (Learning's) take turns in one. `activeId` is the tab on
 * screen, or `null` on a page outside the strip: the pinned All Boards, Settings or Help.
 *
 * A split shows several tabs at once, as oritask's do (after Zen): its first tab in the left column,
 * the others stacked in the right one, `size` being the left column's share of the width in percent.
 * Its tabs sit together in the row, and the active tab is the focused pane.
 */
export type TabRoute =
	| { view: 'list' }
	| { view: 'board'; boardId: string }
	| { view: 'page'; page: string; path: string }

export interface Tab {
	id: string
	route: TabRoute
}

export interface TabSplit {
	tabs: string[]
	size: number
}

export interface TabsState {
	tabs: Tab[]
	activeId: string | null
	splits: TabSplit[]
}

export const EMPTY_TABS: TabsState = { tabs: [], activeId: null, splits: [] }

/** The narrowest a column of a split may be, in percent of the width. */
export const MIN_SPLIT_SIZE = 20

let counter = 0
export function newTabId(): string {
	counter += 1
	return `t${Date.now().toString(36)}${counter.toString(36)}`
}

/** The route a tab keeps for `route`, or null for one that has no tab (Settings, Help). */
export function tabRouteOf(route: Route): TabRoute | null {
	if (route.view === 'board') return { view: 'board', boardId: route.boardId }
	if (route.view === 'page') return { view: 'page', page: route.page, path: route.path }
	return null
}

/** What a page's tab is kept for: its group, or itself. */
const tabFor = (page: string) => getExtensionPage(page)?.page.group?.id ?? page

/**
 * Whether two routes are the same page for a tab: the same board, or the same extension's page or group of them. A link or a click
 * on a board shows the tab already open on it, rather than opening another.
 */
const samePage = (a: TabRoute, b: TabRoute) =>
	a.view === 'board'
		? b.view === 'board' && a.boardId === b.boardId
		: a.view === 'page' && b.view === 'page' && tabFor(a.page) === tabFor(b.page)

const sameRoute = (a: TabRoute, b: TabRoute) => JSON.stringify(a) === JSON.stringify(b)

export const activeTab = (state: TabsState): Tab | undefined => state.tabs.find((tab) => tab.id === state.activeId)

export const boardIdOf = (tab: Tab): string | null => (tab.route.view === 'board' ? tab.route.boardId : null)

export const boardIds = (state: TabsState): string[] => state.tabs.flatMap((tab) => boardIdOf(tab) ?? [])

export const splitOf = (state: TabsState, id: string | null): TabSplit | undefined =>
	id === null ? undefined : state.splits.find((split) => split.tabs.includes(id))

/** The tabs on screen: every tab of the active one's split, or the active tab, or none. */
export function visibleTabs(state: TabsState): Tab[] {
	const ids = splitOf(state, state.activeId)?.tabs ?? (state.activeId ? [state.activeId] : [])
	return ids.flatMap((id) => state.tabs.find((tab) => tab.id === id) ?? [])
}

/**
 * A saved tab's route, or `null` for one that doesn't read. The journal's was saved as `daily`, with its
 * day and page apart, before it was an extension's page.
 */
const readTabRoute = (value: unknown): TabRoute | null => {
	const route = value as Partial<{ view: string; boardId: unknown; page: unknown; path: unknown; day: unknown; review: unknown }> | null
	if (route?.view === 'list') return { view: 'list' }
	if (route?.view === 'board') return typeof route.boardId === 'string' ? { view: 'board', boardId: route.boardId } : null
	if (route?.view === 'page') return typeof route.page === 'string' ? { view: 'page', page: route.page, path: typeof route.path === 'string' ? route.path : '' } : null
	if (route?.view !== 'daily') return null
	const day = typeof route.day === 'string' ? route.day : ''
	const page = route.review === true ? 'week' : route.page
	const path = page === 'weeks' || page === 'months' || page === 'life' ? page : day && (page === 'week' || page === 'month') ? `${page}/${day}` : day
	return { view: 'page', page: 'journal', path }
}

const clampSize = (size: number) => Math.min(100 - MIN_SPLIT_SIZE, Math.max(MIN_SPLIT_SIZE, size))

/**
 * Reads saved tabs, dropping what doesn't hold together. An older version saved a list of board ids,
 * with `'daily'` for the daily page; that is read as tabs with nothing active.
 */
export function parseTabs(raw: string | null): TabsState {
	try {
		const saved: unknown = JSON.parse(raw ?? 'null')
		if (Array.isArray(saved)) {
			const ids = [...new Set(saved.filter((id): id is string => typeof id === 'string'))]
			return tidy({
				tabs: ids.map((id) => ({
					id: newTabId(),
					route: id === 'daily' ? { view: 'page', page: 'journal', path: '' } : { view: 'board', boardId: id },
				})),
				activeId: null,
				splits: [],
			})
		}
		const state = saved as Partial<TabsState> | null
		if (!Array.isArray(state?.tabs)) return EMPTY_TABS
		const tabs = state.tabs.flatMap((tab: Partial<Tab> | null): Tab[] => {
			const route = readTabRoute(tab?.route)
			return typeof tab?.id === 'string' && route ? [{ id: tab.id, route }] : []
		})
		const splits = (Array.isArray(state.splits) ? state.splits : []).map((split) => ({
			tabs: Array.isArray(split?.tabs) ? split.tabs.filter((id): id is string => typeof id === 'string') : [],
			size: clampSize(Number(split?.size) || 50),
		}))
		const activeId = tabs.some((tab) => tab.id === state.activeId) ? (state.activeId as string) : null
		return tidy({ tabs, activeId, splits })
	} catch {
		return EMPTY_TABS
	}
}

/**
 * What every saved state must be: one tab for an extension's page at most, each tab in one split at most,
 * splits of two or more tabs that are open, and each split's tabs together in the row, in its order.
 */
function tidy(state: TabsState): TabsState {
	const ids = new Set<string>()
	const tabs = state.tabs.filter((tab, i) => {
		if (ids.has(tab.id)) return false
		ids.add(tab.id)
		return tab.route.view !== 'page' || state.tabs.findIndex((other) => samePage(other.route, tab.route)) === i
	})
	const open = new Set(tabs.map((tab) => tab.id))
	const taken = new Set<string>()
	const splits: TabSplit[] = []
	for (const split of state.splits) {
		const ids = [...new Set(split.tabs)].filter((id) => open.has(id) && !taken.has(id))
		if (ids.length < 2) continue
		ids.forEach((id) => taken.add(id))
		splits.push({ tabs: ids, size: split.size })
	}
	const tidied = { tabs, activeId: open.has(state.activeId ?? '') ? state.activeId : null, splits }
	return splits.reduce((acc, split) => placeTogether(acc, split.tabs), tidied)
}

export function activateTab(state: TabsState, id: string | null): TabsState {
	if (state.activeId === id || (id !== null && !state.tabs.some((tab) => tab.id === id))) return state
	return { ...state, activeId: id }
}

const setRoute = (state: TabsState, id: string, route: TabRoute): TabsState => ({
	...state,
	tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, route } : tab)),
})

/**
 * Opens a tab on `route` at the end of the row, or shows the one already open on that page. A background
 * open leaves the active tab as it is.
 */
export function openTab(state: TabsState, route: TabRoute, { background = false, id = newTabId() } = {}): TabsState {
	const open = route.view === 'list' ? undefined : state.tabs.find((tab) => samePage(tab.route, route))
	if (open) return background ? state : activateTab(state, open.id)
	const tabs = [...state.tabs, { id, route }]
	return { ...state, tabs, activeId: background ? state.activeId : id }
}

/**
 * The tabs after the app moved to `route`, by whatever way: a tab's click, a link, back and forward.
 *
 * - A board or an extension's page becomes the active tab: the one on screen when it shows that page, else the
 *   first tab open on it. In a New tab, the page opens in that tab (in its split's pane), even a board
 *   open in another tab, which is how a board gets a second tab. An extension's page has one tab: a New
 *   tab that picks it closes, and the page's own tab is shown.
 * - The home screen keeps a New tab active, if one is; otherwise it is the pinned All Boards, and so are
 *   Settings and Help: no tab is active.
 */
export function followRoute(state: TabsState, route: Route): TabsState {
	const target = tabRouteOf(route)
	const active = activeTab(state)
	if (!target) {
		if (route.view === 'list' && active?.route.view === 'list') return state
		return activateTab(state, null)
	}
	const open =
		active && samePage(active.route, target) ? active : state.tabs.find((tab) => samePage(tab.route, target))
	if (active?.route.view === 'list') {
		if (!open || target.view === 'board') return setRoute(state, active.id, target)
		const closed = { ...closeTabs(state, [active.id]), activeId: open.id }
		return setRoute(closed, open.id, target)
	}
	if (!open) return openTab(state, target)
	const shown = activateTab(state, open.id)
	return sameRoute(open.route, target) ? shown : setRoute(shown, open.id, target)
}

/** Takes tabs out of their splits; a split left with one tab ends. */
function withoutTabs(splits: TabSplit[], ids: ReadonlySet<string>): TabSplit[] {
	const kept = splits
		.map((split) => ({ ...split, tabs: split.tabs.filter((id) => !ids.has(id)) }))
		.filter((split) => split.tabs.length >= 2)
	return kept.length === splits.length && kept.every((split, i) => split.tabs.length === splits[i]!.tabs.length) ? splits : kept
}

/**
 * Closes tabs. A closed active tab hands over to another pane of its split, else to the tab that took
 * its place in the row, else the one before it; with none left, nothing is active.
 */
export function closeTabs(state: TabsState, ids: readonly string[]): TabsState {
	const closing = new Set(ids)
	if (!state.tabs.some((tab) => closing.has(tab.id))) return state
	const tabs = state.tabs.filter((tab) => !closing.has(tab.id))
	let { activeId } = state
	if (activeId !== null && closing.has(activeId)) {
		const partner = splitOf(state, activeId)?.tabs.find((id) => !closing.has(id))
		const index = state.tabs.findIndex((tab) => tab.id === activeId)
		const after = state.tabs.slice(index).find((tab) => !closing.has(tab.id))
		const before = state.tabs
			.slice(0, index)
			.reverse()
			.find((tab) => !closing.has(tab.id))
		activeId = partner ?? (after ?? before)?.id ?? null
	}
	return { tabs, activeId, splits: withoutTabs(state.splits, closing) }
}

/** The ids "Close other tabs" closes. */
export const otherTabIds = (state: TabsState, id: string) => state.tabs.filter((tab) => tab.id !== id).map((tab) => tab.id)

/** The ids "Close tabs to the right" closes: past the label `id` is in, a split's being one label. */
export function tabIdsAfter(state: TabsState, id: string): string[] {
	const block = blockOf(state, id)
	const last = Math.max(...block.map((tab) => state.tabs.indexOf(tab)))
	return state.tabs.slice(last + 1).map((tab) => tab.id)
}

/** One label of the row: a tab's, or a split's, which holds its tabs in their split order. */
export type RowEntry = { kind: 'tab'; tab: Tab } | { kind: 'split'; split: TabSplit; tabs: Tab[] }

export function rowEntries(state: TabsState): RowEntry[] {
	const entries: RowEntry[] = []
	for (const tab of state.tabs) {
		const split = splitOf(state, tab.id)
		if (!split) entries.push({ kind: 'tab', tab })
		else if (split.tabs[0] === tab.id || !state.tabs.some((one) => one.id === split.tabs[0])) {
			entries.push({ kind: 'split', split, tabs: split.tabs.flatMap((id) => state.tabs.find((one) => one.id === id) ?? []) })
		}
	}
	return entries
}

/** The tabs that move together in the row: a split's, in its order, or the one tab. */
function blockOf(state: TabsState, id: string): Tab[] {
	const ids = splitOf(state, id)?.tabs ?? [id]
	return ids.flatMap((one) => state.tabs.find((tab) => tab.id === one) ?? [])
}

/** Moves a tab, with the rest of its split, to `toIndex` of the row's labels (`rowEntries`), counted without it. */
export function moveTab(state: TabsState, id: string, toIndex: number): TabsState {
	const moving = blockOf(state, id)
	if (moving.length === 0) return state
	const rest = { ...state, tabs: state.tabs.filter((tab) => !moving.includes(tab)) }
	const before = rowEntries(rest)[toIndex - 1]
	const lastBefore = before?.kind === 'tab' ? before.tab : before?.tabs.at(-1)
	const at = lastBefore ? rest.tabs.indexOf(lastBefore) + 1 : 0
	const tabs = [...rest.tabs.slice(0, at), ...moving, ...rest.tabs.slice(at)]
	return tabs.every((tab, i) => tab === state.tabs[i]) ? state : { ...state, tabs }
}

/** Puts tabs together in the row, in this order, where the first of them is. */
function placeTogether(state: TabsState, ids: readonly string[]): TabsState {
	const members = ids.flatMap((id) => state.tabs.find((tab) => tab.id === id) ?? [])
	const first = state.tabs.findIndex((tab) => tab === members[0])
	const before = state.tabs.slice(0, first).filter((tab) => !members.includes(tab))
	const after = state.tabs.slice(first).filter((tab) => !members.includes(tab))
	const tabs = [...before, ...members, ...after]
	return tabs.every((tab, i) => tab === state.tabs[i]) ? state : { ...state, tabs }
}

/** Shows `right` beside `left`, each leaving the split it was in, and focuses `left`. */
export function splitTabs(state: TabsState, left: string, right: string): TabsState {
	const ids = new Set(state.tabs.map((tab) => tab.id))
	if (left === right || !ids.has(left) || !ids.has(right)) return state
	const splits = [...withoutTabs(state.splits, new Set([left, right])), { tabs: [left, right], size: 50 }]
	return placeTogether({ ...state, activeId: left, splits }, [left, right])
}

/**
 * Shows `route` beside tab `besideId`: in a new split, or at the bottom of the right column of the split
 * `besideId` is in. The tab already open on that page is shown there rather than a second one, and the
 * new pane is focused. A board beside its own tab opens in a second tab, so the two sides can show
 * different parts of it; an extension's page beside its own tab stays as it is.
 */
export function openBeside(state: TabsState, besideId: string, route: TabRoute, id = newTabId()): TabsState {
	const beside = state.tabs.find((tab) => tab.id === besideId)
	if (!beside) return state
	const open =
		route.view === 'list' ? undefined : state.tabs.find((tab) => tab.id !== besideId && samePage(tab.route, route))
	if (!open && route.view === 'page' && samePage(beside.route, route)) return activateTab(state, besideId)
	const paneId = open?.id ?? id
	return placeBeside(open ? state : { ...state, tabs: [...state.tabs, { id: paneId, route }] }, besideId, paneId)
}

/**
 * Opens a second tab on what tab `id` shows, focused: beside it in a split, or next to it in the row.
 * Only a board's tab has a second one; for others this changes nothing.
 */
export function duplicateTab(state: TabsState, id: string, { beside = false, newId = newTabId() } = {}): TabsState {
	const tab = state.tabs.find((one) => one.id === id)
	if (tab?.route.view !== 'board') return state
	const copy = { id: newId, route: tab.route }
	if (beside) return placeBeside({ ...state, tabs: [...state.tabs, copy] }, id, newId)
	const block = blockOf(state, id)
	const at = Math.max(...block.map((one) => state.tabs.indexOf(one))) + 1
	return { ...state, tabs: [...state.tabs.slice(0, at), copy, ...state.tabs.slice(at)], activeId: newId }
}

/** Puts open tab `paneId` beside `besideId`, as `openBeside` does, and focuses it. */
function placeBeside(withTab: TabsState, besideId: string, paneId: string): TabsState {
	const split = splitOf(withTab, besideId)
	if (!split) return { ...splitTabs(withTab, besideId, paneId), activeId: paneId }
	if (split.tabs.includes(paneId)) return activateTab(withTab, paneId)
	const grown = { ...split, tabs: [...split.tabs, paneId] }
	const splits = [...withoutTabs(withTab.splits.filter((one) => one !== split), new Set([paneId])), grown]
	return placeTogether({ ...withTab, splits, activeId: paneId }, grown.tabs)
}

/** Ends the split `id` is in; its tabs stay, side by side in the row. */
export const unsplit = (state: TabsState, id: string): TabsState => {
	const splits = state.splits.filter((split) => !split.tabs.includes(id))
	return splits.length === state.splits.length ? state : { ...state, splits }
}

/** Sets the share of the width the left column of `leftId`'s split takes. */
export const resizeSplit = (state: TabsState, leftId: string, size: number): TabsState => ({
	...state,
	splits: state.splits.map((split) => (split.tabs[0] === leftId ? { ...split, size: clampSize(size) } : split)),
})

/** Where each pane of a split sits, in percent of the split's area. */
export interface PaneRect {
	left: number
	width: number
	top: number
	height: number
}

/** The left column for the split's first tab, and equal rows of the right one for the others. */
export function paneRects(split: TabSplit, size = split.size): Map<string, PaneRect> {
	const [left, ...rows] = split.tabs
	const rects = new Map<string, PaneRect>()
	rects.set(left!, { left: 0, width: size, top: 0, height: 100 })
	rows.forEach((id, i) => rects.set(id, { left: size, width: 100 - size, top: (i * 100) / rows.length, height: 100 / rows.length }))
	return rects
}

/** The tab `step` places along from the active one, wrapping; the first or last when none is active. */
export function tabAlong(state: TabsState, step: number): Tab | undefined {
	const count = state.tabs.length
	if (count === 0) return undefined
	const index = state.tabs.findIndex((tab) => tab.id === state.activeId)
	if (index < 0) return state.tabs[step > 0 ? 0 : count - 1]
	return state.tabs[(((index + step) % count) + count) % count]
}

/** Drops the tabs of boards that are not in `known`. A dropped active tab leaves none active. */
export const dropUnknownBoards = (state: TabsState, known: ReadonlySet<string>): TabsState =>
	dropTabs(state, (id) => !known.has(id))

/** Drops the tab of a board that was deleted, leaving none active if it was. */
export const withoutBoard = (state: TabsState, boardId: string): TabsState => dropTabs(state, (id) => id === boardId)

function dropTabs(state: TabsState, drop: (boardId: string) => boolean): TabsState {
	const gone = state.tabs.filter((tab) => {
		const id = boardIdOf(tab)
		return id !== null && drop(id)
	})
	if (gone.length === 0) return state
	const tabs = state.tabs.filter((tab) => !gone.includes(tab))
	return {
		tabs,
		activeId: tabs.some((tab) => tab.id === state.activeId) ? state.activeId : null,
		splits: withoutTabs(state.splits, new Set(gone.map((tab) => tab.id))),
	}
}

/**
 * For each board open in a tab, the tab its own editor is shown in. A board open in several tabs shows a
 * copy of that editor's board in the others (canvas/Board.tsx's `BoardCopy`), each with its own camera
 * and selection. A board keeps its home tab while that tab is open, so reordering the row moves no view;
 * one that has none (new, or its home tab closed) takes its first tab in the row.
 */
export function homeTabs(state: TabsState, previous: ReadonlyMap<string, string>): Map<string, string> {
	const homes = new Map<string, string>()
	for (const tab of state.tabs) {
		const boardId = boardIdOf(tab)
		if (boardId === null || homes.has(boardId)) continue
		const kept = previous.get(boardId)
		const keeps = kept !== undefined && state.tabs.some((one) => one.id === kept && boardIdOf(one) === boardId)
		homes.set(boardId, keeps ? kept : tab.id)
	}
	return homes
}

/** Most recently shown first, with `id` moved to the front. */
export const touchRecent = (recent: readonly string[], id: string): string[] => [id, ...recent.filter((one) => one !== id)]

/** Where a click on a board opens it: in place, in a tab behind this one, or beside it in a split. */
export type OpenMode = 'here' | 'behind' | 'beside'

/** ⌥ opens beside, as oritask's "open beside"; ⌘, Ctrl or the middle button behind, as in a browser. */
export const openModeOf = (click: { altKey: boolean; metaKey: boolean; ctrlKey: boolean; button: number }): OpenMode =>
	click.altKey ? 'beside' : click.metaKey || click.ctrlKey || click.button === 1 ? 'behind' : 'here'
