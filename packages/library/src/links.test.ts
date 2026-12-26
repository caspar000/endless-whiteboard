import { findChapter } from '@lifeboard/book-reader'
import { describe, expect, it } from 'vitest'
import { linkTo, readLink } from './links'

describe('a link to a place in a source', () => {
	it('is read back as it was written', () => {
		for (const spot of [{ from: 28, to: 31, within: '' }, { from: 28, to: 28, within: '' }, { from: 0, to: 0, within: 'Life & work/2' }, { from: 0, to: 0, within: '' }]) {
			expect(readLink(linkTo('a b', spot))).toEqual({ sourceId: 'a b', ...spot })
		}
		expect(readLink('#/practice/log')).toBeNull()
		expect(readLink('https://example.com/library/read/x')).toBeNull()
	})
})

it('finds a chapter by its number before its words', () => {
	const contents = ['Preface to chapter 3', 'Chapter 1', '2. Breaks', 'Chapter 3: Controls', '13 Forces']
	expect(findChapter(contents, '3')).toBe(3)
	expect(findChapter(contents, '2')).toBe(2)
	expect(findChapter(contents, 'forces')).toBe(4)
	expect(findChapter(contents, '9')).toBe(-1)
})
