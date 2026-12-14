import { describe, expect, it } from 'vitest'
import { fakeEditor, makeShape } from './fakeEditor'
import { readPropertyLayout } from './layout'
import {
	adoptVaultLayouts,
	autoLayoutFor,
	readSavedLayouts,
	removeSavedLayout,
	replaceLayoutLibrary,
	saveLayout,
	setSavedLayoutAuto,
} from './layoutLibrary'

const layout = { rows: [{ left: [{ kind: 'property' as const, property: 'name' }] }] }
const props = (values: Record<string, unknown>) => ({ 'lifeboard:props': values })

describe('saved layouts', () => {
	it('live on the board: save, replace by name ignoring case, remove', () => {
		const board = fakeEditor()
		saveLayout(board.editor, 'Event card', layout, ['price'])
		saveLayout(board.editor, 'event CARD', { rows: [] }, ['price'])
		expect(readSavedLayouts(board.editor)).toEqual([
			{ name: 'event CARD', layout: { rows: [] }, properties: ['price'], auto: false },
		])
		expect(readSavedLayouts(fakeEditor().editor)).toEqual([])
		removeSavedLayout(board.editor, 'event CARD')
		expect(readSavedLayouts(board.editor)).toEqual([])
	})

	it('Auto applies to every card with exactly the same properties, and only one entry per set wins', () => {
		const board = fakeEditor({
			shapes: {
				'shape:a': makeShape('shape:a', props({ name: 'A' })),
				'shape:b': makeShape('shape:b', props({ name: 'B' })),
				'shape:c': makeShape('shape:c', props({ name: 'C', price: 3 })),
			},
		})
		saveLayout(board.editor, 'Named', layout, ['name'])
		saveLayout(board.editor, 'Other', { rows: [] }, ['name'])
		setSavedLayoutAuto(board.editor, 'Other', true)
		setSavedLayoutAuto(board.editor, 'Named', true)

		expect(readSavedLayouts(board.editor).map((s) => [s.name, s.auto])).toEqual([
			['Named', true],
			['Other', false],
		])
		expect(readPropertyLayout(board.shape('shape:a'))).toEqual(layout)
		expect(readPropertyLayout(board.shape('shape:b'))).toEqual(layout)
		expect(readPropertyLayout(board.shape('shape:c'))).toBeNull()
		expect(autoLayoutFor(readSavedLayouts(board.editor), ['name'])?.name).toBe('Named')
		expect(autoLayoutFor(readSavedLayouts(board.editor), ['name', 'price'])).toBeUndefined()
	})

	it('cannot be automatic without properties to match', () => {
		const board = fakeEditor()
		saveLayout(board.editor, 'Bare', layout, [])
		setSavedLayoutAuto(board.editor, 'Bare', true)
		expect(readSavedLayouts(board.editor)[0]!.auto).toBe(false)
	})

	it('takes the old vault-wide entries its own cards carry, once', () => {
		replaceLayoutLibrary([
			{ name: 'Here', layout },
			{ name: 'Elsewhere', layout: { rows: [] } },
		])
		const board = fakeEditor({
			shapes: { 'shape:a': makeShape('shape:a', { ...props({ name: 'A' }), 'lifeboard:propLayout': layout }) },
		})
		adoptVaultLayouts(board.editor)
		expect(readSavedLayouts(board.editor)).toEqual([{ name: 'Here', layout, properties: ['name'], auto: false }])

		removeSavedLayout(board.editor, 'Here')
		adoptVaultLayouts(board.editor)
		expect(readSavedLayouts(board.editor)).toEqual([])
		replaceLayoutLibrary([])
	})
})
