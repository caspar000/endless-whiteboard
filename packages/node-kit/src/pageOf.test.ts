import { expect, it } from 'vitest'
import { pageOf } from './pageOf'

it('gives a list in parts that fit, and every part has something in it', () => {
	const all = ['aa', 'bb', 'x'.repeat(50), 'cc']
	expect(pageOf(all, 0, 30)).toEqual({ shown: ['aa', 'bb'], next: 2 })
	expect(pageOf(all, 2, 30)).toEqual({ shown: [all[2]], next: 3 })
	expect(pageOf(all, 3, 30)).toEqual({ shown: ['cc'] })
	expect(pageOf(all)).toEqual({ shown: all })
	expect(pageOf(all, 9)).toEqual({ shown: [] })
})

it('fits when it is written out over lines too', () => {
	const row = (i: number) => ({ id: `cards/${i}`, title: 'A title', tags: ['cards/a', 'cards/b'], done: false })
	const { shown } = pageOf(Array.from({ length: 2_000 }, (_, i) => row(i)))
	const sent = JSON.stringify({ syllabi: [{ items: shown }] }, null, 2)
	expect(sent.length).toBeLessThan(48_000)
	expect(sent.length).toBeGreaterThan(30_000)
})
