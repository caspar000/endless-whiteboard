import { getVisibleOperations, subscribeToOperations } from '@lifeboard/node-kit'
import { Bot, Eye, MousePointer2 } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { getAgents, subscribeToAgents } from '../../agent/agents'
import {
	getAgentStatus,
	getExternalAgentStatus,
	signInToAgent,
	subscribeToAgentStatus,
	type AgentStatus,
} from '../../agent/bridge'
import { getManagedHost, subscribeToManagedHost, type ManagedHost } from '../../agent/managedHost'
import {
	DEFAULT_AGENT_PORT,
	getAgentPrefs,
	setAgentPrefs,
	subscribeToAgentPrefs,
	type AgentPrefs,
} from '../../agent/prefs'
import type { AgentInfo } from '../../agent/protocol'
import { desktop } from '../../desktop/desktop'
import { brandOf } from '../agentBrands'
import { AgentSkills } from './AgentSkills'
import { Toggle } from './controls'

const STATUS_LABEL: Record<AgentStatus['connection'], string> = {
	off: 'Off.',
	connecting: 'Waiting for it to answer.',
	connected: 'Connected.',
	error: 'Not connected.',
}

const STATE_LABEL: Record<AgentInfo['state'], string> = {
	checking: 'Looking for it',
	missing: 'Not ready',
	'signed-out': 'Not signed in',
	'signing-in': 'Finish signing in in your browser',
	ok: 'Ready',
}

/**
 * Settings → Agents: what an agent may do, its skills, the one in the panel, and letting in one of your own.
 *
 * An agent editing a board silently is the failure mode this whole subsystem has to be designed
 * against, so the page says what is connected and what it last ran, and its switches take effect at
 * once. It has its own tab rather than a section under Extensions, because an extension is something you
 * install and this is something you grant.
 */
export function AgentsPanel({ onSkill, onChat }: { onSkill: (id: string) => void; onChat: (sessionId: string) => void }) {
	const prefs = useSyncExternalStore(subscribeToAgentPrefs, getAgentPrefs)
	const host = useSyncExternalStore(subscribeToManagedHost, getManagedHost)
	const external = useSyncExternalStore(subscribeToAgentStatus, getExternalAgentStatus)

	// Writes to the store; App owns the connections and follows it. Deliberately not started here:
	// this page unmounts the moment you leave Settings, which is when an agent's work begins.
	const update = (next: Partial<AgentPrefs>) => setAgentPrefs({ ...prefs, ...next })

	return (
		<>
			<section className="lb-settings">
				<h2>What an agent may do</h2>
				<p className="lb-settings__hint">
					Everything an agent does goes into the board’s undo history, one step per action, so you can take
					back its work the way you take back your own. Deleting a board can’t be undone, so that asks you
					first.
				</p>
				<div className="lb-appearance__card">
					<Toggle
						label="Read-only"
						hint="Offers only the operations that read. Anything that would change a board is withheld."
						icon={Eye}
						checked={prefs.readOnly}
						onChange={(readOnly) => update({ readOnly })}
					/>
					<Toggle
						label="Show the agent on the board"
						hint="Draws a cursor where the agent is working, and rings round the shapes it reads and changes. Turn off for a clean screen recording."
						icon={MousePointer2}
						checked={prefs.showPresence}
						onChange={(showPresence) => update({ showPresence })}
					/>
				</div>
			</section>

			<AgentSkills onOpen={onSkill} onChat={onChat} />

			<section className="lb-settings">
				<h2>The agent in the panel</h2>
				{host ? (
					<PanelAgents host={host} />
				) : (
					<p className="lb-settings__hint">
						The Lifeboard desktop app runs Claude Code, Codex or OpenCode for the panel. A page in a browser
						can’t.
					</p>
				)}
			</section>

			<section className="lb-settings">
				<h2>An agent of your own</h2>
				<p className="lb-settings__hint">
					Lets a coding agent you run on this machine work on your boards through Lifeboard’s MCP server. Start
					the server, paste the token it prints, and switch this on.
				</p>

				<div className="lb-appearance__card">
					<Toggle
						label="Allow agent access"
						hint="Off by default. Only a process on this machine that has the token can connect."
						icon={Bot}
						checked={prefs.enabled}
						onChange={(enabled) => update({ enabled })}
					/>
					<div className="lb-appearance__row">
						<label className="lb-appearance__label" htmlFor="lb-agent-token">
							Token
						</label>
						<input
							id="lb-agent-token"
							type="password"
							className="lb-appearance__input lb-agent__token"
							value={prefs.token}
							placeholder="Printed by the MCP server at startup"
							onChange={(e) => update({ token: e.target.value.trim() })}
							// A password field so it does not sit in plain sight on a shared screen. It is a
							// local secret rather than an account credential — but anything that can drive your
							// boards is worth not shoulder-surfing.
							autoComplete="off"
							spellCheck={false}
						/>
					</div>

					<div className="lb-appearance__row">
						<label className="lb-appearance__label" htmlFor="lb-agent-port">
							Port
						</label>
						<input
							id="lb-agent-port"
							type="number"
							className="lb-appearance__input lb-appearance__input--short"
							value={prefs.port}
							min={1}
							max={65535}
							onChange={(e) => update({ port: Number(e.target.value) || DEFAULT_AGENT_PORT })}
						/>
					</div>
					<ConnectionLine status={external} />
				</div>
			</section>
		</>
	)
}

/** The agents the desktop app or the dev server runs, each with what it needs from the user. */
function PanelAgents({ host }: { host: ManagedHost }) {
	const agents = useSyncExternalStore(subscribeToAgents, getAgents)
	const status = useSyncExternalStore(subscribeToAgentStatus, getAgentStatus)
	const controls = desktop?.agentHost

	return (
		<>
			<p className="lb-settings__hint">
				{host.by === 'desktop' ? 'The desktop app' : 'The dev server'} runs the agents installed on this Mac, signed
				in as you are there. Pick one in the panel’s model menu. They have the board’s operations and, except for
				Codex, the web. None has a shell or your files.
			</p>
			<div className="lb-appearance__card">
				{agents.map((agent) => (
					<div key={agent.id} className="lb-agent__install">
						<div>
							<strong>
								{agent.name}
								{agent.version && ` ${agent.version}`}
							</strong>
							<p className="lb-appearance__hint">
								{agent.state === 'missing' && !agent.path ? 'Not installed' : STATE_LABEL[agent.state]}
								{agent.path && (
									<>
										, <code>{agent.path}</code>
									</>
								)}
							</p>
						</div>
						<div className="lb-agent__install-actions">
							{agent.state === 'signed-out' && brandOf(agent.id).signIn && (
								<button className="lb-btn lb-btn--tiny" onClick={() => signInToAgent(agent.id)}>
									Sign in
								</button>
							)}
							{controls && agent.chosen && (
								<button className="lb-btn lb-btn--tiny" onClick={() => controls.resetCommand(agent.id)}>
									Find it for me
								</button>
							)}
							{controls && (
								<button className="lb-btn lb-btn--tiny" onClick={() => controls.chooseCommand(agent.id)}>
									Choose…
								</button>
							)}
						</div>
					</div>
				))}
				{host.state === 'failed' ? (
					<p className="lb-appearance__hint lb-agent__status" data-state="error">
						<strong>Not running.</strong> {host.reason}
					</p>
				) : (
					<ConnectionLine status={status} />
				)}
			</div>
		</>
	)
}

function ConnectionLine({ status }: { status: AgentStatus }) {
	const { readOnly } = useSyncExternalStore(subscribeToAgentPrefs, getAgentPrefs)
	const operations = useSyncExternalStore(subscribeToOperations, getVisibleOperations)
	const offered = readOnly ? operations.filter((op) => op.readOnly).length : operations.length

	return (
		<p className="lb-appearance__hint lb-agent__status" data-state={status.connection}>
			<strong>{STATUS_LABEL[status.connection]}</strong>
			{status.connection === 'error' && ` ${status.detail}`}
			{status.connection === 'connected' && (
				<>
					{' '}
					Offering {offered} operations{readOnly ? ' (reading only)' : ''}. {status.handled} run this session
					{status.lastOperation ? `, most recently ${status.lastOperation}` : ''}.
				</>
			)}
		</p>
	)
}
