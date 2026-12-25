import { MIN_VOTES, type GamePlatform, type GameRow } from './format'

/**
 * What a card draws from: every game there is, narrowed. Written into the choice's id, as
 * `all?p=sony-playstation&from=1994&to=1999`, so a card keeps its filters with its source and undo puts
 * the last ones back.
 */

/** Every game, unfiltered: what stamps and picks are kept under, whatever the filters. */
export const ALL_GAMES = 'all'

export const RATINGS = [
	{ id: '', label: 'Any rating' },
	{ id: '60', label: '60% or more' },
	{ id: '70', label: '70% or more' },
	{ id: '80', label: '80% or more' },
	{ id: 'best', label: 'Best quarter of its platform' },
	{ id: 'few', label: 'Hardly anyone has rated it' },
] as const
export type Rating = (typeof RATINGS)[number]['id']

/** Genres that are rarely a game to explore, left out unless asked for. */
export const SKIPPED_GENRES: readonly string[] = ['Sports', 'Board Game', 'Casino', 'Quiz', 'Education', 'Compilation']

export interface GameFilter {
	/** Platform slugs. None is every platform. */
	platforms: string[]
	/** 0 for no limit. A game of unknown year is left out once either is set. */
	from: number
	to: number
	/** A game needs one of them. None is any genre. */
	genres: string[]
	rating: Rating
	/** Leaves out `SKIPPED_GENRES`, except those picked in `genres`. */
	skip: boolean
	homebrew: boolean
	/** What the window shows: a gameplay screenshot, or the box. Either stands in when a game lacks the other. */
	picture: 'screenshot' | 'box'
}

export const NO_FILTER: GameFilter = { platforms: [], from: 0, to: 0, genres: [], rating: '', skip: true, homebrew: true, picture: 'screenshot' }

/** The choice id a filter is kept as. Only what differs from `NO_FILTER` is written. */
export function choiceOf(filter: GameFilter): string {
	const q = new URLSearchParams()
	if (filter.platforms.length) q.set('p', [...filter.platforms].sort().join(','))
	if (filter.from) q.set('from', String(filter.from))
	if (filter.to) q.set('to', String(filter.to))
	if (filter.genres.length) q.set('g', [...filter.genres].sort().join(','))
	if (filter.rating) q.set('r', filter.rating)
	if (!filter.skip) q.set('skip', '0')
	if (!filter.homebrew) q.set('homebrew', '0')
	if (filter.picture === 'box') q.set('pic', 'box')
	const query = q.toString()
	return query ? `${ALL_GAMES}?${query}` : ALL_GAMES
}

const year = (text: string | null): number => (text && /^\d{4}$/.test(text) ? Number(text) : 0)
const list = (text: string | null): string[] => (text ? text.split(',').filter(Boolean) : [])

/** The filter a choice id names, or null for an id that isn't one of ours. */
export function filterOf(choiceId: string): GameFilter | null {
	const at = choiceId.indexOf('?')
	if ((at < 0 ? choiceId : choiceId.slice(0, at)) !== ALL_GAMES) return null
	const q = new URLSearchParams(at < 0 ? '' : choiceId.slice(at + 1))
	return {
		platforms: list(q.get('p')),
		from: year(q.get('from')),
		to: year(q.get('to')),
		genres: list(q.get('g')),
		rating: RATINGS.find((r) => r.id === q.get('r'))?.id ?? '',
		skip: q.get('skip') !== '0',
		homebrew: q.get('homebrew') !== '0',
		picture: q.get('pic') === 'box' ? 'box' : 'screenshot',
	}
}

/** What a card's header says it draws from: "Sony Playstation, 1994 to 1999". */
export function describe(filter: GameFilter, platforms: readonly GamePlatform[]): string {
	const names = filter.platforms.map((slug) => platforms.find((p) => p.slug === slug)?.name ?? slug)
	const where = names.length === 0 ? 'All games' : names.length <= 2 ? names.join(' and ') : `${names.length} platforms`
	const when = filter.from && filter.to ? (filter.from === filter.to ? `${filter.from}` : `${filter.from} to ${filter.to}`) : filter.from ? `from ${filter.from}` : filter.to ? `up to ${filter.to}` : ''
	return [where, when, filter.genres.length === 1 ? filter.genres[0] : ''].filter(Boolean).join(', ')
}

/** A test of one platform's games. `genres` are the index's, which rows name by number. */
export function matcher(filter: GameFilter, platform: Pick<GamePlatform, 'best'>, genres: readonly string[]): (row: GameRow) => boolean {
	const wanted = new Set(filter.genres.map((g) => genres.indexOf(g)))
	const skipped = new Set(filter.skip ? SKIPPED_GENRES.filter((g) => !filter.genres.includes(g)).map((g) => genres.indexOf(g)) : [])
	const least = filter.rating === 'best' ? platform.best : filter.rating && filter.rating !== 'few' ? Number(filter.rating) / 20 : 0
	return ([, , made, , of, rating, votes, , , homebrew]) => {
		if ((filter.from || filter.to) && (!made || made < filter.from || (filter.to && made > filter.to))) return false
		if (homebrew && !filter.homebrew) return false
		if (wanted.size && !of.some((g) => wanted.has(g))) return false
		if (skipped.size && of.some((g) => skipped.has(g))) return false
		if (filter.rating === 'few') return votes < MIN_VOTES
		if (filter.rating) return least > 0 && votes >= MIN_VOTES && rating >= least
		return true
	}
}
