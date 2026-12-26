import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ Menu: {}, clipboard: {}, shell: {} }))

const { menuTemplate } = await import('./menu.ts')
const { contextMenuFor } = await import('./contextMenu.ts')

const labels = (items: MenuItemConstructorOptions[]) => items.map((item) => item.label ?? item.role ?? item.type)

it('gives no two menu items the same key', () => {
	const template = menuTemplate({ command: () => {}, chooseServer: () => {}, quickCapture: () => {}, showWindow: () => {}, checkForUpdates: () => {} })
	const keys = template
		.flatMap((top) => (Array.isArray(top.submenu) ? top.submenu : []))
		.flatMap((item) => item.accelerator ?? [])
	expect(new Set(keys).size).toBe(keys.length)
})

const params = (over: Partial<ContextMenuParams>) =>
	({
		isEditable: false,
		linkURL: '',
		mediaType: 'none',
		misspelledWord: '',
		dictionarySuggestions: [],
		selectionText: '',
		editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true },
		...over,
	}) as ContextMenuParams

it('offers what the right click landed on, and nothing on nothing', () => {
	const contents = {} as WebContents
	expect(contextMenuFor(params({}), contents)).toEqual([])
	expect(labels(contextMenuFor(params({ selectionText: 'word' }), contents))).toEqual(['Look Up', 'separator', 'copy'])
	expect(labels(contextMenuFor(params({ linkURL: 'https://example.com' }), contents))).toEqual(['Open Link', 'Copy Link'])
	expect(contextMenuFor(params({ linkURL: 'file:///etc/passwd' }), contents)).toEqual([])
	expect(labels(contextMenuFor(params({ isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the'] }), contents))).toEqual([
		'the',
		'Learn Spelling',
		'separator',
		'cut',
		'copy',
		'paste',
		'pasteAndMatchStyle',
		'selectAll',
	])
})
