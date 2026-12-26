import { ExternalLink } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { getAgents, subscribeToAgents } from '../agent/agents'
import { getAgentStatus, signInToAgent, subscribeToAgentStatus } from '../agent/bridge'
import { getManagedHost, subscribeToManagedHost } from '../agent/managedHost'
import type { AgentInfo } from '../agent/protocol'
import { getAgentModelSelection, subscribeToAgentModelSelection } from '../agent/models'
import { desktop } from '../desktop/desktop'
import { brandOf } from './agentBrands'

/** What stands between the user and a working agent. */
export type AgentProblem =
	| { kind: 'starting' }
	/** A page in a browser, which can't run one. */
	| { kind: 'browser' }
	/** The process kept stopping, or was refused, for a reason worth showing. */
	| { kind: 'stopped'; reason: string }
	/** Connected to the MCP server, which has no agent of its own. */
	| { kind: 'relay' }
	| { kind: 'missing' | 'signed-out' | 'signing-in'; agent: AgentInfo }

/** `null` when the agent is ready for a message. */
export function useAgentProblem(): AgentProblem | null {
	const status = useSyncExternalStore(subscribeToAgentStatus, getAgentStatus)
	const host = useSyncExternalStore(subscribeToManagedHost, getManagedHost)
	const agents = useSyncExternalStore(subscribeToAgents, getAgents)
	const { agent: picked } = useSyncExternalStore(subscribeToAgentModelSelection, getAgentModelSelection)
	const agent = agents.find(({ id }) => id === picked)

	if (host?.state === 'failed') return { kind: 'stopped', reason: host.reason }
	if (status.connection === 'error') return { kind: 'stopped', reason: status.detail }
	if (status.connection === 'off') return { kind: host ? 'starting' : 'browser' }
	if (status.connection === 'connecting') return { kind: 'starting' }
	if (!status.chat) return { kind: 'relay' }
	if (!agent || agent.state === 'checking') return { kind: 'starting' }
	return agent.state === 'ok' ? null : { kind: agent.state, agent }
}

/** The panel's answer to each of them: what is wrong and the one thing to do about it. */
export function AgentSetup({ problem }: { problem: AgentProblem }) {
	const host = desktop?.agentHost

	switch (problem.kind) {
		case 'starting':
			return (
				<Setup title="Starting the agent">
					<p>This takes a second or two.</p>
				</Setup>
			)
		case 'browser':
			return (
				<Setup title="The agent is in the desktop app">
					<p>
						It is Claude Code, Codex or OpenCode running on your own Mac, and a page in a browser can’t start
						one. Open this board in the Lifeboard app to use it.
					</p>
					<p>An agent you run yourself can still work on your boards. Settings → Agents connects one.</p>
				</Setup>
			)
		case 'relay':
			return (
				<Setup title="No agent to talk to here">
					<p>
						Your own agent is connected through the MCP server and can work on this board. Talk to it where it
						runs. This box needs the agent in the desktop app.
					</p>
				</Setup>
			)
		case 'stopped':
			return (
				<Setup title="The agent isn’t running">
					<p>{problem.reason}</p>
					{host && (
						<Actions>
							<Action onClick={() => host.restart()}>Start it again</Action>
						</Actions>
					)}
				</Setup>
			)
		case 'missing':
			return (
				<Setup title={problem.agent.detail ? `${problem.agent.name} can’t be used yet` : `${problem.agent.name} isn’t installed`}>
					<p>{problem.agent.detail ?? 'It wasn’t found on this Mac. Install it from the Terminal:'}</p>
					<code className="lb-agent-setup__command">{brandOf(problem.agent.id).install}</code>
					<p>This page notices by itself once it is there.</p>
					<Actions>
						{host && (
							<Action onClick={() => host.chooseCommand(problem.agent.id)}>Show me where it is…</Action>
						)}
						<a className="lb-agent-setup__link" href={brandOf(problem.agent.id).docs} target="_blank" rel="noreferrer noopener">
							Installation guide
							<ExternalLink size={12} aria-hidden="true" />
						</a>
					</Actions>
				</Setup>
			)
		case 'signed-out':
			return (
				<Setup title={`Sign in to ${problem.agent.name}`}>
					{brandOf(problem.agent.id).signIn ? (
						<>
							<p>{problem.agent.detail ?? brandOf(problem.agent.id).signIn}</p>
							<Actions>
								<Action onClick={() => signInToAgent(problem.agent.id)}>Sign in</Action>
							</Actions>
						</>
					) : (
						<>
							<p>It has no model to answer with. Sign in to a provider from the Terminal:</p>
							<code className="lb-agent-setup__command">opencode auth login</code>
							<p>This page notices by itself once you have.</p>
						</>
					)}
				</Setup>
			)
		case 'signing-in':
			return (
				<Setup title="Finish signing in">
					<p>The sign-in page is open in your browser. This continues by itself when you are done there.</p>
					<Actions>
						<Action onClick={() => signInToAgent(problem.agent.id)}>Open the page again</Action>
					</Actions>
				</Setup>
			)
	}
}

function Setup({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="lb-agent-setup" role="status">
			<h3 className="lb-agent-setup__title">{title}</h3>
			{children}
		</div>
	)
}

function Actions({ children }: { children: ReactNode }) {
	return <div className="lb-agent-setup__actions">{children}</div>
}

function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
	return (
		<button type="button" className="lb-agent-setup__action" onClick={onClick}>
			{children}
		</button>
	)
}
