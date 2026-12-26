/**
 * Citations as a syllabus writes them, in the words of an item's title: `The break (Card College 1, ch. 1,
 * p. 28)`. Pure, so what counts as one is tested without a vault.
 */
export interface Citation {
	/** What is there, without the citation: `The break`. */
	what: string
	/** The book, as it is named there: `Card College 1`. */
	name: string
	chapter: string
	/** Printed pages, 0 for none given. */
	from: number
	to: number
}

const CHAPTER = /\bch(?:apters?|aps?\.?|s?\.)?\s*([0-9]+[a-z]?|[ivxlc]+)\b/i
const PAGES = /\b(?:pp?\.|pages?)\s*(\d+)(?:\s*[-–—]\s*(\d+))?/i
/** A place in a book, before anyone has made sense of the rest. */
const PLACE = /\b(?:ch\.|chapters?\s|pp?\.|pages?\s)\s*\d/i

export function parseCitation(title: string): Citation | null {
	const inBrackets = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(title)
	const [what, where] = inBrackets && PLACE.test(inBrackets[2]!) ? [inBrackets[1]!, inBrackets[2]!] : ['', title.replace(/^\s*book\s*:\s*/i, '')]
	const chapter = CHAPTER.exec(where)
	const pages = PAGES.exec(where)
	const at = Math.min(chapter?.index ?? Infinity, pages?.index ?? Infinity)
	if (at === Infinity) return null
	const name = where.slice(0, at).replace(/[\s,;:]+$/, '').trim()
	if (!name) return null
	const from = Number(pages?.[1] ?? 0)
	return { what: what.trim(), name, chapter: chapter?.[1] ?? '', from, to: Math.max(from, Number(pages?.[2] ?? 0)) }
}

/** Whether a title seems to say where in a book, for one that `parseCitation` can't read. */
export const looksCited = (title: string): boolean => PLACE.test(title)

/** A book's name for comparing: case, dots and spaces don't matter, and `Volume 1`, `Vol. 1` and `1` are the same. */
export const sameName = (name: string): string =>
	name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.replace(/\bvol(?:ume)? ?(?=\d)/g, '')
		.trim()

/** The most pages shown for a citation that gives only its first. */
const LONGEST = 12
/** Shown past the last page cited in a book. */
const AFTER_LAST = 3

/**
 * The last page of a citation that names only its first: the page the next one starts on, since what it
 * cites may end on it.
 */
export function endOf(from: number, cited: readonly number[]): number {
	const next = Math.min(...cited.filter((page) => page > from))
	return Number.isFinite(next) ? Math.min(next, from + LONGEST) : from + AFTER_LAST
}

export const sayPages = (from: number, to: number): string => (!from ? '' : to > from ? `p. ${from}–${to}` : `p. ${from}`)
