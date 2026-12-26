import type { ListFilter, ListKind } from './format'

/**
 * A list in the vault: what it is called, where its items are, and how it is filtered. The items are
 * never in the record, so a list of a hundred thousand costs the vault a line. They are in one of two
 * places: a list the server keeps (`launchbox-games`), or a file of the list's own in the app's blob
 * store (`file:<sha256>`, `own.ts`).
 *
 * Two lists can have their items from the same place under different filters, which is all that saving
 * a filtered version is.
 */
export interface SavedList {
	/** Lasting: cards and source keys name it. */
	listId: string
	name: string
	kind: ListKind
	from: string
	/** Left out until someone changes it: the filter the items' own index starts with. */
	filter?: ListFilter
}

/** What a list you make can hold, as its card offers it. */
export const KINDS = {
	items: { noun: 'items', one: 'item', creator: 'Creator', shape: 'square' },
	films: { noun: 'films', one: 'film', creator: 'Director', shape: 'poster' },
	books: { noun: 'books', one: 'book', creator: 'Author', shape: 'book' },
	albums: { noun: 'albums', one: 'album', creator: 'Artist', shape: 'square' },
	games: { noun: 'games', one: 'game', creator: 'Developer', shape: 'poster' },
} as const satisfies Record<string, ListKind>
export type KindId = keyof typeof KINDS

const FILE = 'file:'

/** The hash of the file a list's own items are in, or `null` for one the server keeps. */
export const fileOf = (from: string): string | null => (from.startsWith(FILE) ? from.slice(FILE.length) : null)
/** Where the items are when they are in this stored file (`asset:<sha256>`). */
export const inFile = (src: string): string => `${FILE}${src.replace(/^asset:/, '')}`

export function randomId(): string {
	const out = new Uint32Array(2)
	crypto.getRandomValues(out)
	return Array.from(out, (n) => n.toString(36)).join('')
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

const names = (v: unknown): Record<string, string[]> =>
	isObject(v) ? Object.fromEntries(Object.entries(v).flatMap(([field, of]) => (Array.isArray(of) ? [[field, of.filter((n): n is string => typeof n === 'string')]] : []))) : {}

function readFilter(raw: unknown): ListFilter | null {
	if (!isObject(raw)) return null
	const { from, to, score, picture, flat } = raw
	return {
		only: names(raw.only),
		without: names(raw.without),
		...(typeof from === 'number' ? { from } : {}),
		...(typeof to === 'number' ? { to } : {}),
		...(typeof score === 'number' || score === 'best' || score === 'few' ? { score } : {}),
		...(str(picture) ? { picture: str(picture) } : {}),
		...(flat === true ? { flat } : {}),
	}
}

/** A stored list, checked: one that can't be read is dropped rather than trusted. */
export function readList(raw: Record<string, unknown>): SavedList | null {
	const { listId, from, kind } = raw
	if (!str(listId) || !str(from) || !isObject(kind)) return null
	const filter = readFilter(raw.filter)
	const shape = kind.shape === 'poster' || kind.shape === 'book' ? kind.shape : 'square'
	return {
		listId: str(listId),
		name: str(raw.name) || 'A list',
		kind: { noun: str(kind.noun) || 'items', one: str(kind.one) || 'item', creator: str(kind.creator) || 'Creator', shape },
		from: str(from),
		...(filter ? { filter } : {}),
	}
}
