import { acceptProposal, getOperation, openProposals, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { registerTreeSource, replaceTreeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { practiceOperations } from './operations'
import { setBefore } from './before'
import { skillState, standing, testOf, testWriter } from './skills'
import { practiceFields, practiceLog, practiceSkills, skillNotes } from './store'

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

	it('describes any node, and a branch only that', async () => {
		await data('practice.teach', { skill: 'root', about: 'Everything done with a deck.' })
		expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(skillNotes('root')).toMatchObject({ about: 'Everything done with a deck.', aboutBy: 'claude', aboutFrom: '' })
		expect(await error('practice.teach', { skill: 'root', test: 'Ten clean' })).toContain('nothing to tick by hand')
		const read = await data('practice.read', { skill: 'root' })
		expect(read).toMatchObject({ type: 'branch', standing: '0 of 2 unlocked', about: 'Everything done with a deck.', aboutFrom: 'made up', inReach: ['Mechanic’s Grip'] })
		expect(read).not.toHaveProperty('drill')
	})

	it('tells where a skill stands', async () => {
		expect(await data('practice.read', { skill: 'Classic Pass' })).toMatchObject({ id: 'pass', passes: 0, test: 'Ten clean' })
		expect(await data('practice.read', { find: 'grip' })).toMatchObject({ skills: [{ id: 'grip' }] })
		expect(await data('practice.read')).toMatchObject({ trees: ['Cards'], latest: [] })
	})

	it('proposes what was learnt before, and accepted it is in the log', async () => {
		const accept = async () => expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(await data('practice.before', { skills: ['Classic Pass: solid'], prerequisites: true, day: '2026-01-02' })).toMatchObject({
			proposed: 'Set how far 2 skills are',
			changes: ['As of 2026-01-02', 'Classic Pass: Solid instead of Locked', 'Mechanic’s Grip: Unlocked instead of Available'],
		})
		expect(practiceLog.all()).toEqual([])
		await accept()
		expect(['pass', 'grip'].map(skillState)).toEqual(['solid', 'unlocked'])
		expect(practiceLog.all()).toMatchObject([{ by: 'claude', day: '2026-01-02', minutes: 0 }])

		// Said again, it replaces what was said, down as well as up.
		await data('practice.before', { skills: ['Classic Pass: 2 passes', 'grip: none'] })
		expect(openProposals()[0]!.changes).toEqual(['Classic Pass: 2 passes instead of Solid', 'Mechanic’s Grip: no longer set as Unlocked'])
		await accept()
		expect(practiceLog.all()).toHaveLength(1)
		expect(await data('practice.read', { skill: 'pass' })).toMatchObject({ passes: 2, standing: '2 of 3', learntBefore: expect.stringContaining('2 passes') })
		expect(skillState('grip')).toBe('available')
	})

	it('sets a whole branch but for the skills named, and practises its tree first', async () => {
		practiceFields.replace({})
		await data('practice.before', { skills: ['root: mastered', 'Classic Pass: none'] })
		expect(openProposals()[0]!.changes).toEqual(['Start practising Cards', 'Mechanic’s Grip: Mastered instead of Available'])
		expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(practiceFields.all()).toHaveLength(1)
		expect(['grip', 'pass'].map(skillState)).toEqual(['mastered', 'available'])
	})

	it('refuses a stage it doesn’t know, a day to come and what is so already', async () => {
		expect(await error('practice.before', { skills: ['Classic Pass: good'] })).toContain('skill: solid')
		expect(await error('practice.before', { skills: ['Classic Pass'] })).toContain('skill: solid')
		expect(await error('practice.before', { skills: ['Nothing: solid'] })).toContain('No practised skill')
		expect(await error('practice.before', { skills: ['Classic Pass: solid'], day: '2999-01-01' })).toContain('YYYY-MM-DD')
		setBefore(new Map([['pass', 'solid']]))
		expect(await error('practice.before', { skills: ['Classic Pass: solid'] })).toContain('that far already')
	})

	it('keeps what is set by hand on a day in one entry, and drops it when all is taken back', () => {
		setBefore(new Map([['grip', 'unlocked']]))
		setBefore(new Map([['pass', 10]]))
		expect(practiceLog.all()).toHaveLength(1)
		expect(skillState('pass')).toBe('mastered')
		setBefore(new Map([['pass', null], ['grip', null]]))
		expect(practiceLog.all()).toEqual([])
	})

	it('counts something shown to people as done, and theory as known', () => {
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', 'Cards', '', 'root'), node('show', 'First Show', '- node: [root]\n- manual: Perform it for 3 people'), node('facts', 'History', '- node: [root]\n- manual: Know it', 'theory')] } })
		expect(standing('show')).toBeNull()
		setBefore(new Map([['show', 'mastered'], ['facts', 'solid']]))
		expect(standing('show')).toMatchObject({ met: true, caption: 'Done' })
		expect(standing('facts')).toMatchObject({ met: true, caption: 'Known' })
	})
})
