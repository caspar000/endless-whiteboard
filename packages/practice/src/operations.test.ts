import { acceptProposal, getOperation, openProposals, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { registerTreeSource, replaceTreeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { practiceOperations } from './operations'
import { standing, testOf, testWriter } from './skills'
import { practiceFields, practiceLog, practiceSkills } from './store'

const node = (nodeId: string, name: string, requires: string, kind = 'skill') => ({ nodeId, name, kind, icon: '', sector: '', ring: '', requires })
registerTreeSource({ id: 'practice', standing })
for (const op of practiceOperations) if (!getOperation(op.id)) registerOperation(op)
setBoardBridge({ list: async () => [], open: async () => null, editorFor: () => null } as unknown as BoardBridge)

const run = (id: string, args: object = {}) => runForAgent(id, { editor: null } as OperationContext, args)
const data = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	if (!result.ok) throw new Error(result.error)
	return result.data as Record<string, unknown>
}
const error = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	return result.ok ? '' : result.error
}

beforeEach(() => {
	practiceLog.replace({})
	practiceSkills.replace({})
	replaceTreeDefs({
		cards: {
			treeId: 'cards',
			name: 'Cards',
			nodes: [node('root', 'Cards', '', 'root'), node('grip', 'Mechanic’s Grip', '- node: [root]\n- manual: Ten clean'), node('pass', 'Classic Pass', '- node: [grip]\n- manual: Ten clean')],
		},
	})
	practiceFields.replace({ cards: { id: 'cards', at: 1 } })
})

describe('Practice for the agent', () => {
	it('writes down what was said, and the skill follows it', async () => {
		await data('practice.log', { minutes: 20, skills: ['Classic Pass'], cold: ['mechanic’s grip: 9'], day: '2026-01-02', note: 'Calm' })
		expect(practiceLog.all()).toHaveLength(1)
		expect(practiceLog.all()[0]).toMatchObject({ by: 'claude', minutes: 20, note: 'Calm', items: [{ nodeId: 'grip', kind: 'cold', tries: '1111111110' }, { nodeId: 'pass', kind: 'free' }] })
	})

	it('refuses what it cannot place, and writes nothing', async () => {
		expect(await error('practice.log', { minutes: 5, skills: ['pass thing'] })).toContain('Close: Classic Pass')
		expect(await error('practice.log', { minutes: 5, cold: ['Classic Pass: 11'] })).toContain('10 tries')
		expect(await error('practice.log', { minutes: 5, cold: ['Classic Pass'] })).toContain('skill: clean tries')
		expect(await error('practice.log', { minutes: 5, skills: ['Classic Pass'], day: 'yesterday' })).toContain('YYYY-MM-DD')
		expect(practiceLog.all()).toEqual([])
	})

	it('proposes a test, which counts once accepted and says where it is from', async () => {
		expect(await data('practice.teach', { skill: 'Classic Pass', test: 'Ten with no flash', source: 'Card College 3' })).toMatchObject({ proposed: 'Classic Pass' })
		expect(testOf('pass')).toBe('Ten clean')
		const [proposal] = openProposals()
		expect(proposal!.changes).toEqual(['Test: Ten with no flash', 'From Card College 3'])
		expect((await acceptProposal(proposal!.id, null)).ok).toBe(true)
		expect(testOf('pass')).toBe('Ten with no flash')
		expect(testWriter('pass')).toEqual({ by: 'claude', from: 'Card College 3' })
		expect(openProposals()).toEqual([])
	})

	it('tells where a skill stands', async () => {
		expect(await data('practice.read', { skill: 'Classic Pass' })).toMatchObject({ id: 'pass', passes: 0, test: 'Ten clean' })
		expect(await data('practice.read', { find: 'grip' })).toMatchObject({ skills: [{ id: 'grip' }] })
		expect(await data('practice.read')).toMatchObject({ trees: ['Cards'], latest: [] })
	})
})
