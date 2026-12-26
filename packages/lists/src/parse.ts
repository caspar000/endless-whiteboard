import { parseTypedItem } from '@lifeboard/node-kit'
import type { KindId } from './model'
import { webAddress, type OwnItem } from './own'

/**
 * Text someone pastes or drops, as a list's items: a CSV with a heading row (Letterboxd, IMDb, Goodreads
 * and spreadsheets export those), rows copied out of a spreadsheet, or plain lines, `Title — Creator —
 * Year`.
 *
 * A column is recognised by its heading. One that isn't becomes something to filter by when it says a
 * few things many times over, as a genre or a country does.
 */
export interface Parsed {
	items: OwnItem[]
	/** What the headings say they are, when they do. */
	kind: KindId | null
}

/** Headings, folded, by what the column is. The first that is there wins, so the more exact come first. */
const COLUMNS = {
	title: ['title', 'name', 'film', 'movie', 'book', 'album', 'game', 'work'],
	creator: ['creator', 'director', 'directors', 'directed by', 'author', 'authors', 'artist', 'artists', 'artist name', 'developer', 'developers', 'by'],
	year: ['year', 'original publication year', 'release year', 'year published', 'released', 'release date', 'published'],
	score: ['score', 'average rating', 'imdb rating', 'rating', 'your rating', 'my rating'],
	cover: ['cover', 'cover url', 'poster', 'poster url', 'image', 'image url', 'picture', 'thumbnail'],
	url: ['url', 'link', 'uri', 'letterboxd uri'],
} as const
type Column = keyof typeof COLUMNS

/** What a heading gives away about the list. */
const KIND_HEADINGS: Array<[KindId, RegExp]> = [
	['films', /^(director|directors|directed by|film|movie|letterboxd uri|imdb rating)$/],
	['books', /^(author|authors|book|isbn|isbn13)$/],
	['albums', /^(artist|artists|artist name|album)$/],
	['games', /^(developer|developers|game|platform|platforms)$/],
]

/** Columns whose cells hold several things: "Drama, War". */
const SEVERAL = /^(genres?|tags?|platforms?|styles?|countr(y|ies)|languages?|shelves|bookshelves|categor(y|ies)|moods?)$/
/** How many different things a column can say and still be something to filter by. */
const MAX_OPTIONS = 300
const MAX_FIELDS = 6

const fold = (heading: string) => heading.trim().toLowerCase().replace(/[_\s]+/g, ' ')

/** The rows of delimited text. A quoted cell may hold the delimiter, line breaks and, doubled, quotes. */
export function rowsOf(text: string, delimiter: string): string[][] {
	const rows: string[][] = []
	let row: string[] = []
	let cell = ''
	let quoted = false
	const endRow = () => {
		row.push(cell.trim())
		if (row.some(Boolean)) rows.push(row)
		row = []
		cell = ''
	}
	for (let i = 0; i < text.length; i++) {
		const c = text[i]!
		if (quoted) {
			if (c !== '"') cell += c
			else if (text[i + 1] === '"') cell += text[++i]
			else quoted = false
		} else if (c === '"' && !cell.trim()) {
			quoted = true
			cell = ''
		} else if (c === delimiter) {
			row.push(cell.trim())
			cell = ''
		} else if (c === '\n') endRow()
		else if (c !== '\r') cell += c
	}
	endRow()
	return rows
}

const yearIn = (cell: string): number => Number(/(?:^|\D)(\d{4})(?:\D|$)/.exec(cell)?.[1] ?? 0)
/** A number written as people write them: "4.5", "4,5", "87%". `NaN` for anything else. */
const numberIn = (cell: string): number => (/^\d+([.,]\d+)?\s*%?$/.test(cell) ? Number(cell.replace(',', '.').replace(/\s*%$/, '')) : NaN)

/** A table with a heading row, or `null` when its first row isn't one. */
function table(rows: readonly string[][]): Parsed | null {
	const headings = rows[0]?.map(fold) ?? []
	const at = Object.fromEntries(
		Object.entries(COLUMNS).map(([column, names]) => [column, (names as readonly string[]).map((name) => headings.indexOf(name)).find((i) => i >= 0) ?? -1])
	) as Record<Column, number>
	if (at.title < 0 || headings.length < 2) return null
	const body = rows.slice(1).filter((row) => row[at.title])

	// Scores are out of five, ten or a hundred: whichever the highest fits.
	const scores = body.map((row) => numberIn(row[at.score] ?? ''))
	const highest = scores.reduce((most, score) => (score > most ? score : most), 0)
	const times = highest <= 5 ? 20 : highest <= 10 ? 10 : 1

	const taken = new Set(Object.values(at))
	const names = Object.values(COLUMNS).flat() as string[]
	const fields = headings.flatMap((heading, column) => {
		if (!heading || taken.has(column) || names.includes(heading) || /\b(date|id|isbn|isbn13|const|position)\b/.test(heading)) return []
		const cells = body.map((row) => row[column] ?? '')
		const filled = cells.filter(Boolean)
		const split = (cell: string) => [...new Set((SEVERAL.test(heading) ? cell.split(/[,;|]/) : [cell]).map((name) => name.trim()).filter(Boolean))]
		const options = new Set(filled.flatMap(split))
		const said = options.size > 1 && options.size <= MAX_OPTIONS && (SEVERAL.test(heading) || options.size <= filled.length / 2)
		if (!said || filled.filter((cell) => !Number.isNaN(numberIn(cell))).length > filled.length / 2) return []
		return [{ label: rows[0]![column]!.trim(), valuesOf: (row: string[]) => split(row[column] ?? '') }]
	})
	const kept = fields.slice(0, MAX_FIELDS)

	return {
		kind: KIND_HEADINGS.find(([, heading]) => headings.some((h) => heading.test(h)))?.[0] ?? null,
		items: body.map((row, i) => {
			const cell = (column: Column) => (at[column] < 0 ? '' : (row[at[column]] ?? ''))
			const year = yearIn(cell('year'))
			const score = scores[i]!
			const [cover, url] = [webAddress(cell('cover')), webAddress(cell('url'))]
			return {
				title: cell('title'),
				...(cell('creator') ? { creator: cell('creator') } : {}),
				...(year ? { year } : {}),
				// Goodreads writes 0 for a book you haven't rated.
				...(score > 0 && score <= 100 ? { score: score * times } : {}),
				...(cover ? { cover } : {}),
				...(url ? { url } : {}),
				...(kept.length ? { fields: Object.fromEntries(kept.map((field) => [field.label, field.valuesOf(row)] as const).filter(([, values]) => values.length)) } : {}),
			}
		}),
	}
}

const typed = (line: string): OwnItem[] => {
	const item = parseTypedItem(line)
	return item ? [{ title: item.title, ...(item.creator ? { creator: item.creator } : {}), ...(Number(item.year) ? { year: Number(item.year) } : {}) }] : []
}

/** The delimiter the first line uses most, or none. */
function delimiterOf(text: string): string | null {
	const first = text.slice(0, text.search(/\n|$/))
	const [best] = ['\t', ',', ';'].map((d) => ({ d, count: first.split(d).length - 1 })).sort((a, b) => b.count - a.count)
	return best!.count ? best!.d : null
}

/** What a pasted text holds. */
export function parseText(raw: string): Parsed {
	const text = raw.replace(/^\uFEFF/, '').trim()
	const delimiter = delimiterOf(text)
	const read = delimiter ? table(rowsOf(text, delimiter)) : null
	// Without a heading row, commas are as likely part of a title as between columns.
	return read ?? { kind: null, items: text.split(/\r?\n/).flatMap(typed) }
}

/** What a CSV or TSV file holds: without a heading row, its columns are a title, a creator and a year. */
export function parseFile(raw: string): Parsed {
	const text = raw.replace(/^\uFEFF/, '').trim()
	const rows = rowsOf(text, delimiterOf(text) ?? ',')
	return table(rows) ?? { kind: null, items: rows.flatMap(([title = '', second = '', third = '']) => {
			if (!title) return []
			const alone = /^\d{4}$/.test(second) && !third
			const year = yearIn(alone ? second : third)
			return [{ title, ...(second && !alone ? { creator: second } : {}), ...(year ? { year } : {}) }]
		}) }
}
