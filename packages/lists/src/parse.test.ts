import { describe, expect, it } from 'vitest'
import { idOf, listOf, readItems, withItems, type OwnItem } from './own'
import { parseFile, parseText, rowsOf } from './parse'

describe('reading what someone pastes or drops', () => {
	it('takes a title, a creator and a year from each line', () => {
		expect(parseText('Mirror — Andrei Tarkovsky — 1975\n\nThe Good, the Bad and the Ugly\r\nLate Spring\tOzu\t1949')).toEqual({
			kind: null,
			items: [{ title: 'Mirror', creator: 'Andrei Tarkovsky', year: 1975 }, { title: 'The Good, the Bad and the Ugly' }, { title: 'Late Spring', creator: 'Ozu', year: 1949 }],
		})
	})

	it('splits quoted cells that hold commas, quotes and line breaks', () => {
		expect(rowsOf('a,"b, ""c""\nd",e\r\n,,\nf', ',')).toEqual([['a', 'b, "c"\nd', 'e'], ['f']])
	})

	it('reads Letterboxd’s export: scores out of five, and the day it was logged is not its year', () => {
		const { kind, items } = parseFile('\uFEFFDate,Name,Year,Letterboxd URI,Rating\n2024-01-02,Stalker,1979,https://boxd.it/1,4.5\n2024-01-03,Cats,2019,https://boxd.it/2,\n')
		expect(kind).toBe('films')
		expect(items).toEqual([{ title: 'Stalker', year: 1979, score: 90, url: 'https://boxd.it/1' }, { title: 'Cats', year: 2019, url: 'https://boxd.it/2' }])
	})

	it('makes a filter of a column that repeats itself, and of no other', () => {
		const rows = ['Title;Director;Genres;Runtime (mins);Notes', 'A;X;Drama, War;90;one', 'B;Y;Drama;91;two', 'C;Z;Comedy;92;three', 'D;Z;War;93;four']
		const { items } = parseFile(rows.join('\n'))
		expect(items.map((item) => item.fields)).toEqual([{ Genres: ['Drama', 'War'] }, { Genres: ['Drama'] }, { Genres: ['Comedy'] }, { Genres: ['War'] }])
		expect(listOf(items).index.fields).toEqual([{ id: 'Genres', label: 'Genres', noun: 'genres', options: [{ name: 'Drama', count: 2 }, { name: 'War', count: 2 }, { name: 'Comedy', count: 1 }] }])
	})

	it('reads a file with no heading row as titles, creators and years, commas and dashes in them kept', () => {
		expect(parseFile('"Paris, Texas",Wim Wenders,1984\nMirror — a film,1975').items).toEqual([{ title: 'Paris, Texas', creator: 'Wim Wenders', year: 1984 }, { title: 'Mirror — a film', year: 1975 }])
	})

	it('drops an address that isn’t a web page’s', () => {
		expect(parseFile('Title,Link,Cover\nA,javascript:alert(1),data:text/html;x\n').items).toEqual([{ title: 'A' }])
		expect(readItems({ items: [{ title: 'A', url: 'javascript:alert(1)' }, { creator: 'no title' }, 3] })).toEqual([{ title: 'A' }])
	})
})

describe('an item’s id', () => {
	it('is what it is: its title, creator and year, however they are spelled', () => {
		const film: OwnItem = { title: 'Late Spring', creator: 'Yasujirō Ozu', year: 1949 }
		expect(idOf({ ...film, title: 'late spring', creator: 'Yasujiro Ozu', score: 90 })).toBe(idOf(film))
		expect(idOf({ ...film, year: 1950 })).not.toBe(idOf(film))
		expect(idOf({ title: '!!!' })).not.toBe(idOf({ title: '???' }))
		expect(withItems([film], [{ ...film, title: 'LATE SPRING' }, { title: 'Mirror' }]).map((item) => item.title)).toEqual(['Late Spring', 'Mirror'])
	})

	it('is different for 200,000 different items', () => {
		expect(new Set(Array.from({ length: 200_000 }, (_, i) => idOf({ title: `Film ${i}` }))).size).toBe(200_000)
	})
})
