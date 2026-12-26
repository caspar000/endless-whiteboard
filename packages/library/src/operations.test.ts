import type { OperationContext } from '@lifeboard/node-kit'
import { replaceTreeDefs } from '@lifeboard/skill-tree'
import { replaceItems } from '@lifeboard/syllabus'
import { beforeEach, describe, expect, it } from 'vitest'
import { libraryOperations } from './operations'
import { filePages, placesOf } from './places'
import { BLANK_SOURCE, libraryLinks, librarySources, type Source } from './store'

const item = (itemId: string, title: string, tags: string[]) => ({ itemId, title, kind: 'Study', medium: 'book', tags, childRule: 'all', children: [] })
const source = (id: string, more: Partial<Source>): Source => ({ ...BLANK_SOURCE, id, kind: 'book', title: id, at: 1, ...more })
const ctx = { agent: true } as unknown as OperationContext

const op = (id: string) => libraryOperations.find((o) => o.id === id)!
const propose = (args: object) => op('library.edit').propose!(ctx, args as never)
const run = (id: string, args: object) => op(id).run(ctx, args as never)

beforeEach(() => {
	libraryLinks.replace({})
	replaceTreeDefs({})
	const items = [item('i/tilt', 'Tilt (Card College 2, ch. 17, p. 299)', ['tilt']), item('i/grip', 'Thurston grip (Cards as Weapons, p. 28)', ['grip']), item('i/loose', 'Loosening up (Cards as Weapons, p. 55)', ['loose'])]
	replaceItems(Object.fromEntries(items.map((i) => [i.itemId, i])))
	librarySources.replace({})
	librarySources.put(source('two', { title: 'Card College Volume 2', pageCount: 257 }), source('jay', { title: 'Cards As Weapons{Ricky Jay}(1988) libgen.li', pageCount: 135 }), source('shelf', { kind: 'paper', title: 'On paper' }))
})

describe('what the agent may propose of a source', () => {
	it('is a name its syllabus uses, which it finds under what no source is called', async () => {
		expect(placesOf('tilt')[0]!.sourceId).toBe('two')
		expect(await run('library.find', {})).toMatchObject({ data: { citedButNotFound: [{ name: 'Cards as Weapons', citations: 2 }] } })

		const args = { source: 'jay', title: 'Cards as Weapons', author: 'Ricky Jay', names: ['Cards as Weapons'] }
		expect(await propose(args)).toEqual({ title: 'Change Cards As Weapons{Ricky Jay}(1988) libgen.li in the Library', changes: ['Title: Cards as Weapons, as 2 citations have it', 'Author: Ricky Jay'] })
		expect(placesOf('grip')[0]!.sourceId).toBe('')
		await run('library.edit', args)
		expect(librarySources.one('jay')).toMatchObject({ title: 'Cards as Weapons', author: 'Ricky Jay', names: [] })
		expect(placesOf('grip')[0]!.sourceId).toBe('jay')
	})

	it('is where its printed pages are, even in a file that starts in the middle of the book', async () => {
		const args = { source: 'Card College 2', printed: 299, file: 60 }
		expect(await propose(args)).toMatchObject({ changes: ['Page numbers: the page with 299 printed on it is page 60 of the file'] })
		await run('library.edit', args)
		expect(filePages(librarySources.one('two')!, 299, 300)).toEqual({ from: 60, to: 61 })
		expect(await run('library.find', {})).toMatchObject({ data: { sources: expect.arrayContaining([expect.objectContaining({ id: 'two', pages: 'the file’s first page counts as printed page 240, its last, page 257, as 496' })]) } })
		expect(await propose(args)).toEqual({ refuse: 'Nothing to change: Card College Volume 2 already has all of that.' })
	})

	it('keeps the title a syllabus cites it by as one of its names', async () => {
		await run('library.edit', { source: 'two', title: 'Card College, the second' })
		expect(librarySources.one('two')!.names).toEqual(['Card College Volume 2'])
		expect(placesOf('tilt')[0]!.sourceId).toBe('two')
	})

	it('is refused when it makes no sense', async () => {
		const refused = async (args: object) => (await propose(args)) as { refuse: string }
		expect((await refused({ source: 'jay', names: ['Card College 2'] })).refuse).toBe('Card College Volume 2 already goes by "Card College 2".')
		expect((await refused({ source: 'two', printed: 299 })).refuse).toMatch(/together/)
		expect((await refused({ source: 'two', printed: 299, file: 300 })).refuse).toMatch(/from 1 to 257/)
		expect((await refused({ source: 'shelf', printed: 1, file: 1 })).refuse).toMatch(/only a PDF/)
		expect((await refused({ source: 'nothing' })).refuse).toMatch(/Nothing in the Library/)
	})
})
