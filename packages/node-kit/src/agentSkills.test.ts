import { beforeEach, describe, expect, it } from 'vitest'
import { agentSkills, agentSkillUses, clearAgentSkills, findAgentSkill, keepAgentSkill, newerAgentSkill, registerAgentSkill, removeAgentSkill, saveAgentSkill, setAgentSkillChat, setAgentSkillOn } from './agentSkills'
import { setBoardBridge } from './boardBridge'
import { clearOperationRegistry, operationManifest, registerOperation, type OperationContext } from './operations'
import { agentSkillOperations } from './ops/agentSkill'
import { acceptProposal, openProposals, proposals, runForAgent } from './proposals'

const ctx = { editor: null, boards: {} } as unknown as OperationContext
const asked = (text: string, at: number, chat: string | null = null): OperationContext => ({ ...ctx, asked: { text, at, chat } })
const ship = (text: string) => registerAgentSkill({ id: 'trees', name: 'Trees', when: 'Make a tree.', load: async () => text }, 'test')
const open = (skill: string, from = ctx) => runForAgent('agent.skill.open', from, { skill })
const review = { name: 'Weekly review', when: 'Sum up the week.', text: 'Read the journal.\nWrite five lines.' }

beforeEach(() => {
	clearAgentSkills()
	proposals.replace({})
	clearOperationRegistry()
	setBoardBridge({} as Parameters<typeof setBoardBridge>[0])
	for (const op of agentSkillOperations) registerOperation(op)
	ship('Grow it.')
})

describe('agent skills', () => {
	it('tells the agent the ones that are on, and opens the person’s words over the app’s', async () => {
		const id = await saveAgentSkill(review)
		const told = () => operationManifest().find((op) => op.id === 'agent.skill.open')!
		expect(told().description).toContain('- Trees: Make a tree.\n- Weekly review: Sum up the week.')
		expect(told().inputSchema.properties.skill?.enum).toEqual(['Trees', 'Weekly review'])
		expect(await open('trees')).toMatchObject({ data: { instructions: 'Grow it.' } })

		await saveAgentSkill({ name: 'Trees', when: 'Make a tree.', text: 'Prune it.' }, 'trees')
		expect(await open('Trees')).toMatchObject({ data: { instructions: 'Prune it.' } })

		setAgentSkillOn(id, false)
		expect(told().description).not.toContain('Weekly review')
		expect(await open('Weekly review')).toMatchObject({ ok: false, error: expect.stringContaining('switched') })
		setAgentSkillOn(id, true)
		expect(await open('Weekly review')).toMatchObject({ ok: true })
	})

	it('keeps a changed one when the app brings a newer version, and says so until the person decides', async () => {
		const trees = () => findAgentSkill('trees')!
		await saveAgentSkill({ name: 'Trees', when: 'Make a tree.', text: 'Mine.' }, 'trees')
		expect(await newerAgentSkill(trees())).toBeNull()
		ship('Grow it well.')
		expect(await open('Trees')).toMatchObject({ data: { instructions: 'Mine.' } })
		expect(await newerAgentSkill(trees())).toMatchObject({ text: 'Grow it well.' })
		await keepAgentSkill(trees())
		expect(await newerAgentSkill(trees())).toBeNull()
		removeAgentSkill('trees')
		expect(trees()).toMatchObject({ changed: false, on: true })
		expect(await open('Trees')).toMatchObject({ data: { instructions: 'Grow it well.' } })
	})

	it('is not changed once it says what the app says, and stays off when put back', async () => {
		await saveAgentSkill({ name: 'Trees', when: 'Make a tree.', text: 'Mine.' }, 'trees')
		setAgentSkillOn('trees', false)
		await saveAgentSkill({ name: 'Trees', when: 'Make a tree.', text: 'Grow it.' }, 'trees')
		expect(findAgentSkill('trees')).toMatchObject({ changed: false, on: false })
		removeAgentSkill('trees')
		expect(findAgentSkill('trees')).toMatchObject({ on: false })
	})

	it('writes down each message one was opened for, once, and only for an agent', async () => {
		await open('Trees', asked('Make a guitar tree', 1))
		await open('Trees', asked('Make a guitar tree', 1))
		await open('Trees', asked('Split Chords', 2, 'chat-1'))
		await open('Trees')
		expect(agentSkillUses('trees').map((use) => use.asked).sort()).toEqual(['Make a guitar tree', 'Split Chords', undefined])
		setAgentSkillChat(1, 'chat-0')
		expect(agentSkillUses().find((use) => use.askedAt === 1)?.chat).toBe('chat-0')
	})

	it('refuses two of one name, and an empty one', async () => {
		await saveAgentSkill(review)
		await expect(saveAgentSkill({ ...review, name: ' weekly REVIEW' })).rejects.toThrow('already')
		await expect(saveAgentSkill({ ...review, name: 'Other', text: ' ' })).rejects.toThrow('instructions')
	})
})

describe('an agent writing one', () => {
	const write = (args: Record<string, string | undefined>) => runForAgent('agent.skill.write', ctx, args)

	it('waits for the person', async () => {
		expect(await write(review)).toMatchObject({ ok: true, data: { proposed: 'Add the agent skill Weekly review' } })
		expect(agentSkills()).toHaveLength(1)
		await acceptProposal(openProposals()[0]!.id, null)
		expect(findAgentSkill('Weekly review')).toMatchObject({ when: 'Sum up the week.', builtIn: null })
	})

	it('changes a part, and says which lines go and come', async () => {
		await saveAgentSkill(review)
		expect(await write({ skill: 'Weekly review', old: 'five', new: 'three' })).toMatchObject({ data: { changes: ['Takes out: Write five lines.', 'Adds: Write three lines.'] } })
		await acceptProposal(openProposals()[0]!.id, null)
		expect(await open('Weekly review')).toMatchObject({ data: { instructions: 'Read the journal.\nWrite three lines.' } })
		for (const args of [{ old: 'nowhere', new: 'x' }, { old: 'e', new: 'x' }, { old: 'three' }, { name: 'Trees' }]) {
			expect(await write({ skill: 'Weekly review', ...args })).toMatchObject({ ok: false })
		}
		expect(await write({ skill: 'Trees', name: 'Bushes' })).toMatchObject({ ok: false, error: expect.stringContaining('keeps its name') })
	})
})
