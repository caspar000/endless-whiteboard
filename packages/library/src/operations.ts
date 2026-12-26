import { findChapter, readChapter, readPages } from '@lifeboard/book-reader'
import { commandFromOperation, defineOperation, fail, getAssetBridge, newRecordId, ok, type JsonValue, type OperationImage, type RegisteredOperation } from '@lifeboard/node-kit'
import { getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { addAddress, loadArticle } from './add'
import { sectionOf } from './article'
import { sameName } from './citations'
import { linkTo } from './links'
import { goToAdded, openSource } from './open'
import { filePages, missingBooks, nodeName, placesIn, placesOf, sayWhere, type Place } from './places'
import { BLANK_LINK, editSource, libraryLinks, librarySources, sourcesByTitle, type Source } from './store'

/** The Library for the agent: which sources there are, where a skill is taught, and the words of those pages. */

const MOST_PAGES = 12
const MOST_PICTURES = 5
const MOST_LETTERS = 40_000

const findSource = (asked: string): Source | undefined => {
	const want = sameName(asked)
	return librarySources.one(asked) ?? librarySources.all().find((s) => [s.title, ...s.names].some((n) => sameName(n) === want))
}
const noSource = (asked: string) => `Nothing in the Library is called "${asked}". It has: ${sourcesByTitle().map((s) => s.title).join(', ') || 'nothing yet'}.`

/** A skill of any tree, by its id or its name. */
export function findNode(asked: string): string | undefined {
	const { nodes } = treeGraph(getTreeDefs())
	if (nodes.has(asked)) return asked
	const want = sameName(asked)
	return [...nodes].find(([, n]) => sameName(n.def.name) === want)?.[0]
}
const noNode = (asked: string) => `No skill "${asked}" in the trees. skill.tree.read finds them by words.`

const SOURCE = { type: 'string', description: 'The source, by title, by a name it is cited by, or by id.', required: true } as const
const spotOf = (p: Place) => ({ from: p.from, to: p.to, within: p.kind === 'article' ? p.heading : p.chapter })

const sayPlace = (p: Place): JsonValue => ({
	source: p.name,
	...(p.sourceId ? { id: p.sourceId, link: linkTo(p.sourceId, spotOf(p)), mayRead: mayRead(librarySources.one(p.sourceId)!) } : { inLibrary: false, ...(p.url ? { url: p.url } : {}) }),
	kind: p.kind,
	where: sayWhere(p),
	...(p.what ? { what: p.what } : {}),
})
const mayRead = (s: Source) => s.read && (s.kind === 'article' || (s.kind === 'book' && !!s.fileSrc))

const CITE = 'Cite each fact with the link given here, as a markdown link named for the source and page, e.g. [Card College 1, p. 28](#/library/read/…). It opens that page for the user.'

export const openOperation = defineOperation({
	id: 'library.open',
	title: 'Open a source',
	description: 'Opens a book, video or article of the Library, where the person left off.',
	params: { source: { ...SOURCE, liveChoices: () => sourcesByTitle().map((s) => s.title) } },
	readOnly: true,
	run: async (_ctx, { source }) => {
		const found = findSource(source)
		if (!found) return fail(noSource(source))
		openSource(found)
		return ok({ id: found.id, title: found.title })
	},
})

export const addOperation = defineOperation({
	id: 'library.add-link',
	title: 'Add a video or article to the Library',
	description: 'Adds a YouTube or Vimeo video, or saves a copy of an article, by its address.',
	params: { url: { type: 'string', description: 'Its address.', required: true } },
	run: async (ctx, { url }) => {
		try {
			const id = await addAddress(url)
			// A person asked to add it and goes to it; an agent adding five leaves them where they are.
			if (!ctx.agent) goToAdded(id)
			return ok({ id, title: librarySources.one(id)?.title ?? '' })
		} catch (error) {
			return fail(error instanceof Error ? error.message : String(error))
		}
	},
})

export const libraryOperations: readonly RegisteredOperation[] = [
	openOperation,
	addOperation,
	defineOperation({
		id: 'library.find',
		title: 'Find where a skill is taught',
		description:
			'With skill: the pages, seconds or sections that teach it, by the user’s links and their syllabi’s citations. Without: every source in the Library, the names it is cited by, how its pages are numbered and whether you may read it; and the books the syllabi cite that no source goes by the name of. One of those may be here under another title: library.edit gives a source a name. Read pages with library.read.',
		params: { skill: { type: 'string', description: 'A skill of any tree, by name or node id.' } },
		readOnly: true,
		run: async (_ctx, { skill }) => {
			if (!skill) {
				const sources = sourcesByTitle().map((s) => ({
					id: s.id,
					title: s.title,
					...(s.author ? { author: s.author } : {}),
					...(s.names.length ? { alsoCitedAs: s.names } : {}),
					kind: s.kind,
					...(hasPages(s) ? { pages: sayNumbering(s) } : {}),
					mayRead: mayRead(s),
					teaches: new Set(placesIn(s.id).map((p) => p.nodeId)).size,
				}))
				return ok({ sources, citedButNotFound: missingBooks().map(({ name, count }) => ({ name, citations: count })) })
			}
			const nodeId = findNode(skill)
			if (!nodeId) return fail(noNode(skill))
			return ok({ skill: nodeName(nodeId), taught: placesOf(nodeId).map(sayPlace) })
		},
	}),
	defineOperation({
		id: 'library.read',
		title: 'Read a source',
		description: `Returns the words of a source: pages of a PDF by the numbers printed on them (up to ${MOST_PAGES} at a time), or a chapter of an EPUB, or an article whole or by section. A scanned page comes as a picture. ${CITE}`,
		params: {
			source: SOURCE,
			from: { type: 'number', description: 'First page, as printed in the book. For PDFs. When the number on the page you get is another one, put the numbering right with library.edit.' },
			to: { type: 'number', description: 'Last page. The first alone when left out.' },
			section: { type: 'string', description: 'A chapter of an EPUB, by number or name, or a heading of an article. Left out for an EPUB, you get its contents.' },
		},
		readOnly: true,
		run: async (_ctx, args) => {
			const source = findSource(args.source)
			if (!source) return fail(noSource(args.source))
			if (!source.read) return fail(`The user has not let you read ${source.title}. They can switch "The agent may read it" on, on its page in the Library.`)
			if (source.kind === 'video') return fail(`${source.title} is a video, which can't be read. Link to it at the right second instead: ${linkTo(source.id, { from: 90 })} starts at 1:30.`)
			if (source.kind === 'paper') return fail(`${source.title} is on paper. Tell the user which pages to look up, or ask them to add its file to the Library.`)
			const about = { source: source.title, id: source.id }

			if (source.kind === 'article') {
				const blocks = await loadArticle(source)
				if (!blocks) return fail('Its saved copy could not be loaded.')
				const headings = blocks.flatMap((b) => (b.kind === 'heading' ? [b.text] : []))
				const at = args.section ? findChapter(headings, args.section) : -1
				if (args.section && at < 0) return fail(`No section "${args.section}". Sections: ${headings.join(', ')}.`)
				const range = at < 0 ? { from: 0, to: blocks.length } : sectionOf(blocks, headings[at]!)!
				const text = blocks.slice(range.from, range.to).filter((b) => b.kind !== 'picture').map((b) => (b.kind === 'heading' ? `## ${b.text}` : b.kind === 'item' ? `- ${b.text}` : b.text)).join('\n\n')
				return ok({ ...about, link: linkTo(source.id, { within: headings[at] ?? '' }), sections: headings, ...cut(text), cite: CITE })
			}

			const blob = await getAssetBridge().getBlob(source.fileSrc)
			if (!blob) return fail(`The file of ${source.title} isn't on this device and the server couldn't be reached for it.`)
			if (source.format === 'cbz' || source.format === 'cbr') return fail(`${source.title} is all pictures, which this can't read yet.`)
			if (source.format !== 'pdf') {
				const read = await readChapter(new File([blob], source.fileName), args.section ?? '')
				if (args.section && !read.chapter) return fail(`No chapter "${args.section}". Contents: ${read.contents.join(', ')}.`)
				if (!read.chapter) return ok({ ...about, contents: read.contents, next: 'Read a chapter by naming it in section.' })
				return ok({ ...about, chapter: read.chapter, link: linkTo(source.id, { within: read.chapter }), ...cut(read.text), cite: CITE })
			}
			if (!args.from) return fail('Give the page to start from, as printed in the book.')
			const last = Math.min(Math.max(args.from, args.to ?? args.from), args.from + MOST_PAGES - 1)
			const range = filePages(source, args.from, last)
			const { pages, pageCount } = last + source.offset < 1 ? { pages: [], pageCount: source.pageCount } : await readPages(blob, range.from, range.to, MOST_PICTURES)
			if (!pages.length) return fail(`${source.title} has no page ${args.from}: ${sayNumbering({ ...source, pageCount })}. If the book’s own numbers say otherwise, library.edit puts them right.`)
			const images: OperationImage[] = pages.flatMap((p) => (p.image ? [p.image] : []))
			let nth = 0
			return ok(
				{
					...about,
					pages: pages.map((p) => {
						const printed = p.page - source.offset
						return { page: printed, link: linkTo(source.id, { from: printed }), ...(p.image ? { picture: ++nth } : p.text ? { text: p.text } : { text: '', scanned: 'A scanned page. Ask for it by itself to see it.' }) }
					}),
					...(args.to && args.to > last ? { more: `Only ${MOST_PAGES} pages at a time. Go on from page ${last + 1}.` } : {}),
					cite: CITE,
				},
				images
			)
		},
	}),
	defineOperation({
		id: 'library.edit',
		title: 'Change what the Library says of a source',
		description:
			'Proposes a source’s title, author, other names or page numbering, which the user accepts or rejects. One call for each source, with everything about it. A syllabus’s citations open a book only when it goes by the name they use, exactly as library.find lists it under citedButNotFound. The numbering is one pair: the number printed on a page, and that page’s place in the file. It sets every page, so read a page near the start and one near the end first and see that both agree.',
		params: {
			source: SOURCE,
			title: { type: 'string', description: 'Its title, in place of the one it has.' },
			author: { type: 'string', description: 'Its author, in place of the one it has.' },
			names: { type: 'string[]', description: 'Names it is cited by, added to those it has.' },
			printed: { type: 'number', description: 'The number printed on a page of a PDF. With file.' },
			file: { type: 'number', description: 'Which page of the file that is, the first being 1. With printed.' },
		},
		propose: (_ctx, args) => {
			const edit = editOf(args)
			return typeof edit === 'string' ? { refuse: edit } : { title: `Change ${edit.source.title} in the Library`, changes: edit.changes }
		},
		run: async (_ctx, args) => {
			const edit = editOf(args)
			if (typeof edit === 'string') return fail(edit)
			editSource(edit.source.id, edit.patch)
			return ok({ source: edit.patch.title ?? edit.source.title, changed: edit.changes, teaches: new Set(placesIn(edit.source.id).map((p) => p.nodeId)).size })
		},
	}),
	defineOperation({
		id: 'library.link',
		title: 'Link a skill to a source',
		description: 'Proposes that a place in a source teaches a skill, which the user accepts or rejects. Read the place first, so the link is right.',
		params: {
			source: SOURCE,
			skill: { type: 'string', description: 'The skill, by name or node id.', required: true },
			from: { type: 'number', description: 'First page as printed, or the second a video starts at.' },
			to: { type: 'number', description: 'Last page, or the second it ends at.' },
			section: { type: 'string', description: 'A chapter of a book or a heading of an article.' },
			what: { type: 'string', description: 'What is there, when the skill’s name doesn’t say.' },
		},
		propose: (_ctx, args) => {
			const source = findSource(args.source)
			const nodeId = findNode(args.skill)
			if (!source) return { refuse: noSource(args.source) }
			if (!nodeId) return { refuse: noNode(args.skill) }
			const where = sayWhere(placeFrom(source, args))
			return { title: `Link ${nodeName(nodeId)}`, changes: [`${source.title}${where ? `, ${where}` : ''}${args.what ? `: ${args.what}` : ''}`] }
		},
		run: async (_ctx, args) => {
			const source = findSource(args.source)
			const nodeId = findNode(args.skill)
			if (!source || !nodeId) return fail(source ? noNode(args.skill) : noSource(args.source))
			const { from, to, chapter, heading } = placeFrom(source, args)
			libraryLinks.put({ ...BLANK_LINK, id: newRecordId(), sourceId: source.id, nodeId, from, to, chapter, heading, what: args.what ?? '', by: 'claude' })
			return ok({ linked: nodeName(nodeId), source: source.title })
		},
	}),
]

const hasPages = (source: Source) => source.kind === 'book' && source.format === 'pdf'

/** How a PDF's printed numbers and its pages go together. */
function sayNumbering({ offset, pageCount }: Pick<Source, 'offset' | 'pageCount'>): string {
	const first = `the file’s first page counts as printed page ${1 - offset}`
	return pageCount ? `${first}, its last, page ${pageCount}, as ${pageCount - offset}` : first
}

interface EditArgs {
	source: string
	title?: string
	author?: string
	names?: string[]
	printed?: number
	file?: number
}

/** What an edit changes, in words too; or why it can't be made. */
function editOf(args: EditArgs): { source: Source; patch: Partial<Omit<Source, 'id'>>; changes: string[] } | string {
	const source = findSource(args.source)
	if (!source) return noSource(args.source)
	const patch: Partial<Omit<Source, 'id'>> = {}
	const changes: string[] = []
	const title = args.title?.trim()
	const author = args.author?.trim()
	const own = [source.title, ...source.names, title ?? ''].map(sameName)
	const cited = new Map(missingBooks().map((b) => [sameName(b.name), b.count]))
	const finds = (name: string) => {
		const count = cited.get(sameName(name))
		return count ? `, as ${count === 1 ? '1 citation has it' : `${count} citations have it`}` : ''
	}
	const names = [...new Map((args.names ?? []).map((n) => [sameName(n), n.trim()])).entries()].filter(([same]) => same && !own.includes(same)).map(([, name]) => name)
	for (const name of [title ?? '', ...names]) {
		const other = name && librarySources.all().find((s) => s.id !== source.id && [s.title, ...s.names].some((n) => sameName(n) === sameName(name)))
		if (other) return `${other.title} already goes by "${name}".`
	}
	if (title && title !== source.title) {
		patch.title = title
		changes.push(`Title: ${title}${finds(title)}`)
		// What cites it by the old title still finds it.
		if (sameName(title) !== sameName(source.title) && placesIn(source.id).some((p) => p.by === 'syllabus')) patch.names = [...source.names, source.title]
	}
	if (author && author !== source.author) {
		patch.author = author
		changes.push(`Author: ${author}`)
	}
	if (names.length) {
		patch.names = [...(patch.names ?? source.names), ...names]
		changes.push(...names.map((name) => `Other name: ${name}${finds(name)}`))
	}
	const { printed, file } = args
	if (printed !== undefined || file !== undefined) {
		if (printed === undefined || file === undefined) return 'Give printed and file together: the number on a page, and which page of the file it is.'
		if (!hasPages(source)) return `${source.title} has no page numbers to set: only a PDF does.`
		if (!Number.isInteger(printed) || !Number.isInteger(file) || file < 1 || (source.pageCount && file > source.pageCount)) return `file is a page of the file, from 1 to ${source.pageCount || 'its last'}, and printed the whole number on it.`
		if (file - printed !== source.offset) {
			patch.offset = file - printed
			changes.push(`Page numbers: the page with ${printed} printed on it is page ${file} of the file`)
		}
	}
	return changes.length ? { source, patch, changes } : `Nothing to change: ${source.title} already has all of that.`
}

function placeFrom(source: Source, { from = 0, to = 0, section = '' }: { from?: number; to?: number; section?: string }) {
	const article = source.kind === 'article'
	return { kind: source.kind, from: Math.max(0, Math.round(from)), to: Math.max(0, Math.round(Math.max(from, to))), chapter: article ? '' : section, heading: article ? section : '' }
}

const cut = (text: string): { text: string } | { text: string; more: string } => (text.length > MOST_LETTERS ? { text: text.slice(0, MOST_LETTERS), more: 'The rest is cut. Ask for a smaller section.' } : { text })

const has = () => librarySources.all().length > 0
export const libraryCommands = [commandFromOperation(openOperation, { group: 'Library', when: has }), commandFromOperation(addOperation, { group: 'Library' })]
