import { resolveItemSource, type ItemSource, type ResolvedItemSource, type SourceKind } from '@lifeboard/node-kit'
import { TYPED_KIND, TYPED_SOURCE, splitSources } from './model'

/**
 * What a randomizer shuffles. The card itself is only the front: a split-flap window waiting for
 * something to pick from. It holds a typed list of its own; anything else comes from a source in the
 * kit's registry (`@lifeboard/node-kit`'s `itemSources.ts`), where Feeds offers its videos and the
 * Syllabus its works without knowing a randomizer exists (DARK-7, DARK-11).
 */

/** What a source key points at, as the card shows it. */
export interface ResolvedSource extends Omit<ResolvedItemSource, 'type'> {
	/** `typed` for the card's own list, `none` for no source yet, `missing` for one that is gone. */
	type: ResolvedItemSource['type'] | 'typed'
	source: ItemSource | null
}

/** A source key as the card shows it: the kit's reading, plus the card's own typed list. */
export function resolveSource(key: string): ResolvedSource {
	if (key === TYPED_SOURCE) return { type: 'typed', name: 'My list', short: 'My list', kind: TYPED_KIND, source: null, choiceId: '' }
	return resolveItemSource(key)
}

/** One of a card's sources, with the key it was read from. */
export type SourceView = ResolvedSource & { key: string }

/** Everything a card shuffles, as it shows it. */
export interface CardSources {
	/** `none` with no source, `typed` with only the card's own list, `missing` when every one is gone. */
	type: ResolvedSource['type']
	/** The first one's name, the same in few words, and how many more there are. */
	name: string
	short: string
	more: number
	/** Every name, for a tooltip and a screen reader. */
	names: string
	/** What the items are, when every source agrees, and a plain "items" when they don't. */
	kind: SourceKind
	/** The sources there are to read. One that is gone is among them only when nothing else is. */
	parts: SourceView[]
}

/** What a card's `source` stands for: none, one, or several. One that is gone stays in the string, and is passed over. */
export function cardSources(source: string): CardSources {
	const all = splitSources(source).map((key) => ({ ...resolveSource(key), key }))
	const here = all.filter((part) => part.type !== 'missing')
	const parts = here.length ? here : all.slice(0, 1)
	const first = parts[0]
	if (!first) return { ...resolveSource(''), more: 0, names: '', parts }
	const type = parts.every((p) => p.type === first.type) ? first.type : 'source'
	const alike = parts.every((p) => p.kind.noun === first.kind.noun)
	return { type, name: first.name, short: first.short, more: parts.length - 1, names: parts.map((p) => p.name).join(', '), kind: alike ? first.kind : TYPED_KIND, parts }
}
