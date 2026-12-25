/// <reference path="./foliate-js.d.ts" />
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { FoliateTocItem } from 'foliate-js/view.js'
import { openBook } from './openBook'
import { openPdf } from './pdfjs'

/** A page of a PDF, as an agent reads it: its words, or a picture of it when a scan has none. */
export interface PageText {
	/** The file's page, from 1. */
	page: number
	text: string
	image?: { mediaType: string; data: string }
}

/** Fewer letters than this is a scan with a page number at most. */
const TOO_FEW = 40
/** Wide enough to read small print from. */
const PICTURE_WIDTH = 1100

/** Pages of a PDF, a scanned page as a picture while `pictures` last. Throws words for a person when it can't be read. */
export async function readPages(file: Blob, from: number, to: number, pictures: number): Promise<{ pages: PageText[]; pageCount: number }> {
	const task = await openPdf(await file.arrayBuffer())
	try {
		const doc = await task.promise
		const pages: PageText[] = []
		let left = pictures
		for (let n = Math.max(1, from); n <= Math.min(to, doc.numPages); n++) {
			const page = await doc.getPage(n)
			const content = await page.getTextContent()
			const text = content.items
				.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
				.join('')
				.trim()
			const image = text.replace(/\s/g, '').length < TOO_FEW && left > 0 ? await picture(doc, n) : null
			if (image) left--
			pages.push({ page: n, text, ...(image ? { image } : {}) })
			page.cleanup()
		}
		return { pages, pageCount: doc.numPages }
	} finally {
		await task.destroy()
	}
}

async function picture(doc: PDFDocumentProxy, n: number): Promise<PageText['image'] | null> {
	const page = await doc.getPage(n)
	const viewport = page.getViewport({ scale: PICTURE_WIDTH / page.getViewport({ scale: 1 }).width })
	const canvas = document.createElement('canvas')
	canvas.width = Math.ceil(viewport.width)
	canvas.height = Math.ceil(viewport.height)
	const canvasContext = canvas.getContext('2d')
	if (!canvasContext) return null
	await page.render({ canvas, canvasContext, viewport }).promise
	return { mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.8).replace(/^[^,]*,/, '') }
}

export interface ChapterText {
	/** Every heading of the book's contents, in order. */
	contents: string[]
	/** The chapter found, by its own name; '' when none was asked for or found. */
	chapter: string
	text: string
}

/** A chapter of a book without fixed pages, by its name or number in the contents. */
export async function readChapter(file: File, chapter: string): Promise<ChapterText> {
	const book = await openBook(file)
	const toc: FoliateTocItem[] = []
	const walk = (items: readonly FoliateTocItem[] | undefined) => items?.forEach((item) => (toc.push(item), walk(item.subitems)))
	walk(book.toc)
	const contents = toc.map((t) => t.label?.trim() ?? '').filter(Boolean)
	const at = chapter ? findChapter(toc.map((t) => t.label ?? ''), chapter) : -1
	const start = at < 0 ? null : await book.resolveHref?.(toc[at]!.href ?? '')
	if (!start) return { contents, chapter: '', text: '' }

	// To where the next entry of the contents begins, which may be in the same file or some files on.
	const next = toc[at + 1]?.href ? await book.resolveHref?.(toc[at + 1]!.href!) : null
	const last = next ? next.index : start.index
	const parts: string[] = []
	for (let i = start.index; i <= last; i++) {
		const doc = await book.sections?.[i]?.createDocument?.()
		if (!doc) continue
		const from = i === start.index ? placeOf(start.anchor?.(doc)) : null
		const to = next && i === next.index ? placeOf(next.anchor?.(doc)) : null
		// The next chapter starts this file: none of it is this one's.
		if (next && i === next.index && !to && i !== start.index) break
		const root = doc.body ?? doc.documentElement
		const range = doc.createRange()
		range.selectNodeContents(root)
		if (from) range.setStartBefore(from)
		if (to) range.setEndBefore(to)
		parts.push(wordsOf(range.cloneContents()))
	}
	return { contents, chapter: toc[at]!.label?.trim() ?? '', text: parts.filter(Boolean).join('\n\n') }
}

const placeOf = (anchor: Element | Range | number | null | undefined): Node | null =>
	anchor && typeof anchor === 'object' ? ('startContainer' in anchor ? anchor.startContainer : anchor.nodeName.toLowerCase() === 'body' ? null : anchor) : null

/** An entry of the contents by a chapter's number, `3` for "Chapter 3" or "3. Controls", or by words of its name. */
export function findChapter(labels: readonly string[], asked: string): number {
	const want = asked.trim().toLowerCase()
	const number = new RegExp(`^\\W*(chapter|ch\\.?)?\\s*${want.replace(/[^\p{L}\p{N}]/gu, '.')}\\b`, 'i')
	const byNumber = labels.findIndex((l) => number.test(l.trim()))
	if (byNumber >= 0) return byNumber
	return labels.findIndex((l) => l.toLowerCase().includes(want))
}

const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, tr, figcaption, dt, dd'
function wordsOf(fragment: DocumentFragment): string {
	const blocks = [...fragment.querySelectorAll(BLOCKS)].filter((b) => !b.querySelector(BLOCKS))
	const from = blocks.length ? blocks.map((b) => b.textContent ?? '') : [fragment.textContent ?? '']
	return from
		.map((t) => t.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n')
}
