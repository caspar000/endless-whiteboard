import { expect, it } from 'vitest'
import { pageOf } from './pageOf'

it('gives a list in parts that fit, and every part has something in it', () => {
	const all = ['aa', 'bb', 'x'.repeat(50), 'cc']
	expect(pageOf(all, 0, 10)).toEqual({ shown: ['aa', 'bb'], next: 2 })
	expect(pageOf(all, 2, 10)).toEqual({ shown: [all[2]], next: 3 })
	expect(pageOf(all, 3, 10)).toEqual({ shown: ['cc'] })
	expect(pageOf(all)).toEqual({ shown: all })
	expect(pageOf(all, 9)).toEqual({ shown: [] })
})
