import { atom, type Editor } from '@lifeboard/canvas'
import { isExtensionEnabled } from './registry'
import type { SourceEntry } from './itemSources'

/**
 * What one extension says about an item another one lists (DARK-13): that it was ranked, and how it
 * was stamped. Kept in the kit for the reason the sources are (`itemSources.ts`): a ranking can't know
 * a randomizer or a syllabus is there, and either can be off.
 *
 * - **Reactions.** A ranking says an item went from Unranked into a tier, and the syllabus ticks the same
 *   work. Every enabled reaction runs; none can stop another.
 * - **Stamps.** Whoever stamps items (the randomizer) says what an item's latest stamp is, so a ranking
 *   can draw it on the cover and hide the kinds you'd rather not see, and takes the stamp a tier gives.
 */

/** An item put in a tier, from a ranking's Unranked. */
export interface RankedItem {
	entry: SourceEntry
	/** The source key it was ranked from: `syllabus:mucore`, `feeds:all`. */
	from: string
	/** The ranking it was ranked in. */
	rankingId: string
	/** The board it was ranked on (DARK-14): a stamp it gives belongs to that board. `''` when not known. */
	boardId: string
	/** The board's editor, and the card. */
	editor?: Editor
	shapeId?: string
}

export interface ItemReaction {
	/** Namespaced and stable. Registering it again replaces it. */
	id: string
	/** The extension it comes with: while that is off, it doesn't run. */
	extensionId?: string
	/** Returns what takes it back, for an undo, if it changed anything. */
	ranked?(item: RankedItem): (() => void) | void
}

const reactions = new Map<string, ItemReaction>()

export function registerItemReaction(reaction: ItemReaction): void {
	reactions.set(reaction.id, reaction)
}

/**
 * Tells every enabled extension an item was ranked. One that throws is logged, and the rest run.
 * Returns what takes back all they did.
 */
export function itemRanked(item: RankedItem): () => void {
	const undos: Array<() => void> = []
	for (const reaction of reactions.values()) {
		if (!reaction.ranked || (reaction.extensionId && !isExtensionEnabled(reaction.extensionId))) continue
		try {
			const undo = reaction.ranked(item)
			if (undo) undos.push(undo)
		} catch (error) {
			console.error(`[item reaction ${reaction.id}]`, error)
		}
	}
	return () => undos.reverse().forEach((undo) => undo())
}

/* ------------------------------------------------------------------------------------- stamps */

/** One kind of stamp: Liked, Unsure, Disliked. */
export interface StampKindInfo {
	id: string
	label: string
	/** Its ink, for a badge. */
	ink: string
}

/** An item's latest stamp. */
export interface ItemStamp {
	kind: string
	date: string
}

export interface ItemStamps {
	/** The extension that stamps: while it is off, nothing is stamped. */
	extensionId?: string
	/**
	 * The source it lists its stamps as (`stamped`), one choice per kind. A ranking of it can take
	 * several kinds at once.
	 */
	sourceId: string
	kinds: readonly StampKindInfo[]
	/**
	 * An item's latest stamp on a board, by its title and creator (DARK-14: a stamp belongs to the board
	 * it was given on). Read reactively.
	 */
	stampOf(entry: Pick<SourceEntry, 'title' | 'creator'>, boardId: string): ItemStamp | null
	/**
	 * What was stamped on a board from one source key, as it was then. Finds an item its source doesn't
	 * list at the moment (`ItemSource.partial`). Read reactively.
	 */
	stampedFrom?(source: string, boardId: string): readonly SourceEntry[]
	/**
	 * A list key from before stamps had boards (`stamped:liked`, everything liked anywhere), as the same
	 * list of one board's stamps, or `null` for any other key (DARK-14). A card on that board set to the
	 * old list is moved onto it as the board opens, so another board's stamps never reach it.
	 */
	scopeToBoard?(key: string, boardId: string): string | null
	/**
	 * Stamps an item from outside any card, filed on `boardId` as a stamp given on a card there is
	 * (DARK-17: the daily page's pick). `card` names who stamped it, unique on that board; `kind` `null`
	 * takes the stamp back. Its board's lists, randomizers and rankings then count it like any other.
	 * Returns what puts it as it was, or `null` when nothing changed.
	 */
	stamp?(stamp: OutsideStamp): (() => void) | null
}

/** A stamp given outside any card: see `ItemStamps.stamp`. */
export interface OutsideStamp {
	boardId: string
	card: string
	/** Set when `card` is a ranking's id: a tier gave the stamp, and randomizers on the board heed it. */
	ranking?: boolean
	/** The source key the item came from: `backlog:…`, `syllabus:mucore`. */
	source: string
	entry: Pick<SourceEntry, 'id' | 'title' | 'creator' | 'year' | 'cover' | 'url'>
	kind: string | null
	/** The local day, `YYYY-MM-DD`. */
	date: string
}

const stamps = atom<ItemStamps | null>('lifeboard:item-stamps', null)

/** Who stamps items. One extension does; registering again replaces it. */
export function registerItemStamps(provider: ItemStamps): void {
	stamps.set(provider)
}

/** Who stamps items, while it is on, or `null`. Read reactively. */
export function getItemStamps(): ItemStamps | null {
	const provider = stamps.get()
	return provider && (!provider.extensionId || isExtensionEnabled(provider.extensionId)) ? provider : null
}

/** For tests. */
export function clearItemMarks(): void {
	reactions.clear()
	stamps.set(null)
}

/** How a title or a creator is compared across sources: case, spacing and punctuation aside. */
export function sameText(a: string, b: string): boolean {
	return foldText(a) === foldText(b)
}

export function foldText(text: string): string {
	return text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
}

/** Whether an item matches what was typed into a search: every word, in its title or its creator. */
export function matchesSearch(entry: Pick<SourceEntry, 'title' | 'creator'>, query: string): boolean {
	const words = foldText(query).split(' ').filter(Boolean)
	if (!words.length) return true
	const text = `${foldText(entry.title)} ${foldText(entry.creator)}`
	return words.every((w) => text.includes(w))
}

/* ------------------------------------------------------------------------------- cover shapes */

/** A window or cover shape a card can be set to: `''` is the card's own (square, or the source's). */
export const COVER_ASPECTS: ReadonlyArray<{ id: string; label: string }> = [
	{ id: '', label: 'Auto' },
	{ id: '1:1', label: 'Square, 1:1' },
	{ id: '4:3', label: '4:3' },
	{ id: '3:2', label: '3:2' },
	{ id: '16:9', label: 'Wide, 16:9' },
	{ id: '3:4', label: '3:4' },
	{ id: '2:3', label: 'Poster, 2:3' },
]

/** Width over height for an aspect id, or `null` for Auto or anything unknown. */
export function aspectRatio(id: string): number | null {
	if (!COVER_ASPECTS.some((a) => a.id === id) || !id) return null
	const [w, h] = id.split(':').map(Number)
	return w && h ? w / h : null
}
