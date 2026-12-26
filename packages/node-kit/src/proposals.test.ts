import { beforeEach, describe, expect, it } from 'vitest'
import { setBoardBridge } from './boardBridge'
import { clearOperationRegistry, defineOperation, ok, registerOperation, runOperation, type OperationContext } from './operations'
import { acceptProposal, openProposals, proposals, rejectProposal, runForAgent } from './proposals'

const done: string[] = []
const ctx = { editor: null, boards: {} } as unknown as OperationContext

beforeEach(() => {
	done.length = 0
	proposals.replace({})
	clearOperationRegistry()
	setBoardBridge({} as Parameters<typeof setBoardBridge>[0])
	registerOperation(
		defineOperation({
			id: 'test.rename',
			title: 'Rename',
			description: '',
			params: { to: { type: 'string', description: '', required: true } },
			propose: (_ctx, { to }) => (to === 'bad' ? { refuse: 'Not that.' } : to === 'same' ? null : { title: 'Rename it', changes: [`To ${to}`] }),
			run: async (c, { to }) => {
				done.push(`${to}${c.accepted ? ' accepted' : ''}${c.agent ? ' agent' : ''}`)
				return ok({ to })
			},
		})
	)
})

describe('what an agent proposes', () => {
	it('waits, and runs once it is accepted', async () => {
		expect(await runForAgent('test.rename', ctx, { to: 'x' })).toMatchObject({ ok: true, data: { proposed: 'Rename it', changes: ['To x'] } })
		// Asked again, it is still one question.
		await runForAgent('test.rename', ctx, { to: 'x' })
		expect(done).toEqual([])
		expect(openProposals()).toHaveLength(1)
		await acceptProposal(openProposals()[0]!.id, null)
		expect(done).toEqual(['x accepted'])
		expect(openProposals()).toEqual([])
	})

	it('goes without a trace when rejected, refused or not needed', async () => {
		await runForAgent('test.rename', ctx, { to: 'x' })
		rejectProposal(openProposals()[0]!.id)
		expect(await runForAgent('test.rename', ctx, { to: 'bad' })).toEqual({ ok: false, error: 'Not that.' })
		expect(await runForAgent('test.rename', ctx, {})).toMatchObject({ ok: false })
		expect(done).toEqual([])
		await runForAgent('test.rename', ctx, { to: 'same' })
		expect(done).toEqual(['same agent'])
		expect(openProposals()).toEqual([])
	})

	it('asks nothing of a person', async () => {
		await runOperation('test.rename', ctx, { to: 'x' })
		expect(done).toEqual(['x'])
	})
})
