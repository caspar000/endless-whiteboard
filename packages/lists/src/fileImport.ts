import type { FileImport } from '@lifeboard/node-kit'
import { parseFile } from './parse'
import { LIST_TYPE } from './props'
import { makeList } from './store'

/** A CSV or TSV dropped on a board: a list named after it, on a card where it was dropped. */
export const listFileImport: FileImport = {
	extensions: ['csv', 'tsv'],
	onFile: async ({ editor, file, point }) => {
		const { items, kind } = parseFile(await file.text())
		if (!items.length) throw new Error(`Nothing in ${file.name} looks like a title.`)
		const { listId } = await makeList(file.name.replace(/\.[^.]+$/, ''), kind ?? 'items', items)
		editor.createShape({ type: LIST_TYPE, x: point.x, y: point.y, props: { listId } } as never)
	},
}
