import type { BookFormat } from '@lifeboard/book-reader'
import { extensionStore, type StoreRecord } from '@lifeboard/node-kit'

/** What the Library keeps, saved to the vault record by record (`Extension.stores`). */

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** `paper` is a book on your shelf: a title and pages to look up. */
export type SourceKind = 'book' | 'paper' | 'video' | 'article'
export const SOURCE_KINDS: readonly SourceKind[] = ['book', 'paper', 'video', 'article']
const FORMATS: readonly BookFormat[] = ['pdf', 'epub', 'mobi', 'fb2', 'cbz', 'cbr']

export interface Source extends StoreRecord {
	kind: SourceKind
	title: string
	author: string
	/** The names a syllabus cites it by, besides its title. */
	names: string[]
	/** Its file: a book, a video of your own, or an article's words (`article.ts`). */
	fileSrc: string
	fileName: string
	format: BookFormat
	coverSrc: string
	/** An article's pictures, named here so the clean-up of files knows them. */
	files: string[]
	/** What to add to a printed page number for the file's page. */
	offset: number
	pageCount: number
	/** Where reading the whole of it left off. */
	location: string
	/** Where it is on the web. */
	url: string
	/** Claude may read it. */
	read: boolean
	/** The boards it was put on, by id. What teaches a skill on a board's tree is listed there without. */
	boards: string[]
	at: number
}

export const librarySources = extensionStore<Source>('ext.library.sources', (r) => {
	const kind = SOURCE_KINDS.find((k) => k === r.kind)
	return kind
		? {
				id: str(r.id),
				kind,
				title: str(r.title),
				author: str(r.author),
				names: strs(r.names),
				fileSrc: str(r.fileSrc),
				fileName: str(r.fileName),
				format: FORMATS.find((f) => f === r.format) ?? 'pdf',
				coverSrc: str(r.coverSrc),
				files: strs(r.files),
				offset: Math.round(num(r.offset)),
				pageCount: num(r.pageCount),
				location: str(r.location),
				url: str(r.url),
				read: r.read !== false,
				boards: strs(r.boards),
				at: num(r.at),
			}
		: null
})

/** A place in a source that teaches a skill, put there by you or Claude. Those a syllabus cites are read from it (`places.ts`). */
export interface Link extends StoreRecord {
	sourceId: string
	/** The skill's node. */
	nodeId: string
	/** What is there, when the skill's own name doesn't say. */
	what: string
	chapter: string
	/** Printed pages of a book, or seconds of a video. 0 for none. */
	from: number
	to: number
	/** An article's section, by its heading. */
	heading: string
	/** A place in a book without pages (an EPUB's CFI). */
	location: string
	/** The syllabus item whose citation this replaces. */
	itemId: string
	by: 'you' | 'claude'
}

export const libraryLinks = extensionStore<Link>('ext.library.links', (r) =>
	str(r.sourceId) && str(r.nodeId)
		? {
				id: str(r.id),
				sourceId: str(r.sourceId),
				nodeId: str(r.nodeId),
				what: str(r.what),
				chapter: str(r.chapter),
				from: Math.max(0, num(r.from)),
				to: Math.max(0, num(r.to)),
				heading: str(r.heading),
				location: str(r.location),
				itemId: str(r.itemId),
				by: r.by === 'claude' ? 'claude' : 'you',
			}
		: null
)

export const BLANK_SOURCE: Omit<Source, 'id' | 'kind' | 'title' | 'at'> = {
	author: '',
	names: [],
	fileSrc: '',
	fileName: '',
	format: 'pdf',
	coverSrc: '',
	files: [],
	offset: 0,
	pageCount: 0,
	location: '',
	url: '',
	read: true,
	boards: [],
}

export const BLANK_LINK: Omit<Link, 'id' | 'sourceId' | 'nodeId'> = { what: '', chapter: '', from: 0, to: 0, heading: '', location: '', itemId: '', by: 'you' }

export const sourcesByTitle = (): Source[] => [...librarySources.all()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))

export function editSource(id: string, patch: Partial<Omit<Source, 'id'>>): void {
	const source = librarySources.one(id)
	if (source) librarySources.put({ ...source, ...patch })
}

export function putOnBoard(id: string, boardId: string, on = true): void {
	const had = librarySources.one(id)?.boards ?? []
	if (had.includes(boardId) !== on) editSource(id, { boards: on ? [...had, boardId] : had.filter((b) => b !== boardId) })
}

export function deleteSource(id: string): void {
	libraryLinks.remove(...libraryLinks.all().filter((l) => l.sourceId === id).map((l) => l.id))
	librarySources.remove(id)
}
