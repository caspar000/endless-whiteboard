/** Characters of a list given to an agent at once. An agent may put a longer answer in a file it can't open. */
const MOST = 40_000

/** The part of a list, from `from` on, that fits in one answer, and where the next one begins. */
export function pageOf<T>(all: readonly T[], from = 0, most = MOST): { shown: T[]; next?: number } {
	const start = Math.max(0, Math.floor(from))
	let end = start
	for (let size = 0; end < all.length; end++) {
		size += JSON.stringify(all[end]).length + 1
		if (size > most && end > start) break
	}
	return { shown: all.slice(start, end), ...(end < all.length ? { next: end } : {}) }
}
