import type { BookNodeProps } from '@lifeboard/book-reader'
import type { Editor } from '@lifeboard/canvas'
import { librarySources, type Source } from './store'

/** Books on a board, each file once. A book card and a source share their file, so adding one uploads nothing. */
export function booksOn(editor: Editor): BookNodeProps[] {
	// By type, which the store keeps an index of: a board asks this on every change.
	const books = new Map<string, BookNodeProps>()
	for (const shape of editor.store.query.records('shape', () => ({ type: { eq: 'node.book' } })).get()) {
		const book = shape.props as BookNodeProps
		if (book.fileSrc && !books.has(book.fileSrc)) books.set(book.fileSrc, book)
	}
	return [...books.values()]
}

export const sourceOfFile = (fileSrc: string): Source | undefined => librarySources.all().find((s) => s.fileSrc === fileSrc)
