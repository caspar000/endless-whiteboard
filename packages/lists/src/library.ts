import { atom, type Atom } from '@lifeboard/canvas'
import { getAssetBridge, getNetworkBridge, type SourceEntry } from '@lifeboard/node-kit'
import { describe, filesFor, matcher } from './filter'
import { LISTS_API, MIN_VOTES, NO_FILTER, WHOLE, type ListFilter, type ListIndex, type ListInfo, type ListRow, type ListState } from './format'
import { fileOf, type SavedList } from './model'
import { listOf, readItems, type OwnItem } from './own'

/**
 * The items this tab has read, by where they are (`SavedList.from`). Of a list the server keeps: its
 * index once, then the files a filter needs, the first time it needs them. Of one someone made: its
 * file, whole, which gives the same index and rows (`own.ts`).
 */

/** How often to ask again while the server fetches a list for the first time, which takes a minute or so. */
const PREPARING_MS = 3000
/** How often to ask again after a failure. */
const RETRY_MS = 60_000

type Status = ListState | { state: 'loading' } | { state: 'no-server' } | { state: 'gone' } | { state: 'offline' } | { state: 'away' }

/** What is read of one list. */
interface Held {
	status: Atom<Status>
	/** Rows by file: one for each option of the first field that was asked for, or `WHOLE`. */
	files: Atom<ReadonlyMap<string, readonly ListRow[]>>
	/** The files that couldn't be read, until they can. */
	failed: Atom<ReadonlySet<string>>
	reading: Map<string, Promise<void>>
	/** What a list someone made holds, to change it by. */
	own: Atom<readonly OwnItem[] | null>
	/** The last few filters' items: cards ask for theirs again on every change. */
	results: Array<{ filter: string; from: unknown; index: unknown; entries: readonly SourceEntry[] }>
}
const KEPT_RESULTS = 4

const lists = new Map<string, Held>()

function held(id: string): Held {
	let list = lists.get(id)
	if (!list) {
		list = {
			status: atom<Status>(`lifeboard:list-status:${id}`, { state: 'loading' }),
			files: atom<ReadonlyMap<string, readonly ListRow[]>>(`lifeboard:list-files:${id}`, new Map()),
			failed: atom<ReadonlySet<string>>(`lifeboard:list-failed:${id}`, new Set()),
			own: atom<readonly OwnItem[] | null>(`lifeboard:list-own:${id}`, null),
			reading: new Map(),
			results: [],
		}
		lists.set(id, list)
	}
	return list
}

/** The index of the items there, once it is read. Read reactively. */
export function indexOf(id: string): ListIndex | null {
	const status = held(id).status.get()
	return status.state === 'ready' ? status : null
}

/** The filter a list has: its own, or the one its items start with. */
export const filterOf = (list: SavedList): ListFilter => list.filter ?? indexOf(list.from)?.start ?? NO_FILTER

/* ------------------------------------------------------------------------------------ reading */

const STATES = ['ready', 'preparing', 'failed']

/** Holds the items of a list someone made, read from its file or just now changed. */
export function holdItems(from: string, items: readonly OwnItem[]): void {
	const list = held(from)
	const { index, rows } = listOf(items)
	list.own.set(items)
	list.files.set(new Map([[WHOLE, rows]]))
	list.status.set({ state: 'ready', ...index, version: from })
}

/** What a list someone made holds, read from its file if it wasn't yet. `null` when the file can't be had now. */
export async function ownItems(from: string): Promise<readonly OwnItem[] | null> {
	const list = held(from)
	if (!list.own.get()) await once(list, '', () => readIndex(from))
	return list.own.get()
}

async function readOwn(from: string, hash: string): Promise<void> {
	try {
		const blob = await getAssetBridge().getBlob(`asset:${hash}`)
		if (blob) return holdItems(from, readItems(JSON.parse(await blob.text())))
	} catch {
		// As good as not there: said, and tried again.
	}
	held(from).status.set({ state: 'away' })
}

async function readIndex(id: string): Promise<void> {
	const hash = fileOf(id)
	if (hash) return readOwn(id, hash)
	const list = held(id)
	const answer = await getNetworkBridge()?.getServerJson?.(`${LISTS_API}/${id}`)
	if (!answer?.ok) {
		list.status.set({ state: !answer || answer.reason === 'unavailable' ? 'no-server' : answer.reason === 'missing' ? 'gone' : 'offline' })
		return
	}
	const state = answer.data as ListState
	const before = list.status.get()
	// Rows name their options by place, so another version's rows mean nothing with this index.
	if (before.state === 'ready' && !(state.state === 'ready' && state.version === before.version)) list.files.set(new Map())
	list.status.set(STATES.includes(state?.state) ? state : { state: 'offline' })
}

async function readFile(id: string, file: string): Promise<void> {
	const list = held(id)
	const index = indexOf(id)
	if (!index) return
	const answer = await getNetworkBridge()?.getServerJson?.(`${LISTS_API}/${id}/${index.version}/${file}`)
	if (indexOf(id)?.version !== index.version) return
	const failed = new Set(list.failed.get())
	if (answer?.ok) {
		failed.delete(file)
		list.files.set(new Map([...list.files.get(), [file, answer.data as ListRow[]]]))
	} else {
		failed.add(file)
		// The server has renewed the list since this tab read its index: read that again before the next try.
		if (answer && !answer.ok && answer.reason === 'missing') await once(list, '', () => readIndex(id))
	}
	list.failed.set(failed)
}

/** One read of a thing at a time, however many cards want it. */
function once(list: Held, name: string, read: () => Promise<void>): Promise<void> {
	let running = list.reading.get(name)
	if (!running) {
		running = read().finally(() => list.reading.delete(name))
		list.reading.set(name, running)
	}
	return running
}

/** The files a filter still needs. */
function missing(list: Held, filter: ListFilter, index: ListIndex): string[] {
	const files = list.files.get()
	return files.has(WHOLE) ? [] : filesFor(filter, index).filter((file) => !files.has(file))
}

/** Reads what a list shows, and asks again while the server isn't ready. Returns the release. */
export function readShown(listed: SavedList): () => void {
	const id = listed.from
	const list = held(id)
	let stopped = false
	let timer: ReturnType<typeof setTimeout> | undefined
	const run = async () => {
		if (!indexOf(id)) await once(list, '', () => readIndex(id))
		const { state } = list.status.get()
		const index = indexOf(id)
		if (index) await Promise.all(missing(list, filterOf(listed), index).map((file) => once(list, file, () => readFile(id, file))))
		if (stopped || state === 'no-server' || state === 'gone') return
		const now = indexOf(id)
		// Renewed on the server since: what was asked for is under its new version, there to read at once.
		if (index && now && now.version !== index.version) return run()
		if (!now || missing(list, filterOf(listed), now).length) timer = setTimeout(() => void run(), state === 'preparing' ? PREPARING_MS : RETRY_MS)
	}
	void run()
	return () => {
		stopped = true
		clearTimeout(timer)
	}
}

/** The lists the server has to offer, or none without one. */
export async function serverLists(): Promise<ListInfo[]> {
	const answer = await getNetworkBridge()?.getServerJson?.(LISTS_API)
	return answer?.ok && Array.isArray(answer.data) ? (answer.data as ListInfo[]) : []
}

/* ------------------------------------------------------------------------------------ showing */

function entryMaker(from: string, filter: ListFilter, index: ListIndex): (row: ListRow) => SourceEntry {
	// An item of a list someone made has an id of its own (`idOf`), as its file's name changes with every edit.
	const prefix = fileOf(from) ? '' : `${from}/`
	const { base, kinds } = index.pictures
	const first = index.fields[0]
	const chosen = Math.max(0, kinds.findIndex((k) => k.id === filter.picture))
	const small = kinds.findIndex((k) => k.small)
	const picture = (name: string | undefined) => (name ? `${base}${name}` : '')
	return ([row, title, creator, year, score, votes, pictures, values, url]) => {
		const of = first?.options[typeof values[0] === 'number' ? values[0] : (values[0]?.[0] ?? -1)]?.name ?? ''
		return {
			id: `${prefix}${row}`,
			title,
			creator,
			year: year ? String(year) : '',
			cover: picture(pictures[chosen] || pictures.find(Boolean)),
			url: url || index.page.replace('{id}', String(row)),
			detail: [of, votes >= MIN_VOTES ? `${Math.round(score)}%` : ''].filter(Boolean).join(' · '),
			...(small >= 0 ? { flip: picture(pictures[small]) } : {}),
			...(filter.flat ? {} : { group: of }),
		}
	}
}

const NONE: readonly SourceEntry[] = []

/** What a list shows now. Read reactively; the same array until something changes, as there can be 150,000. */
export function entriesOfList(listed: SavedList): readonly SourceEntry[] {
	const list = held(listed.from)
	const index = indexOf(listed.from)
	const files = list.files.get()
	const filter = filterOf(listed)
	if (!index || missing(list, filter, index).length) return NONE
	const key = JSON.stringify(filter)
	const kept = list.results.find((r) => r.filter === key && r.from === files && r.index === index)
	if (kept) return kept.entries
	const rows = files.has(WHOLE) ? files.get(WHOLE)! : filesFor(filter, index).flatMap((file) => files.get(file) ?? [])
	const entries = rows.filter(matcher(filter, index)).map(entryMaker(listed.from, filter, index))
	list.results = [{ filter: key, from: files, index, entries }, ...list.results.filter((r) => r.filter !== key)].slice(0, KEPT_RESULTS)
	return entries
}

/** Whether a list may leave out things it holds: a filter is on, or it isn't read yet. */
export function isPartial(listed: SavedList): boolean {
	const index = indexOf(listed.from)
	const filter = filterOf(listed)
	return !index || missing(held(listed.from), filter, index).length > 0 || describe(filter, index) !== ''
}

/** Why a list shows nothing, in place of a card's own words. `null` once it shows something. */
export function noteOf(listed: SavedList): { title: string; hint: string } | null {
	if (entriesOfList(listed).length) return null
	const list = held(listed.from)
	const status = list.status.get()
	switch (status.state) {
		case 'no-server':
			return { title: 'This list needs the server', hint: 'This copy of Lifeboard runs without one, so it can’t read it.' }
		case 'gone':
			return { title: 'This list is gone', hint: 'The server no longer has it.' }
		case 'preparing':
			return { title: `Fetching ${listed.name}`, hint: 'The server is doing this for the first time. It takes a minute or two.' }
		case 'failed':
			return { title: 'Nothing here yet', hint: `${status.message} It will be tried again in a few minutes.` }
		case 'offline':
			return { title: 'Couldn’t reach the server', hint: 'It will be tried again in a minute.' }
		case 'away':
			return { title: 'This list isn’t on this device yet', hint: 'Its items come from the server when it can be reached.' }
		case 'loading':
			return { title: `Loading ${listed.name}`, hint: 'Just a moment.' }
	}
	const files = missing(list, filterOf(listed), status)
	if (!status.count) return { title: 'Nothing in it yet', hint: 'Add to it on its List card.' }
	if (!files.length) return { title: 'Nothing matches', hint: `Change the filters of ${listed.name} on its List card.` }
	if (files.some((file) => list.failed.get().has(file))) return { title: 'Couldn’t read the list', hint: 'It will be tried again in a minute.' }
	return { title: `Loading ${listed.name}`, hint: 'A whole list is a download of some megabytes, the first time.' }
}

/** Lets go of items nothing shows any more: a list's, from before it was changed. */
export function forgetItems(from: string): void {
	lists.delete(from)
}

/** For tests. */
export function resetLists(): void {
	lists.clear()
}
