import { useEffect, useState } from 'react'
import type { BoardMeta } from '../boards/boardIndex'
import { dropUnknownBoards, parseTabs, type TabsState } from './tabsModel'

/**
 * The tab strip's tabs (`tabsModel.ts`).
 *
 * Kept twice. `sessionStorage` is this window's, so a reload brings back its own tabs even with another
 * window open. `localStorage` holds whichever window changed its tabs last, and a new visit (the app
 * closed and opened again, where `sessionStorage` starts empty) starts from it. Board *data* never lives
 * here, only ids; the strip resolves names against the live index so renames show up immediately.
 */
const TABS_KEY = 'lifeboard:openTabs'
/** The address last shown, for a new visit to open on (`restoreLastPlace`). */
const PLACE_KEY = 'lifeboard:lastPlace'

/** The daily page's entry in the phone's board pill, which lists board ids and this. */
export const DAILY_TAB = 'daily'

function readTabs(): TabsState {
	try {
		return parseTabs(sessionStorage.getItem(TABS_KEY) ?? localStorage.getItem(TABS_KEY))
	} catch {
		return parseTabs(null)
	}
}

/**
 * Opens a new visit where the last one left off: on the app's bare address (`/`, as the installed app
 * starts), the page last shown. A reload, or a link to somewhere in particular, keeps its address.
 * Then remembers every address shown from here on. Called once, before the first render reads the hash.
 */
export function restoreLastPlace(): void {
	try {
		const newVisit = sessionStorage.getItem(TABS_KEY) === null
		const bare = ['', '#', '#/'].includes(window.location.hash)
		const saved = localStorage.getItem(PLACE_KEY)
		if (newVisit && bare && saved?.startsWith('#/')) window.history.replaceState(null, '', saved)
	} catch {
		// Storage can be off (private mode); the app then opens on All Boards, as it always did.
	}
	const remember = () => {
		try {
			// Not the first-run demo's `?demo=1`: it seeds the board once and must never run again.
			localStorage.setItem(PLACE_KEY, window.location.hash.replace(/\?demo=1$/, '') || '#/')
		} catch {
			// Losing the place is fine.
		}
	}
	remember()
	window.addEventListener('hashchange', remember)
}

export function useTabs(boards: BoardMeta[], boardsLoading: boolean) {
	const [state, setState] = useState<TabsState>(readTabs)

	useEffect(() => {
		try {
			const saved = JSON.stringify(state)
			sessionStorage.setItem(TABS_KEY, saved)
			localStorage.setItem(TABS_KEY, saved)
		} catch {
			// Private-mode Safari can throw on write; losing tab restoration is fine.
		}
	}, [state])

	// Drop tabs for boards that no longer exist — but only once the index has actually loaded,
	// otherwise the initial empty list would wipe every restored tab on startup.
	useEffect(() => {
		if (boardsLoading) return
		const known = new Set(boards.map((b) => b.id))
		setState((current) => dropUnknownBoards(current, known))
	}, [boards, boardsLoading])

	return [state, setState] as const
}
