import { describe, expect, it, vi } from 'vitest'
import { extensionStore, filesIn } from './stores'

interface Entry {
	id: string
	text: string
}

const read = (raw: Record<string, unknown>): Entry | null => (typeof raw.id === 'string' && typeof raw.text === 'string' ? { id: raw.id, text: raw.text } : null)

describe('extensionStore', () => {
	it('saves only the records that changed', () => {
		const store = extensionStore('ext.test.entries', read)
		const saved = vi.fn()
		store.setPersistence(saved)
		store.put({ id: 'a', text: '1' }, { id: 'b', text: '1' })
		store.put({ id: 'a', text: '1' }, { id: 'b', text: '2' })
		store.put({ id: 'a', text: '1' })
		store.remove('a', 'nobody')
		expect(saved.mock.calls).toEqual([[['a', 'b']], [['b']], [['a']]])
		expect(store.all()).toEqual([{ id: 'b', text: '2' }])
	})

	it('loads what it can read, without saving it back', () => {
		const store = extensionStore('ext.test.loaded', read)
		const saved = vi.fn()
		store.setPersistence(saved)
		store.replace({ a: { id: 'a', text: 'kept', extra: 1 }, b: { id: 'b' }, c: 'nonsense' })
		expect(store.get()).toEqual({ a: { id: 'a', text: 'kept' } })
		expect(saved).not.toHaveBeenCalled()
	})

	it('refuses a key the server would refuse', () => {
		expect(() => extensionStore('ext.Practice.' as 'ext.a.b', read)).toThrow(/ext\./)
	})
})

describe('filesIn', () => {
	it('finds the files a record names at any depth', () => {
		const hash = 'a'.repeat(64)
		expect([...filesIn({ files: [{ src: `asset:${hash}` }], note: 'asset:short' })]).toEqual([hash])
	})
})
