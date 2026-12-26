import { getOpenPanel, openPanel, openWindow } from '@lifeboard/node-kit'
import { sayWhere, type Place } from './places'
import { putOnBoard, type Source } from './store'

export const SOURCE_WINDOW = 'library.source'
export const LIBRARY_PAGE = 'library'
export const LIBRARY_PANEL = 'library.board'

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

export const pathToSource = (id: string): string => `source/${encodeURIComponent(id)}`
/** A source's own page: beside the board, where the board has a Library. */
export const goToSource = (id: string): void => {
	if (!openPanel(LIBRARY_PANEL, pathToSource(id))) window.location.hash = `#/${LIBRARY_PAGE}/${pathToSource(id)}`
}

/** The same for one just added from ⌘K or a window: it belongs to the board it was added at. */
export function goToAdded(id: string): void {
	goToSource(id)
	const open = getOpenPanel()
	if (open?.panel.id === LIBRARY_PANEL) putOnBoard(id, open.board.id)
}
