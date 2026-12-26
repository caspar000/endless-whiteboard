import { replaceTreeDefs } from '@lifeboard/skill-tree'
import { replaceItems } from '@lifeboard/syllabus'
import { beforeEach, describe, expect, it } from 'vitest'
import { filePages, missingBooks, placesIn, placesOf, sayWhere, unreadCitations } from './places'
import { BLANK_LINK, BLANK_SOURCE, deleteSource, editSource, libraryLinks, librarySources, type Source } from './store'

const item = (itemId: string, title: string, tags: string[], more: { medium?: string; url?: string } = {}) => ({ itemId, title, kind: 'Study', medium: 'book', tags, childRule: 'all', children: [], ...more })
const source = (id: string, more: Partial<Source>): Source => ({ ...BLANK_SOURCE, id, kind: 'book', title: id, at: 1, ...more })

beforeEach(() => {
	librarySources.replace({})
	libraryLinks.replace({})
	replaceTreeDefs({})
	const items = [
		item('i/break', 'The little-finger break (Card College 1, ch. 1, p. 28)', ['break']),
		item('i/control', 'Controls (Card College 1, ch. 3, p. 35)', ['control', 'break']),
		item('i/odd', 'p. 9', ['break']),
		item('i/video', 'Charlier cut', ['cut'], { medium: 'video', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90' }),
		item('i/album', 'Kind of Blue', ['cut'], { medium: 'album', url: 'https://example.com/blue' }),
	]
	replaceItems(Object.fromEntries(items.map((i) => [i.itemId, i])))
})

describe('where a skill is taught', () => {
	it('is read from what its syllabus cites, up to the next page cited', () => {
		expect(placesOf('break').map((p) => [p.name, p.what, sayWhere(p), p.kind])).toEqual([
			['Card College 1', 'The little-finger break', 'ch. 1, p. 28–35', 'paper'],
			['Card College 1', 'Controls', 'ch. 3, p. 35–38', 'paper'],
		])
		expect(placesOf('cut').map((p) => [p.kind, sayWhere(p)])).toEqual([['video', 'from 1:30']])
		expect(missingBooks()).toEqual([{ name: 'Card College 1', count: 3 }])
		expect(unreadCitations().map((u) => u.itemId)).toEqual(['i/odd'])
	})

	it('belongs to a source by any of its names', () => {
		librarySources.put(source('cc', { title: 'Card College Volume One', offset: 12 }))
		expect(placesIn('cc')).toEqual([])
		editSource('cc', { names: ['card college 1'] })
		expect(placesIn('cc').map((p) => [p.nodeId, p.kind, p.name])).toEqual([
			['break', 'book', 'Card College Volume One'],
			['break', 'book', 'Card College Volume One'],
			['control', 'book', 'Card College Volume One'],
		])
		expect(missingBooks()).toEqual([])
		expect(filePages(librarySources.one('cc')!, 28, 35)).toEqual({ from: 40, to: 47 })
	})

	it('can be put right, which replaces what is cited for that skill alone', () => {
		librarySources.put(source('cc', { title: 'Card College 1' }))
		libraryLinks.put({ ...BLANK_LINK, id: 'l', sourceId: 'cc', nodeId: 'break', from: 36, to: 37, itemId: 'i/control' })
		expect(placesOf('break').map(sayWhere)).toEqual(['ch. 1, p. 28–35', 'p. 36–37'])
		expect(placesOf('control').map(sayWhere)).toEqual(['ch. 3, p. 35–38'])
		deleteSource('cc')
		expect(libraryLinks.all()).toEqual([])
		expect(placesOf('break')).toHaveLength(2)
	})
})
