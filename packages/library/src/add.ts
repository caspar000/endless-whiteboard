import { detectBookFormat, extractBookInfo, titleFromFileName } from '@lifeboard/book-reader'
import { getAssetBridge, getNetworkBridge, newRecordId } from '@lifeboard/node-kit'
import { readArticle, readBlocks, type Block } from './article'
import { BLANK_SOURCE, editSource, librarySources, type Source } from './store'
import { readVideo } from './video'

/** Ways into the Library. Each gives back the source's id, or throws with words for the person. */

/** The server's own limit for a file. */
const MAX_FILE = 200 * 1024 * 1024
const MAX_PICTURES = 30

function put(source: Partial<Source> & Pick<Source, 'kind' | 'title'>): string {
	const id = newRecordId()
	librarySources.put({ ...BLANK_SOURCE, ...source, id, at: Date.now() })
	return id
}

/** A book's file, or a video of your own. `into` gives a book on paper its file. */
export async function addFile(file: File, into?: string): Promise<string> {
	if (file.size > MAX_FILE) throw new Error(`${file.name} is over 200 MB, the most the server takes.`)
	if (/^video\//.test(file.type)) {
		const fileSrc = await getAssetBridge().store(file)
		return put({ kind: 'video', title: file.name.replace(/\.[^.]+$/, ''), fileSrc, fileName: file.name })
	}
	const format = detectBookFormat(file.name)
	if (!format) throw new Error(`${file.name} isn’t a book or a video the Library can open. It takes PDF, EPUB, MOBI, FB2, CBZ and CBR files, and videos.`)
	const fileSrc = await getAssetBridge().store(file)
	const same = librarySources.all().find((s) => s.fileSrc === fileSrc)
	if (same && !into) return same.id
	const seed = titleFromFileName(file.name)
	const id = into ?? put({ kind: 'book', title: seed, fileSrc, fileName: file.name, format })
	if (into) editSource(into, { kind: 'book', fileSrc, fileName: file.name, format })
	void describe(id, file, seed)
	return id
}

/** What the file says of itself, once it has been read: only over what nobody has written since. */
async function describe(id: string, file: File, seed: string): Promise<void> {
	const format = detectBookFormat(file.name)
	if (!format) return
	try {
		const info = await extractBookInfo(file, format)
		const coverSrc = info.cover ? await getAssetBridge().store(info.cover) : ''
		const now = librarySources.one(id)
		if (!now) return
		editSource(id, {
			...(info.title && now.title === seed ? { title: info.title } : {}),
			...(info.author && !now.author ? { author: info.author } : {}),
			pageCount: info.pageCount,
			...(coverSrc && !now.coverSrc ? { coverSrc } : {}),
		})
	} catch (error) {
		console.error(`Could not read what ${file.name} says of itself`, error)
	}
}

/** A book whose file is stored already: one on a board. */
export function addBook(book: { fileSrc: string; fileName: string; format: string; title: string; author: string; coverSrc: string; pageCount: number }): string {
	const same = librarySources.all().find((s) => s.fileSrc === book.fileSrc)
	if (same) return same.id
	const { fileSrc, fileName, title, author, coverSrc, pageCount } = book
	return put({ kind: 'book', title: title || titleFromFileName(fileName), author, fileSrc, fileName, coverSrc, pageCount, format: detectBookFormat(fileName) ?? 'pdf' })
}

export const addPaper = (title: string, author = ''): string => put({ kind: 'paper', title, author })

/** A video or an article, by its address. */
export async function addAddress(address: string): Promise<string> {
	const url = /^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`
	const video = readVideo(url)
	const same = librarySources.all().find((s) => s.url && (video ? readVideo(s.url)?.id === video.id : s.url === url))
	if (same) return same.id
	if (!video) return addArticle(url)
	const said = video.host === 'youtube' ? await getNetworkBridge()?.getText(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${video.id}`)}`) : null
	let about: { title?: unknown; author_name?: unknown } = {}
	try {
		if (said?.ok) about = JSON.parse(said.text) as typeof about
	} catch {
		// The video plays without its name.
	}
	return put({ kind: 'video', url, title: typeof about.title === 'string' ? about.title : 'Untitled video', author: typeof about.author_name === 'string' ? about.author_name : '' })
}

async function addArticle(url: string): Promise<string> {
	const page = await getNetworkBridge()?.getText(url)
	if (!page?.ok) throw new Error(page?.reason === 'failed' ? `That page couldn’t be read: ${page.message}` : 'Saving an article needs your server, which reads the page for you.')
	const { title, author, blocks } = readArticle(page.text, page.url)
	if (!blocks.some((b) => b.kind === 'text')) throw new Error('No article was found on that page. It may only load with scripts, or ask for a login.')
	const files: string[] = []
	const kept: Block[] = []
	for (const block of blocks) {
		if (block.kind !== 'picture') {
			kept.push(block)
			continue
		}
		// Many sites let no other page read their pictures. The words are saved without them.
		const picture = files.length < MAX_PICTURES ? await getNetworkBridge()?.getBlob(block.src!) : null
		if (!picture || !/^image\/(?!svg)/.test(picture.type)) continue
		const src = await getAssetBridge().store(picture)
		files.push(src)
		kept.push({ ...block, src })
	}
	const fileSrc = await getAssetBridge().store(new Blob([JSON.stringify(kept)], { type: 'application/json' }))
	return put({ kind: 'article', title, author, url, fileSrc, files })
}

export async function loadArticle(source: Source): Promise<Block[] | null> {
	const blob = await getAssetBridge().getBlob(source.fileSrc)
	if (!blob) return null
	try {
		return readBlocks(JSON.parse(await blob.text()))
	} catch {
		return null
	}
}
