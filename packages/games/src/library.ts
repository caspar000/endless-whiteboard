import { atom } from '@lifeboard/canvas'
import { getNetworkBridge, type SourceEntry } from '@lifeboard/node-kit'
import { filterOf, matcher, type GameFilter } from './filter'
import { ALL_PLATFORMS, GAMES_API, MIN_VOTES, type GameRow, type GamesFile, type GamesIndex } from './format'

/**
 * The games this tab has read from the server: the index once, then a platform's file the first time a
 * card draws from it, or the file of all of them for a card with no platform chosen.
 */

const PICTURES = 'https://images.launchbox-app.com/'
const PAGES = 'https://gamesdb.launchbox-app.com/games/details/'
/** How often to ask again while the server fetches the games for the first time, which takes a minute or so. */
const PREPARING_MS = 3000
/** How often to ask again after a failure. */
const RETRY_MS = 60_000

export type Status = GamesIndex | { state: 'loading' } | { state: 'no-server' } | { state: 'offline' }

const status = atom<Status>('lifeboard:games-status', { state: 'loading' })
/** Each platform's games, by slug. */
const loaded = atom<ReadonlyMap<string, readonly GameRow[]>>('lifeboard:games-loaded', new Map())
/** The files that couldn't be read, by name, until they can. */
const failed = atom<ReadonlySet<string>>('lifeboard:games-failed', new Set())
const reading = new Map<string, Promise<void>>()

export const getStatus = (): Status => status.get()

/** The file a filter's games are in: one for each platform it names, or the one that holds them all. */
function filesFor(filter: GameFilter): string[] {
	return filter.platforms.length ? filter.platforms : [ALL_PLATFORMS]
}

const isIndex = (data: unknown): data is GamesIndex => {
	const state = (data as { state?: unknown } | null)?.state
	return state === 'preparing' || state === 'failed' || (state === 'ready' && Array.isArray((data as { platforms?: unknown }).platforms))
}

async function readIndex(): Promise<void> {
	const answer = await getNetworkBridge()?.getServerJson?.(GAMES_API)
	if (!answer || (!answer.ok && answer.reason !== 'failed')) status.set({ state: 'no-server' })
	else status.set(answer.ok && isIndex(answer.data) ? answer.data : { state: 'offline' })
}

async function readFile(name: string): Promise<void> {
	const index = status.get()
	if (index.state !== 'ready') return
	const answer = await getNetworkBridge()?.getServerJson?.(`${GAMES_API}/${index.version}/${name}`)
	const next = new Set(failed.get())
	if (answer?.ok) {
		next.delete(name)
		loaded.set(new Map([...loaded.get(), ...Object.entries(answer.data as GamesFile)]))
	} else {
		next.add(name)
		// The server has renewed its lists since this tab read the index: read it again before the next try.
		if (answer && !answer.ok && answer.reason === 'missing') await once('', readIndex)
	}
	failed.set(next)
}

/** One read of a thing at a time, however many cards want it. */
function once(name: string, read: () => Promise<void>): Promise<void> {
	let running = reading.get(name)
	if (!running) {
		running = read().finally(() => reading.delete(name))
		reading.set(name, running)
	}
	return running
}

function isLoaded(name: string): boolean {
	const index = status.get()
	if (index.state !== 'ready') return false
	const have = loaded.get()
	// A platform that is gone from the index has no file to wait for.
	return name === ALL_PLATFORMS ? index.platforms.every((p) => have.has(p.slug)) : have.has(name) || !index.platforms.some((p) => p.slug === name)
}

/** Reads what a choice needs, and asks again while the server isn't ready. Returns the release. */
export function watchGames(choiceId: string): () => void {
	const filter = filterOf(choiceId)
	if (!filter) return () => {}
	let stopped = false
	let timer: ReturnType<typeof setTimeout> | undefined
	const run = async () => {
		if (status.get().state !== 'ready') await once('', readIndex)
		const state = status.get().state
		if (state === 'ready') await Promise.all(filesFor(filter).filter((name) => !isLoaded(name)).map((name) => once(name, () => readFile(name))))
		if (stopped || state === 'no-server') return
		if (state !== 'ready' || !filesFor(filter).every(isLoaded)) timer = setTimeout(() => void run(), state === 'preparing' ? PREPARING_MS : RETRY_MS)
	}
	void run()
	return () => {
		stopped = true
		clearTimeout(timer)
	}
}

/** Reads the index alone, for the filter form's lists. */
export function readPlatforms(): void {
	if (status.get().state === 'loading') void once('', readIndex)
}

/** Why a choice has nothing to show, in the card's window. */
export function emptyNote(choiceId: string): { title: string; hint: string } | null {
	const now = status.get()
	const filter = filterOf(choiceId)
	if (!filter) return null
	if (now.state === 'no-server') return { title: 'Games need the server', hint: 'This copy of Lifeboard runs without one, so it has no list of games.' }
	if (now.state === 'preparing') return { title: 'Fetching every game', hint: 'The server is doing this for the first time. It takes a minute or two.' }
	if (now.state === 'failed') return { title: 'No games yet', hint: `${now.message} It will be tried again in a few minutes.` }
	if (now.state === 'offline') return { title: 'Couldn’t reach the server', hint: 'It will be tried again in a minute.' }
	const files = filesFor(filter)
	if (now.state === 'ready' && files.every(isLoaded)) return { title: 'No game matches', hint: 'Double-click the card to change its filters.' }
	if (files.some((name) => failed.get().has(name))) return { title: 'Couldn’t read the games', hint: 'It will be tried again in a minute.' }
	return { title: 'Loading games', hint: filter.platforms.length ? 'Just a moment.' : 'Every platform at once is a 12 MB download, the first time.' }
}

const picture = (file: string): string => (file ? `${PICTURES}${file}` : '')

/** A game as a card shows it. */
export function entryOf(row: GameRow, platform: string, show: GameFilter['picture']): SourceEntry {
	const [id, title, year, developer, , rating, votes, screenshot, box] = row
	return {
		id: String(id),
		title,
		creator: developer,
		year: year ? String(year) : '',
		cover: picture(show === 'box' ? box || screenshot : screenshot || box),
		// A box is a scan of half a megabyte, a screenshot a few kilobytes, so the flips show only those.
		flip: picture(screenshot),
		url: `${PAGES}${id}`,
		detail: votes >= MIN_VOTES ? `${platform} · ${Math.round(rating * 20)}%` : platform,
		group: platform,
	}
}

/** The last few filters' games: cards read theirs again on every change, and there can be 150,000. */
const KEPT = 4
let results: Array<{ choiceId: string; from: ReadonlyMap<string, readonly GameRow[]>; index: Status; entries: readonly SourceEntry[] }> = []

/** A choice's games, by platform and title. Read reactively; the same array until something changes. */
export function gamesOf(choiceId: string): readonly SourceEntry[] {
	const index = status.get()
	const from = loaded.get()
	const filter = filterOf(choiceId)
	if (!filter || index.state !== 'ready' || !filesFor(filter).every(isLoaded)) return []
	const kept = results.find((r) => r.choiceId === choiceId && r.from === from && r.index === index)
	if (kept) return kept.entries
	const entries: SourceEntry[] = []
	for (const platform of index.platforms) {
		if (filter.platforms.length && !filter.platforms.includes(platform.slug)) continue
		const matches = matcher(filter, platform, index.genres)
		for (const row of from.get(platform.slug) ?? []) if (matches(row)) entries.push(entryOf(row, platform.name, filter.picture))
	}
	results = [{ choiceId, from, index, entries }, ...results.filter((r) => r.choiceId !== choiceId)].slice(0, KEPT)
	return entries
}

/** For tests. */
export function resetGames(): void {
	status.set({ state: 'loading' })
	loaded.set(new Map())
	failed.set(new Set())
	reading.clear()
	results = []
}
