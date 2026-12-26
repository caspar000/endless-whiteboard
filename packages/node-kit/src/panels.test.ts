import type { Editor } from '@lifeboard/canvas'
import { afterEach, describe, expect, it } from 'vitest'
import { getExtensionPage, registerExtension } from './extensions'
import { choosePanel, closePanel, getOpenPanel, openPanel, openPanelGroup, panelsHere, setBoardInFront, type BoardPanel, type ExtensionGroup } from './panels'
import { setExtensionEnabled } from './registry'

const icon = (() => null) as unknown as BoardPanel['icon']
const group: ExtensionGroup = { id: 'learning', label: 'Learning', icon }
/** The boards each has something for. */
const uses: Record<string, string[]> = { 'a.one': ['x'], 'b.two': ['x', 'y'] }
const panel = (id: string): BoardPanel => ({ id, label: id, icon, group, shows: (board) => uses[id]!.includes(board.id), Component: () => null })
registerExtension({ id: 'test.a', name: 'A', nodes: [], panels: [panel('a.one')], pages: [{ id: 'one', label: 'One', icon, group, Component: () => null }] })
registerExtension({ id: 'test.b', name: 'B', nodes: [], panels: [panel('b.two')] })
const front = (id: string) => setBoardInFront({ id, name: id, editor: {} as Editor })
const shown = () => getOpenPanel()?.panel.id

afterEach(() => {
	closePanel()
	setBoardInFront(null)
	setExtensionEnabled('test.b', true)
})

describe('panels beside a board', () => {
	it('are those with something for the board in front, of extensions that are on', () => {
		expect(panelsHere()).toEqual([])
		expect(openPanel('a.one')).toBe(false)
		front('x')
		expect(panelsHere().map((p) => p.id)).toEqual(['a.one', 'b.two'])
		setExtensionEnabled('test.b', false)
		expect(panelsHere().map((p) => p.id)).toEqual(['a.one'])
		expect(getExtensionPage('one')?.page.group).toBe(group)
	})

	it('stay open from board to board, with another of the group where that one has nothing', () => {
		front('x')
		openPanel('a.one')
		front('y')
		expect(shown()).toBe('b.two')
		front('z')
		expect(shown()).toBeUndefined()
		front('x')
		expect(shown()).toBe('a.one')
	})

	it('keep their place for each board', () => {
		front('x')
		openPanel('b.two', 'log')
		front('y')
		expect(getOpenPanel()?.path).toBe('')
		front('x')
		openPanel('a.one')
		openPanel('b.two')
		expect(getOpenPanel()?.path).toBe('log')
	})

	it('open by their group at the one last open', () => {
		front('x')
		openPanel('b.two')
		closePanel()
		openPanelGroup('learning')
		expect(shown()).toBe('b.two')
	})

	it('wait for their board after a reload', () => {
		choosePanel('a.one')
		expect(shown()).toBeUndefined()
		front('x')
		expect(shown()).toBe('a.one')
	})
})
