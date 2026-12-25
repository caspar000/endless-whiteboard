import { afterEach, describe, expect, it } from 'vitest'
import { closeWindow, getOpenWindows, minimiseWindow, openWindow } from './windows'

afterEach(() => getOpenWindows().forEach((w) => closeWindow(w.id)))

describe('extension windows', () => {
	it('opens each once, the last opened in front', () => {
		openWindow('a.one', { node: 'x' })
		openWindow('a.two')
		openWindow('a.one', { node: 'y' })
		expect(getOpenWindows()).toEqual([
			{ id: 'a.two', params: {}, minimised: false },
			{ id: 'a.one', params: { node: 'y' }, minimised: false },
		])
	})

	it('comes back to the front when it is restored', () => {
		openWindow('a.one')
		openWindow('a.two')
		minimiseWindow('a.one')
		expect(getOpenWindows().map((w) => w.id)).toEqual(['a.one', 'a.two'])
		minimiseWindow('a.one', false)
		expect(getOpenWindows().map((w) => [w.id, w.minimised])).toEqual([
			['a.two', false],
			['a.one', false],
		])
	})
})
