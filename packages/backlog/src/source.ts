import { react } from '@lifeboard/canvas'
import { resolveItemSource, sourceEntries, sourceKey, watchSourceKeys, type ItemSource, type SourceChoice, type SourceEntry, type SourceKind } from '@lifeboard/node-kit'
import { Inbox } from 'lucide-react'
import { entriesOfList, noteOf, watchList } from './lists/library'
import { backlogEntries, collectionKey, type Backlog, type BacklogList, type BacklogMedia, type EntriesOf } from './model'
import { backlogs } from './store'

export const BACKLOG_EXTENSION_ID = 'lifeboard.backlog'
export const BACKLOG_SOURCE_ID = 'backlog'

/** Every backlog on a board that holds anything, by name (DARK-14: never another board's). */
export function backlogChoices(all: Readonly<Record<string, Backlog>>, boardId: string): SourceChoice[] {
	return Object.values(all)
		.filter((b) => b.entries.length > 0 && b.boardId === boardId)
		.map((b) => ({ id: b.backlogId, label: b.name, group: '' }))
		.sort((a, b) => a.label.localeCompare(b.label))
}

/** What a collection or a list in a backlog holds now. */
export const entriesOfHolding: EntriesOf = (e) => (e.kind === 'list' ? entriesOfList(e) : sourceEntries(collectionKey(e)))

/** The last answer for each backlog, given again while nothing it was made of has changed: it can be long. */
const kept = new Map<string, { backlog: Backlog; parts: ReadonlyArray<readonly SourceEntry[]>; entries: readonly SourceEntry[] }>()

/** A backlog's items, collections and lists opened out, for a randomizer, a ranking or another card. */
export function entriesOfBacklog(backlogId: string): readonly SourceEntry[] {
	const backlog = backlogs.one(backlogId)
	if (!backlog) return []
	const holdings = new Map(backlog.entries.flatMap((e) => (e.kind === 'item' ? [] : [[e, entriesOfHolding(e)] as const])))
	const parts = [...holdings.values()]
	const last = kept.get(backlogId)
	if (last && last.backlog === backlog && last.parts.every((part, i) => part === parts[i])) return last.entries
	const entries = backlogEntries(backlog, (e) => holdings.get(e) ?? [])
	kept.set(backlogId, { backlog, parts, entries })
	return entries
}

const listsIn = (backlogId: string): BacklogList[] => (backlogs.one(backlogId)?.entries ?? []).filter((e) => e.kind === 'list')

/**
 * Keeps a backlog's collections fresh while it is shown or read (a feed in it reads its channels), as
 * their own cards would: those added later too, and not those taken out. Its lists are read too, and
 * again when a filter needs more of one.
 */
export function watchBacklog(backlogId: string): () => void {
	const reading = new Map<string, () => void>()
	const stopLists = react(`lifeboard:watch-lists:${backlogId}`, () => {
		const want = new Map(listsIn(backlogId).map((list) => [JSON.stringify([list.id, list.filter?.only]), list]))
		for (const [key, release] of reading) {
			if (want.has(key)) continue
			release()
			reading.delete(key)
		}
		for (const [key, list] of want) if (!reading.has(key)) reading.set(key, watchList(list))
	})
	const stopCollections = watchSourceKeys(sourceKey(BACKLOG_SOURCE_ID, backlogId), () =>
		(backlogs.one(backlogId)?.entries ?? []).flatMap((e) => (e.kind === 'collection' ? [collectionKey(e)] : []))
	)
	return () => {
		stopLists()
		stopCollections()
		for (const release of reading.values()) release()
		reading.clear()
	}
}

/** How a backlog's items are spoken of and drawn, by what it holds. */
const KINDS: Record<BacklogMedia | '', SourceKind> = {
	'': { noun: 'items', one: 'item', creator: 'Creator', tag: '', shape: 'square' },
	music: { noun: 'albums', one: 'album', creator: 'Artist', tag: '', shape: 'square' },
	film: { noun: 'films', one: 'film', creator: 'Director', tag: '', shape: 'poster' },
}

/** A backlog of one large list, with nothing in it from elsewhere but what was typed, holds what the list does. */
function kindOf(backlog: Backlog | undefined): SourceKind {
	const holdings = backlog?.entries.filter((e) => e.kind !== 'item') ?? []
	const [only] = holdings
	if (!backlog?.media && holdings.length === 1 && only?.kind === 'list') return { ...only.of, tag: '' }
	return KINDS[backlog?.media ?? '']
}

export const backlogSource: ItemSource = {
	id: BACKLOG_SOURCE_ID,
	label: 'Backlogs',
	icon: Inbox,
	extensionId: BACKLOG_EXTENSION_ID,
	choices: (boardId) => backlogChoices(backlogs.get(), boardId),
	choice: (backlogId) => {
		const backlog = backlogs.one(backlogId)
		return backlog ? { id: backlogId, label: backlog.name, group: '' } : null
	},
	entries: entriesOfBacklog,
	kind: (backlogId) => kindOf(backlogs.one(backlogId)),
	watch: watchBacklog,
	partial: (backlogId) => listsIn(backlogId).length > 0,
	emptyNote: (backlogId) => {
		const [list] = listsIn(backlogId)
		return list ? noteOf(list) : null
	},
	// A collection's item opens as its own source would open it (a feed's video, marked watched).
	open: (entry, boardId) => {
		const at = entry.id.indexOf('|')
		const from = at > 0 ? resolveItemSource(entry.id.slice(0, at)) : null
		if (from?.source?.open) return from.source.open({ id: entry.id.slice(at + 1), url: entry.url }, boardId)
		window.open(entry.url, '_blank', 'noopener,noreferrer')
	},
}
