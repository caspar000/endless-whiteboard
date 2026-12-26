/**
 * How a list's items are written down, whichever list it is: a large one the server keeps
 * (`apps/server/src/lists.ts`), a hundred thousand things or more, or one someone made (`own.ts`). The
 * vault keeps only which list it is and how it is filtered (`model.ts`).
 *
 * A list describes itself: what its items are called, the fields to filter by, its pictures. So the app
 * has no code about any one list, and adding another is a file on the server.
 *
 * No imports here: the server reads this file without the rest of the package.
 */

export const LISTS_API = '/api/lists'
/** The file with every row, beside one for each option of the first field. */
export const WHOLE = 'all'
/** Fewer votes than this say little, so a score resting on them isn't used. */
export const MIN_VOTES = 5

/** How a list's items are spoken of and drawn. The kit's `SourceKind`, without its tag. */
export interface ListKind {
	noun: string
	one: string
	creator: string
	shape: 'square' | 'poster' | 'book'
}

/** A list the server has to offer. `GET /api/lists` answers with these. */
export interface ListInfo {
	/** Lasting: lists in vaults name it. */
	id: string
	name: string
	/** One line for a picker: what it is and where it comes from. */
	about: string
	kind: ListKind
}

export interface ListOption {
	name: string
	/** The heading it is shown under, when a field has many options. */
	group?: string
	count: number
	/** The score its best quarter reaches, or 0 when too few of its items are scored. The first field's options only. */
	best?: number
}

/** Something each item is one or several of: a platform, some genres. */
export interface ListField {
	id: string
	/** "Platform", and "platforms" for a count of them. */
	label: string
	noun: string
	options: ListOption[]
}

/**
 * What a list shows of its items. Options are kept by name, which outlasts a list being renewed.
 * An item has to pass every part of it.
 */
export interface ListFilter {
	/** By field id: an item needs one of these. */
	only: Record<string, string[]>
	/** By field id: an item has none of these. */
	without: Record<string, string[]>
	/** Years, both included. An item of unknown year is left out once either is set. */
	from?: number
	to?: number
	/** At least this score, 0 to 100; or the best quarter of its first field; or hardly scored at all. */
	score?: number | 'best' | 'few'
	/** Which picture to show, by its kind's id. The first kind when left out. */
	picture?: string
	/** `true` draws every item alike. Otherwise a draw picks one of the first field's options, then an item of it. */
	flat?: boolean
}

export const NO_FILTER: ListFilter = { only: {}, without: {} }

export interface ListPictures {
	/** What a row's picture names are put after to make an address. */
	base: string
	/** In the order rows give them. `small` ones load fast enough for a shuffle to flip through. */
	kinds: Array<{ id: string; label: string; small?: boolean }>
}

export interface ListIndex {
	version: string
	count: number
	/** The first field divides the list: there is a file for each of its options, and a draw is spread over them. */
	fields: ListField[]
	pictures: ListPictures
	/** An item's page, with `{id}` where its id goes, or '' when rows have their own. */
	page: string
	/** The filter it starts with. */
	start: ListFilter
}

/** What `GET /api/lists/<id>` answers. */
export type ListState =
	| ({ state: 'ready' } & ListIndex)
	/** Being fetched for the first time. */
	| { state: 'preparing' }
	| { state: 'failed'; message: string }

/** One item, as a row rather than an object, since a file holds so many. A file is an array of these, by title. */
export type ListRow = [
	id: number,
	title: string,
	creator: string,
	/** 0 when unknown. */
	year: number,
	/** 0 to 100. */
	score: number,
	votes: number,
	/** One for each of the list's picture kinds, or ''. */
	pictures: string[],
	/** One for each field: the option it is, or the ones, by their place in the field's options. */
	values: Array<number | number[]>,
	/** Its own page, when `ListIndex.page` can't say it. */
	url?: string,
]
