import { foldText } from '@lifeboard/node-kit'
import { MIN_VOTES, NO_FILTER, type ListIndex, type ListRow } from './format'

/**
 * The items of a list someone made, as its file holds them, and the same index and rows made of them as
 * the server gives for its lists. So a list pasted in is filtered, searched and drawn from by the same
 * code as one of a hundred thousand.
 */
export interface OwnItem {
	title: string
	creator?: string
	year?: number
	/** 0 to 100. */
	score?: number
	cover?: string
	url?: string
	/** What it can be filtered by, under the name its column had: `{ Genres: ['Drama', 'War'] }`. */
	fields?: Record<string, string[]>
}

/**
 * An item's id, made of what it is: added again, or in the same file imported next year, it has the same
 * one, so what was stamped or ranked is found again. 53 bits (cyrb53), which 100,000 items share with
 * odds of one in a million.
 */
export function idOf({ title, creator = '', year = 0 }: OwnItem): number {
	// A title of nothing but signs (the band !!!) is told from others by them.
	const text = `${foldText(title) || title}\t${foldText(creator) || creator}\t${year}`
	let a = 0xdeadbeef
	let b = 0x41c6ce57
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i)
		a = Math.imul(a ^ c, 2654435761)
		b = Math.imul(b ^ c, 1597334677)
	}
	a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
	b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
	return 4294967296 * (2097151 & b) + (a >>> 0)
}

/** The items with more after them, those already there left out. */
export function withItems(items: readonly OwnItem[], more: readonly OwnItem[]): OwnItem[] {
	const all = new Map(items.map((item) => [idOf(item), item]))
	for (const item of more) if (!all.has(idOf(item))) all.set(idOf(item), item)
	return [...all.values()]
}

/** Items as the server would give them: an index, and a row for each, in the order they were given. */
export function listOf(items: readonly OwnItem[]): { index: ListIndex; rows: ListRow[] } {
	const labels = [...new Set(items.flatMap((item) => Object.keys(item.fields ?? {})))]
	const places = labels.map(() => new Map<string, number>())
	const counts = labels.map((): number[] => [])
	const rows = items.map((item): ListRow => {
		const values = labels.map((label, f) =>
			(item.fields?.[label] ?? []).map((name) => {
				const at = places[f]!.get(name) ?? places[f]!.size
				places[f]!.set(name, at)
				counts[f]![at] = (counts[f]![at] ?? 0) + 1
				return at
			})
		)
		const scored = item.score !== undefined
		return [idOf(item), item.title, item.creator ?? '', item.year ?? 0, item.score ?? 0, scored ? MIN_VOTES : 0, [item.cover ?? ''], values, item.url ?? '']
	})
	return {
		rows,
		index: {
			version: '',
			count: rows.length,
			fields: labels.map((label, f) => ({
				id: label,
				label,
				noun: label.toLowerCase(),
				options: [...places[f]!.keys()].map((name, at) => ({ name, count: counts[f]![at]! })),
			})),
			pictures: { base: '', kinds: [{ id: 'cover', label: 'Cover' }] },
			page: '',
			start: { ...NO_FILTER, flat: true },
		},
	}
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** A web address, or nothing: a file from anywhere may name others (`javascript:`). */
export const webAddress = (v: unknown): string => (/^https?:\/\//i.test(text(v)) ? text(v) : '')

/** The items in a stored file, checked, each once. */
export function readItems(raw: unknown): OwnItem[] {
	const items = isObject(raw) && Array.isArray(raw.items) ? raw.items : []
	return withItems(
		[],
		items.flatMap((item): OwnItem[] => {
			if (!isObject(item) || !text(item.title)) return []
			const { year, score } = item
			const [cover, url] = [webAddress(item.cover), webAddress(item.url)]
			const fields = isObject(item.fields)
				? Object.fromEntries(Object.entries(item.fields).flatMap(([label, names]) => (Array.isArray(names) ? [[label, names.filter((n): n is string => typeof n === 'string')]] : [])))
				: null
			return [
				{
					title: text(item.title),
					...(text(item.creator) ? { creator: text(item.creator) } : {}),
					...(typeof year === 'number' ? { year } : {}),
					...(typeof score === 'number' ? { score } : {}),
					...(cover ? { cover } : {}),
					...(url ? { url } : {}),
					...(fields ? { fields } : {}),
				},
			]
		})
	)
}

export const writeItems = (items: readonly OwnItem[]): Blob => new Blob([JSON.stringify({ v: 1, items })], { type: 'application/json' })
