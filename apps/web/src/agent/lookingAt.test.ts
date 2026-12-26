import { closePanel, openPanel, registerExtension, setBoardInFront, type BoardPanel } from '@lifeboard/node-kit'
import type { Editor } from '@lifeboard/canvas'
import { expect, it } from 'vitest'
import { lookingAt } from './lookingAt'

it('tells the agent about the panel beside the board, and where it is', () => {
	const icon = (() => null) as unknown as BoardPanel['icon']
	const group = { id: 'g', label: 'G', icon }
	registerExtension({ id: 'test.look', name: 'Look', nodes: [], panels: [{ id: 'look.board', label: 'Look', icon, group, shows: () => true, Component: () => null, agentContext: (board, path) => `beside ${board.name}: ${path}` }] })
	setBoardInFront({ id: 'b', name: 'Cards', editor: {} as Editor })
	openPanel('look.board', 'log')
	expect(lookingAt()).toEqual(['beside Cards: log'])
	closePanel()
	expect(lookingAt()).toEqual([])
})
