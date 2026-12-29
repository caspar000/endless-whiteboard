/** Characters of a list given to an agent at once. Claude Code puts an answer over 50,000 in a file the in-app agent can't open. */
const MOST = 40_000

/** How long it is written out over lines, a few levels deep, which is how the MCP server and older Mac apps send it. */
const sizeOf = (value: unknown): number => {
	const lines = JSON.stringify(value, null, 2).split('\n')
	return lines.reduce((sum, line) => sum + line.length + 9, 0)
}

/** The part of a list, from `from` on, that fits in one answer, and where the next one begins. */
export function pageOf<T>(all: readonly T[], from = 0, most = MOST): { shown: T[]; next?: number } {
	const start = Math.max(0, Math.floor(from))
	let end = start
	for (let size = 0; end < all.length; end++) {
		size += sizeOf(all[end])
		if (size > most && end > start) break
	}
	return { shown: all.slice(start, end), ...(end < all.length ? { next: end } : {}) }
}
