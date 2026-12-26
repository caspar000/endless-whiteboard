import { react } from '@lifeboard/canvas'
import { PLAIN_KIND, type ItemSource, type SourceEntry } from '@lifeboard/node-kit'
import { ListFilter } from 'lucide-react'
import { entriesOfList, isPartial, noteOf, readShown } from './library'
import { fileOf } from './model'
import { LIST_TYPE, type ListProps } from './props'
import { savedLists } from './store'

export const LISTS_EXTENSION_ID = 'lifeboard.lists'
export const LISTS_SOURCE_ID = 'lists'

const NONE: readonly SourceEntry[] = []

/** What a list shows now. Read reactively. */
export function entriesOf(listId: string): readonly SourceEntry[] {
	const list = savedLists.one(listId)
	return list ? entriesOfList(list) : NONE
}

/** Reads what a list shows while a card does, and more of it when its filter asks for more. Returns the release. */
export function watchList(listId: string): () => void {
	let reading = ''
	let release = () => {}
	const stop = react(`lifeboard:watch-list:${listId}`, () => {
		const list = savedLists.one(listId)
		const wanted = list ? JSON.stringify([list.from, list.filter?.only]) : ''
		if (wanted === reading) return
		reading = wanted
		release()
		release = list ? readShown(list) : () => {}
	})
	return () => {
		stop()
		release()
	}
}

/** Each list, for a backlog to collect, a randomizer to draw from or a ranking to sort. Offered on every board. */
export const listsSource: ItemSource = {
	id: LISTS_SOURCE_ID,
	label: 'Lists',
	icon: ListFilter,
	extensionId: LISTS_EXTENSION_ID,
	choices: () =>
		Object.values(savedLists.get())
			.map((list) => ({ id: list.listId, label: list.name, group: '' }))
			.sort((a, b) => a.label.localeCompare(b.label)),
	choice: (listId) => {
		const list = savedLists.one(listId)
		return list ? { id: listId, label: list.name, group: '' } : null
	},
	entries: entriesOf,
	kind: (listId) => {
		const list = savedLists.one(listId)
		return list ? { ...list.kind, tag: '' } : PLAIN_KIND
	},
	watch: watchList,
	// The server's lists hold each thing once, by an id of its own, and may have two of a name.
	distinct: (listId) => {
		const list = savedLists.one(listId)
		return !!list && fileOf(list.from) === null
	},
	partial: (listId) => {
		const list = savedLists.one(listId)
		return !!list && isPartial(list)
	},
	emptyNote: (listId) => {
		const list = savedLists.one(listId)
		return list ? noteOf(list) : null
	},
	fromShape: { types: [LIST_TYPE], choiceOf: (shape) => (shape.props as ListProps).listId || null },
}
