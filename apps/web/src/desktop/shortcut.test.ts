import { expect, it } from 'vitest'
import { globalShortcut } from './shortcut'

const press = (code: string, keys: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) =>
	globalShortcut({ code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...keys })

it('names the keys the way the desktop app registers them', () => {
	expect(press('KeyN', { ctrlKey: true, altKey: true })).toBe('ctrl+alt+n')
	expect(press('Digit1', { metaKey: true, shiftKey: true })).toBe('shift+cmd+1')
	expect(press('Space', { altKey: true })).toBe('alt+space')
	expect(press('F5', { ctrlKey: true })).toBe('ctrl+f5')
})

it('takes nothing that would get in the way of typing', () => {
	expect(press('KeyN')).toBeNull()
	expect(press('KeyN', { shiftKey: true })).toBeNull()
	expect(press('AltLeft', { altKey: true })).toBeNull()
})
