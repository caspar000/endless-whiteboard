import { newRecordId, openWindow } from '@lifeboard/node-kit'
import { LIBRARY_PAGE, openSource, SOURCE_WINDOW } from './open'
import { sayWhere } from './places'
import { BLANK_LINK, libraryLinks, librarySources, type Source } from './store'

/**
 * Links to a place in a source, for text that cites one: `#/library/read/<id>/28-31` for printed pages or
 * seconds of a video, `#/library/read/<id>/in/<chapter or heading>` otherwise. Claude is given them with
 * what it reads, and its answers carry them.
 */
export interface Spot {
	from?: number
	to?: number
	/** A chapter of a book, or a heading of an article. */
	within?: string
}

export const linkTo = (sourceId: string, { from = 0, to = 0, within = '' }: Spot = {}): string =>
	`#/${LIBRARY_PAGE}/read/${encodeURIComponent(sourceId)}${from ? `/${from}${to > from ? `-${to}` : ''}` : within ? `/in/${encodeURIComponent(within)}` : ''}`

export function readLink(href: string): (Spot & { sourceId: string }) | null {
	const match = /^#?\/?library\/read\/([^/]+)(?:\/(\d+)(?:-(\d+))?|\/in\/(.+))?$/.exec(href)
	if (!match) return null
	try {
		return { sourceId: decodeURIComponent(match[1]!), from: Number(match[2] ?? 0), to: Number(match[3] ?? match[2] ?? 0), within: decodeURIComponent(match[4] ?? '') }
	} catch {
		return null
	}
}

/** What a link to a source says, and the link written the one way. `null` for one that opens nothing here. */
export function citeLink(href: string): { from: string; link: string } | null {
	const spot = readLink(href)
	const source = spot && librarySources.one(spot.sourceId)
	if (!spot || !source) return null
	return { from: [source.title, sayWhere(spotOf(source, spot))].filter(Boolean).join(', '), link: linkTo(source.id, spot) }
}

/** Links a skill to the place a link opens, for something Claude drafted from it. */
export function linkSkill(nodeId: string, href: string): void {
	const spot = readLink(href)
	const source = spot && librarySources.one(spot.sourceId)
	if (!spot || !source) return
	const { from, to, chapter, heading } = spotOf(source, spot)
	const same = libraryLinks.all().some((l) => l.nodeId === nodeId && l.sourceId === source.id && l.from === from && l.chapter === chapter && l.heading === heading)
	if (!same) libraryLinks.put({ ...BLANK_LINK, id: newRecordId(), nodeId, sourceId: source.id, from: from ?? 0, to: to ?? 0, chapter, heading, by: 'claude' })
}

export const spotOf = (source: Source, { from = 0, to = 0, within = '' }: Spot) => {
	const article = source.kind === 'article'
	return { kind: source.kind, from, to, chapter: article ? '' : within, heading: article ? within : '' }
}

/** Opens such a link over whatever is on screen. `false` for any other. */
export function openLink(href: string): boolean {
	const spot = readLink(href)
	if (!spot) return false
	const source = librarySources.one(spot.sourceId)
	if (!source) return false
	const place = spotOf(source, spot)
	const where = sayWhere(place)
	if (!where) openSource(source)
	else openWindow(SOURCE_WINDOW, { source: source.id, name: source.title, kind: source.kind, where, what: '', chapter: place.chapter, heading: place.heading, from: String(place.from), to: String(place.to), location: '', url: source.url })
	return true
}
