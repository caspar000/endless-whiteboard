import { MIN_VOTES, WHOLE, type ListField, type ListFilter, type ListIndex, type ListRow } from './format'

/** The scores a filter can ask for. "Best" compares an item with others of its first field. */
export const SCORES = [60, 70, 80] as const

/** An option's part in a filter: not in it, one of those wanted, or left out. */
export type Part = 'any' | 'only' | 'without'

export function partOf(filter: ListFilter, field: string, option: string): Part {
	return filter.only[field]?.includes(option) ? 'only' : filter.without[field]?.includes(option) ? 'without' : 'any'
}

/** The filter with an option given another part. A field with nothing chosen is left out of what is stored. */
export function withPart(filter: ListFilter, field: string, option: string, part: Part): ListFilter {
	const change = (of: Record<string, string[]>, add: boolean) => {
		const { [field]: had = [], ...rest } = of
		const now = [...had.filter((name) => name !== option), ...(add ? [option] : [])]
		return now.length ? { ...rest, [field]: now } : rest
	}
	return { ...filter, only: change(filter.only, part === 'only'), without: change(filter.without, part === 'without') }
}

/** The filter with nothing chosen for one field. */
export function withoutField(filter: ListFilter, field: string): ListFilter {
	const { [field]: _only, ...only } = filter.only
	const { [field]: _without, ...without } = filter.without
	return { ...filter, only, without }
}

/** What a click on an option does: only these, then not these, then either. */
export const NEXT_PART: Record<Part, Part> = { any: 'only', only: 'without', without: 'any' }

const places = (field: ListField, names: readonly string[] | undefined): Set<number> => new Set((names ?? []).map((name) => field.options.findIndex((o) => o.name === name)).filter((at) => at >= 0))

/** The files that hold everything a filter can show: those of the first field's options it names, or the whole. */
export function filesFor(filter: ListFilter, index: ListIndex): string[] {
	const first = index.fields[0]
	return first && filter.only[first.id]?.length ? [...places(first, filter.only[first.id])].map(String) : [WHOLE]
}

const has = (value: number | number[] | undefined, wanted: ReadonlySet<number>): boolean => (typeof value === 'number' ? wanted.has(value) : !!value?.some((at) => wanted.has(at)))

/** A test for rows of a list. */
export function matcher(filter: ListFilter, index: ListIndex): (row: ListRow) => boolean {
	const only: Array<[number, Set<number>]> = []
	const without: Array<[number, Set<number>]> = []
	index.fields.forEach((field, f) => {
		if (filter.only[field.id]?.length) only.push([f, places(field, filter.only[field.id])])
		if (filter.without[field.id]?.length) without.push([f, places(field, filter.without[field.id])])
	})
	const { from = 0, to = 0, score } = filter
	const best = index.fields[0]?.options.map((o) => o.best ?? 0) ?? []
	return ([, , , year, scored, votes, , values]) => {
		if ((from || to) && (!year || year < from || (to && year > to))) return false
		for (const [f, wanted] of only) if (!has(values[f], wanted)) return false
		for (const [f, out] of without) if (has(values[f], out)) return false
		if (score === undefined) return true
		if (score === 'few') return votes < MIN_VOTES
		if (votes < MIN_VOTES) return false
		if (score !== 'best') return scored >= score
		const of = values[0]
		const least = best[typeof of === 'number' ? of : (of?.[0] ?? -1)] ?? 0
		return least > 0 && scored >= least
	}
}

/** What a filter shows, in a few words: "Sony Playstation, 1994 to 1999". '' when it shows everything. */
export function describe(filter: ListFilter, index: ListIndex): string {
	const { from, to, score } = filter
	const some = (of: Record<string, string[]>) =>
		index.fields.flatMap((field) => {
			const names = of[field.id] ?? []
			return names.length > 2 ? [`${names.length} ${field.noun}`] : names.length ? [names.join(' and ')] : []
		})
	return [
		...some(filter.only),
		from && to ? (from === to ? `${from}` : `${from} to ${to}`) : from ? `from ${from}` : to ? `up to ${to}` : '',
		score === 'best' ? 'the best rated' : score === 'few' ? 'hardly rated' : score ? `${score}% or more` : '',
		...some(filter.without).map((names) => `${names} left out`),
	]
		.filter(Boolean)
		.join(', ')
}
