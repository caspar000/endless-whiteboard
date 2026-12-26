import { coerceArgs, createOperationContext, fail, getOperation, getVisibleOperations, ok, runOperation, type JsonValue, type OperationContext, type OperationResult } from './operations'
import { extensionStore, newRecordId, type StoreRecord } from './stores'

/**
 * What an agent wants to change and may not change itself: an operation with a `propose` is written down
 * here when an agent calls it, with what it would do in words, and runs when the person accepts it. A
 * person running the same operation from ⌘K just runs it.
 */
export interface Proposal extends StoreRecord {
	operation: string
	args: Record<string, string | number | boolean | string[]>
	/** What it would do, in a line: `Change 3 nodes of Cardistry`. */
	title: string
	/** Each change, in a line of its own. */
	changes: string[]
	at: number
}

/** The app keeps this one itself: any extension's operation may put something in it. */
export const proposals = extensionStore<Proposal>('ext.lifeboard.proposals', (r) =>
	typeof r.id === 'string' && typeof r.operation === 'string' && r.args && typeof r.args === 'object'
		? {
				id: r.id,
				operation: r.operation,
				args: r.args as Proposal['args'],
				title: typeof r.title === 'string' ? r.title : r.operation,
				changes: Array.isArray(r.changes) ? r.changes.filter((c): c is string => typeof c === 'string') : [],
				at: typeof r.at === 'number' ? r.at : 0,
			}
		: null
)

/** Those still to be decided, the oldest first: a later one may build on it. */
export const openProposals = (): Proposal[] => [...proposals.all()].sort((a, b) => a.at - b.at)

/** Runs an operation for an agent: at once, or as a proposal for one that asks first. */
export async function runForAgent(id: string, ctx: OperationContext, raw: unknown): Promise<OperationResult> {
	const op = getOperation(id)
	const agent: OperationContext = { ...ctx, agent: true }
	if (!op?.propose || !getVisibleOperations().includes(op)) return runOperation(id, agent, raw)
	const coerced = coerceArgs(op.params, raw)
	if (!coerced.ok) return fail(coerced.error)
	try {
		const proposed = await op.propose(agent, coerced.args as never)
		if (!proposed) return runOperation(id, agent, raw)
		if ('refuse' in proposed) return fail(proposed.refuse)
		const same = openProposals().find((p) => p.operation === id && JSON.stringify(p.args) === JSON.stringify(coerced.args))
		if (!same) proposals.put({ id: newRecordId(), operation: id, args: coerced.args, title: proposed.title, changes: [...proposed.changes], at: Date.now() })
		return ok({
			proposed: proposed.title,
			changes: [...proposed.changes] as JsonValue[],
			next: 'Nothing has changed yet. The user sees this in Lifeboard and accepts or rejects it. Tell them what you proposed and go on without waiting. Do not call it again.',
		})
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error))
	}
}

/** Does what was proposed. One that no longer can be done stays, with the reason given back. */
export async function acceptProposal(id: string, editor: OperationContext['editor']): Promise<OperationResult> {
	const proposal = proposals.one(id)
	const ctx = createOperationContext(editor)
	if (!proposal) return fail('It has been decided already.')
	if (!ctx) return fail('Lifeboard is still starting up. Try again in a moment.')
	const result = await runOperation(proposal.operation, { ...ctx, accepted: true }, proposal.args)
	if (result.ok) proposals.remove(id)
	return result
}

export const rejectProposal = (...ids: string[]): void => proposals.remove(...ids)
