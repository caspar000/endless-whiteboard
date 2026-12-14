import { replaceLayoutLibrary } from '@lifeboard/node-kit'

/**
 * The old vault-wide list of saved card layouts. Saved layouts belong to a board now (node-kit's
 * layoutLibrary.ts); this list is only read, so a board opened for the first time since can take the
 * entries its cards still carry. localStorage is the cache, the server vault the truth once it answers.
 */
const LAYOUTS_KEY = 'lifeboard:cardLayouts'

/** Loads the cached list. Called from the composition root. */
export function loadCardLayouts(): void {
	try {
		const raw = localStorage.getItem(LAYOUTS_KEY)
		if (raw) replaceLayoutLibrary(JSON.parse(raw))
	} catch {
		// A malformed cache, or no DOM (vitest imports the composition root): start empty.
	}
}

export function applyRemoteCardLayouts(remote: unknown): void {
	if (remote === undefined) return
	replaceLayoutLibrary(remote)
	try {
		localStorage.setItem(LAYOUTS_KEY, JSON.stringify(remote))
	} catch {
		// Private-mode Safari can throw on write; losing the cache across reloads is fine.
	}
}
