import { computed } from '@lifeboard/canvas'
import { titleCase } from '@lifeboard/node-kit'
import { getTreeDefs, grownFrom, treeGraph } from '@lifeboard/skill-tree'
import { getItems, getSkillIndex } from '@lifeboard/syllabus'
import { endOf, looksCited, parseCitation, sameName, sayPages } from './citations'
import { libraryLinks, librarySources, type Source, type SourceKind } from './store'
import { readVideo, saySpan } from './video'

/**
 * Where each skill is taught: the links made in the Library, and what the syllabi already cite, read from
 * the words and addresses of their items. A citation is matched to a source by the name it uses, so one
 * book added to the Library opens every page a syllabus cites from it.
 */
export interface Place {
	/** The link's id, or the item's with its node. */
	id: string
	nodeId: string
	kind: SourceKind
	/** '' for a source that isn't in the Library. */
	sourceId: string
	/** The source, by its title or as it is cited. */
	name: string
	what: string
	chapter: string
	from: number
	to: number
	heading: string
	location: string
	url: string
	/** The syllabus item it is read from. */
	itemId: string
	/** The link it is, for one that can be edited or taken away. */
	linkId: string
	by: 'you' | 'claude' | 'syllabus'
}

/** Works to go through for their own sake, not to learn a skill from: an album is no lesson. */
const WORKS = new Set(['work', 'play', 'film', 'game', 'album', 'artefact', 'visit', 'track'])

const withoutHash = (url: string): string => url.replace(/#.*$/, '').replace(/\/$/, '')

/** Sources by every name and address they are cited by. */
const known = computed('lifeboard:library-names', () => {
	const names = new Map<string, Source>()
	const urls = new Map<string, Source>()
	for (const source of librarySources.all()) {
		for (const name of [source.title, ...source.names]) if (sameName(name)) names.set(sameName(name), source)
		if (source.url) urls.set(addressOf(source.url), source)
	}
	return { names, urls }
})

/** The same video or page, however its address is written. */
function addressOf(url: string): string {
	const video = readVideo(url)
	return video ? `${video.host}:${video.id}` : withoutHash(url)
}

const cited = computed('lifeboard:library-cited', () => {
	const items = getItems()
	const { names, urls } = known.get()
	const places: Place[] = []
	const unread: { itemId: string; title: string }[] = []
	const pages = new Map<string, number[]>()
	for (const entry of Object.values(getSkillIndex())) {
		if (!entry.tags.length || WORKS.has(entry.medium)) continue
		const citation = parseCitation(entry.title)
		const url = items[entry.itemId]?.url ?? ''
		const base = { itemId: entry.itemId, linkId: '', by: 'syllabus' as const, chapter: '', from: 0, to: 0, heading: '', location: '', url }
		let found: Omit<Place, 'id' | 'nodeId'> | null = null
		if (citation) {
			const source = names.get(sameName(citation.name))
			found = { ...base, ...citation, kind: source?.kind ?? 'paper', sourceId: source?.id ?? '', name: source?.title ?? citation.name }
			const key = sameName(citation.name)
			if (citation.from) pages.set(key, [...(pages.get(key) ?? []), citation.from])
		} else if (/^https?:/.test(url)) {
			const video = readVideo(url)
			const source = urls.get(addressOf(url))
			found = { ...base, kind: video ? 'video' : 'article', sourceId: source?.id ?? '', name: source?.title ?? entry.title, what: '', from: video?.start ?? 0, to: video?.end ?? 0 }
		} else if (entry.medium === 'book' && looksCited(entry.title)) unread.push({ itemId: entry.itemId, title: entry.title })
		if (found) for (const nodeId of entry.tags) places.push({ ...found, id: `${entry.itemId}>${nodeId}`, nodeId })
	}
	for (const place of places) {
		if (!place.url && place.from && place.to <= place.from) {
			const source = librarySources.one(place.sourceId)
			const all = source ? [source.title, ...source.names].flatMap((n) => pages.get(sameName(n)) ?? []) : (pages.get(sameName(place.name)) ?? [])
			place.to = endOf(place.from, all)
		}
	}
	return { places, unread }
})

/** Every place, by the node it teaches. */
const byNode = computed('lifeboard:library-places', () => {
	const out = new Map<string, Place[]>()
	const add = (place: Place) => out.set(place.nodeId, [...(out.get(place.nodeId) ?? []), place])
	const replaced = new Set(libraryLinks.all().flatMap((l) => (l.itemId ? [`${l.itemId}>${l.nodeId}`] : [])))
	for (const place of cited.get().places) if (!replaced.has(place.id)) add(place)
	for (const { id, ...link } of libraryLinks.all()) {
		const source = librarySources.one(link.sourceId)
		if (source) add({ ...link, id, linkId: id, kind: source.kind, name: source.title, url: source.url })
	}
	return out
})

export const placesOf = (nodeId: string): readonly Place[] => byNode.get().get(nodeId) ?? []
/** The sources that teach a skill grown from these nodes. */
export const teaching = (roots: string): Set<string> => new Set([...grownFrom(roots)].flatMap((id) => placesOf(id).map((p) => p.sourceId)))
/** The sources that teach what grows from a node, the ones that teach the most of it first. */
export function sourcesUnder(nodeId: string): { place: Place; skills: number }[] {
	const under = new Map<string, { place: Place; nodes: Set<string> }>()
	for (const id of grownFrom(nodeId)) {
		if (id === nodeId) continue
		for (const place of placesOf(id)) {
			const key = place.sourceId || sameName(place.name)
			const had = under.get(key)
			if (had) had.nodes.add(id)
			else under.set(key, { place, nodes: new Set([id]) })
		}
	}
	return [...under.values()].map(({ place, nodes }) => ({ place, skills: nodes.size })).sort((a, b) => b.skills - a.skills)
}
export const placesIn = (sourceId: string): Place[] =>
	[...byNode.get().values()]
		.flat()
		.filter((p) => p.sourceId === sourceId)
		.sort((a, b) => a.from - b.from)

/** Books the syllabi cite that aren't in the Library, the most cited first; with `roots`, for the skills that grow from them. */
export function missingBooks(roots = ''): { name: string; count: number }[] {
	const count = new Map<string, { name: string; count: number }>()
	for (const { sourceId, url, name, nodeId } of cited.get().places) {
		if (sourceId || url || (roots && !grownFrom(roots).has(nodeId))) continue
		const had = count.get(sameName(name))
		count.set(sameName(name), { name: had?.name ?? name, count: (had?.count ?? 0) + 1 })
	}
	return [...count.values()].sort((a, b) => b.count - a.count)
}

/** Citations nobody could read, for the person to put right. */
export const unreadCitations = (): readonly { itemId: string; title: string }[] => cited.get().unread

export const nodeName = (nodeId: string): string => titleCase(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.name ?? '') || nodeId

/** Where in its source a place is, in words: `ch. 1, p. 28–29`, `1:30–2:10`, or a heading. */
export function sayWhere(place: Pick<Place, 'kind' | 'chapter' | 'from' | 'to' | 'heading'>): string {
	if (place.kind === 'video') return saySpan(place.from, place.to)
	if (place.kind === 'article') return place.heading
	return [place.chapter && `ch. ${place.chapter}`, sayPages(place.from, place.to)].filter(Boolean).join(', ')
}

/** The file's pages for a book's printed ones. */
export const filePages = (source: Source, from: number, to: number): { from: number; to: number } => ({ from: Math.max(1, from + source.offset), to: Math.max(1, Math.max(from, to) + source.offset) })
