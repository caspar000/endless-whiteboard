import { openWindow } from '@lifeboard/node-kit'
import { sayWhere, type Place } from './places'
import type { Source } from './store'

export const SOURCE_WINDOW = 'library.source'
export const LIBRARY_PAGE = 'library'

/** Opens a source where a skill is taught. */
export const openPlace = (place: Place): void =>
	openWindow(SOURCE_WINDOW, {
		source: place.sourceId,
		name: place.name,
		kind: place.kind,
		what: place.what,
		where: sayWhere(place),
		chapter: place.chapter,
		from: String(place.from),
		to: String(place.to),
		heading: place.heading,
		location: place.location,
		url: place.url,
		node: place.nodeId,
	})

/** Opens the whole of a source, where you left off. */
export const openSource = (source: Source): void => openWindow(SOURCE_WINDOW, { source: source.id, name: source.title, kind: source.kind, url: source.url })

export const goToSource = (id: string): void => {
	window.location.hash = `#/${LIBRARY_PAGE}/source/${encodeURIComponent(id)}`
}
