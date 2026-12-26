import { PLAIN_KIND, resolveItemSource, sourceEntries, sourceKey, watchSourceKeys, type ItemSource, type SourceChoice, type SourceEntry, type SourceKind } from '@lifeboard/node-kit'
import { Inbox } from 'lucide-react'
import { backlogEntries, collectionKey, type Backlog, type BacklogMedia } from './model'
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

/** The source keys of the collections in a backlog. */
const keysIn = (backlogId: string): string[] => (backlogs.one(backlogId)?.entries ?? []).flatMap((e) => (e.kind === 'collection' ? [collectionKey(e)] : []))

const isDistinct = (key: string): boolean => {
	const { source, choiceId } = resolveItemSource(key)
	return !!source?.distinct?.(choiceId)
}

/** The last answer for each backlog, given again while nothing it was made of has changed: it can be long. */
const kept = new Map<string, { backlog: Backlog; parts: ReadonlyMap<string, readonly SourceEntry[]>; entries: readonly SourceEntry[] }>()

/** A backlog's items, collections opened out, for a randomizer, a ranking or another card. */
export function entriesOfBacklog(backlogId: string): readonly SourceEntry[] {
	const backlog = backlogs.one(backlogId)
	if (!backlog) return []
	const parts = new Map(keysIn(backlogId).map((key) => [key, sourceEntries(key)]))
	const last = kept.get(backlogId)
	if (last && last.backlog === backlog && [...parts].every(([key, part]) => last.parts.get(key) === part)) return last.entries
	const entries = backlogEntries(backlog, (key) => parts.get(key) ?? [], isDistinct)
	kept.set(backlogId, { backlog, parts, entries })
	return entries
}

/**
 * Keeps a backlog's collections fresh while it is shown or read (a feed in it reads its channels), as
 * their own cards would: those added later too, and not those taken out.
 */
export function watchBacklog(backlogId: string): () => void {
	return watchSourceKeys(sourceKey(BACKLOG_SOURCE_ID, backlogId), () => keysIn(backlogId))
}

/** Why some collections have nothing to show, from the first that says. */
export function noteOf(keys: readonly string[]): { title: string; hint: string } | null {
	for (const key of keys) {
		const { source, choiceId } = resolveItemSource(key)
		const note = source?.emptyNote?.(choiceId)
		if (note) return note
	}
	return null
}

/** How a backlog's items are spoken of and drawn, by what it was set to hold. */
const KINDS: Record<BacklogMedia, SourceKind> = {
	music: { noun: 'albums', one: 'album', creator: 'Artist', tag: '', shape: 'square' },
	film: { noun: 'films', one: 'film', creator: 'Director', tag: '', shape: 'poster' },
}

/** One that holds anything is spoken of as its sources are, while they all hold one kind of thing. Typed items go along. */
function kindOf(backlogId: string): SourceKind {
	const backlog = backlogs.one(backlogId)
	if (backlog?.media) return KINDS[backlog.media]
	// A ranking of this backlog, held by it, asks what this holds.
	if (!backlog || asking.has(backlogId)) return PLAIN_KIND
	const from = new Set(backlog.entries.map((e) => (e.kind === 'collection' ? collectionKey(e) : e.id.slice(0, Math.max(0, e.id.indexOf('|'))))))
	asking.add(backlogId)
	try {
		const kinds = [...from].filter((key) => key && key !== 'typed' && key !== 'found').map((key) => resolveItemSource(key).kind)
		const [first] = kinds
		return first && kinds.every((kind) => kind.noun === first.noun) ? { ...first, tag: '' } : PLAIN_KIND
	} finally {
		asking.delete(backlogId)
	}
}
/** The backlogs whose kind is being worked out right now. */
const asking = new Set<string>()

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
	kind: kindOf,
	watch: watchBacklog,
	partial: (backlogId) =>
		keysIn(backlogId).some((key) => {
			const { source, choiceId } = resolveItemSource(key)
			return !!source?.partial?.(choiceId)
		}),
	emptyNote: (backlogId) => noteOf(keysIn(backlogId)),
	// A collection's item opens as its own source would open it (a feed's video, marked watched).
	open: (entry, boardId) => {
		const at = entry.id.indexOf('|')
		const from = at > 0 ? resolveItemSource(entry.id.slice(0, at)) : null
		if (from?.source?.open) return from.source.open({ id: entry.id.slice(at + 1), url: entry.url }, boardId)
		window.open(entry.url, '_blank', 'noopener,noreferrer')
	},
}
