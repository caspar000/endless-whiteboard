import { useValue } from '@lifeboard/canvas'
import { acceptProposal, closeWindow, openProposals, openWindow, rejectProposal, type ExtensionWindow, type Proposal } from '@lifeboard/node-kit'
import { ListChecks } from 'lucide-react'
import { useState } from 'react'
import { agentEditor } from '../agent/bridge'

/**
 * What Claude wants to change and may not change itself (node-kit's `proposals.ts`): a bar while anything
 * waits, in the agent's panel or, with that closed, over the board, and the window it opens, where each is accepted or rejected.
 */
const PROPOSALS_WINDOW = 'lifeboard.proposals'
export const openProposalsWindow = (): void => openWindow(PROPOSALS_WINDOW)

const say = (n: number) => (n === 1 ? 'The agent proposes a change' : `The agent proposes ${n} changes`)

export function ProposalsBar({ floating = false }: { floating?: boolean }) {
	const count = useValue('lifeboard:proposals-count', () => openProposals().length, [])
	if (!count) return null
	return (
		<div className={`lb-window-bar lb-proposals-open${floating ? ' lb-float' : ''}`}>
			<button type="button" className="lb-window-bar__open" onClick={openProposalsWindow}>
				<ListChecks size={15} aria-hidden="true" />
				<span className="lb-window-bar__title">{say(count)}</span>
			</button>
		</div>
	)
}

/** With the last one decided there is nothing more to see. */
const closeWhenDone = () => {
	if (!openProposals().length) closeWindow(PROPOSALS_WINDOW)
}

function Proposals() {
	const waiting = useValue('lifeboard:proposals', openProposals, [])
	const [problems, setProblems] = useState<Readonly<Record<string, string>>>({})
	const [busy, setBusy] = useState(false)
	/** In order, since a later one may build on an earlier. */
	const accept = async (those: readonly Proposal[]) => {
		setBusy(true)
		for (const { id } of those) {
			const result = await acceptProposal(id, agentEditor())
			setProblems((now) => ({ ...now, [id]: result.ok ? '' : result.error }))
		}
		setBusy(false)
		closeWhenDone()
	}
	const reject = (...ids: string[]) => {
		rejectProposal(...ids)
		closeWhenDone()
	}
	if (!waiting.length) return <p className="lb-proposals__none">Nothing is waiting. When the agent wants to change a tree, a test or a card, it asks you here first.</p>
	return (
		<div className="lb-proposals">
			{waiting.length > 1 && (
				<div className="lb-proposals__actions">
					<button type="button" className="lb-btn lb-btn--primary" disabled={busy} onClick={() => void accept(waiting)}>
						Accept all {waiting.length}
					</button>
					<button type="button" className="lb-btn" disabled={busy} onClick={() => reject(...waiting.map((p) => p.id))}>
						Reject all
					</button>
				</div>
			)}
			{waiting.map((proposal) => (
				<section key={proposal.id} aria-label={proposal.title}>
					<h3>{proposal.title}</h3>
					<Changes lines={proposal.changes} />
					{problems[proposal.id] && (
						<p className="lb-proposals__problem" role="alert">
							It can’t be done now: {problems[proposal.id]}
						</p>
					)}
					<div className="lb-proposals__actions">
						<button type="button" className="lb-btn lb-btn--primary" disabled={busy} onClick={() => void accept([proposal])}>
							Accept
						</button>
						<button type="button" className="lb-btn" disabled={busy} onClick={() => reject(proposal.id)}>
							Reject
						</button>
					</div>
				</section>
			))}
		</div>
	)
}

function Changes({ lines }: { lines: readonly string[] }) {
	const [all, setAll] = useState(false)
	return (
		<>
			<ul>
				{(all ? lines : lines.slice(0, 12)).map((line, i) => (
					<li key={i}>{line}</li>
				))}
			</ul>
			{lines.length > 12 && (
				<button type="button" className="lb-proposals__more" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `All ${lines.length} changes`}
				</button>
			)}
		</>
	)
}

export const proposalsWindow: ExtensionWindow = { id: PROPOSALS_WINDOW, title: () => 'Changes from the agent', size: 'side', Component: Proposals }
