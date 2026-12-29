import {
	createOperationContext,
	agentSkills,
	getOperation,
	operationManifest,
	runForAgent,
	setAgentSkillChat,
	subscribeToOperations,
	type OperationContext,
	type OperationResult,
} from '@lifeboard/node-kit'
import { react, type Editor } from '@lifeboard/canvas'
import { announceTurn } from '../desktop/announceTurn'
import { setAgents } from './agents'
import {
	applyChatEvent,
	getChatState,
	loadHistory,
	recordInterrupt,
	recordPrompt,
	recordSendFailure,
	setChats,
} from './chat'
import {
	AGENT_PROTOCOL_VERSION,
	MIN_HOST_VERSION,
	encode,
	parseServerMessage,
	type ClientMessage,
	type PromptImage,
} from './protocol'
import { getSendableContext, restoreSelection } from './boardContext'
import { lookingAt } from './lookingAt'
import { findAgentModel, getAgentModelSelection, setAgent, setAgentModel } from './models'
import { agentUrl, getAgentPrefs, subscribeToAgentPrefs } from './prefs'
import { agentVpn } from './vpn'

/**
 * The app's end of the agent bridge: WebSockets to processes on this machine, carrying operation calls
 * in and results out.
 *
 * There can be two at once. The **panel's** goes to the host that the desktop app or the dev server runs,
 * and the **external** one to whatever the user set up in Settings → Agents, usually the MCP server
 * behind a coding agent of their own.
 *
 * The app is the *client* even though it is the thing being driven, because a page cannot listen on a
 * port.
 */

export type AgentConnection = 'off' | 'connecting' | 'connected' | 'error'

export interface AgentStatus {
	connection: AgentConnection
	/** Why it is in this state, when there is something worth saying. Shown in Settings. */
	detail: string
	/** How many operations have been run this session — the "something is happening" signal. */
	handled: number
	/** The last operation run, so the panel can say what an agent just did. */
	lastOperation: string
	/**
	 * Whether the connected process runs an agent, so the panel can offer a text box.
	 *
	 * Learned from the welcome rather than configured: the same port serves both the stdio relay and
	 * the agent host, and which one is running is not something the app should have to be told twice.
	 */
	chat: boolean
}

const OFF: AgentStatus = {
	connection: 'off',
	detail: '',
	handled: 0,
	lastOperation: '',
	chat: false,
}

// ---------------------------------------------------------------------------
// Message handling — split from the socket so it can be tested without one
// ---------------------------------------------------------------------------

export interface BridgeDeps {
	send(message: ClientMessage): void
	/** The board on screen, read at invoke time so an operation never acts on a stale editor. */
	activeEditor(): Editor | null
	/** Called when the server refuses us, so the caller can stop rather than reconnect forever. */
	onRejected(reason: string): void
	/** Read-only mode: mutating operations are neither offered nor allowed. */
	readOnly: boolean
	/** Learned from the welcome: whether this process has an agent for the panel. */
	onWelcome(chat: boolean): void
	/** The message being answered, for a process whose agent answers in the panel. */
	asked?(): OperationContext['asked']
	/** An operation has run. */
	onOperation(id: string): void
}

/**
 * The operations to announce.
 *
 * In read-only mode the mutating ones are withheld rather than merely refused, so an agent never
 * sees a tool it cannot use. The refusal in `handleServerMessage` stays as well: filtering is the
 * UX, and refusing is the actual gate — a stale manifest on the server must not become a way in.
 */
export function offeredOperations(readOnly: boolean) {
	const all = operationManifest()
	return readOnly ? all.filter((entry) => entry.readOnly) : all
}

function failure(error: string): OperationResult {
	return { ok: false, error }
}

/** The last message sent from the panel, for the record of which agent skill was opened for what. */
let lastAsked: { text: string; at: number } | null = null

/** The conversation that was on screen when the host went away, until it is open in the next one. */
let resuming: string | null = null

/**
 * Handles one frame from the server.
 *
 * Every path answers an `invoke`, including the failures. A tool call that gets no reply leaves the
 * agent hanging until its own timeout, which is a far worse experience than being told immediately
 * that no board is open.
 */
export async function handleServerMessage(raw: unknown, deps: BridgeDeps): Promise<void> {
	const message = parseServerMessage(raw)
	// Unrecognised frames are dropped in silence: this socket is reachable by any page the browser
	// has open, so noise is an expected input, not an incident.
	if (!message) return

	switch (message.type) {
		case 'welcome':
			if (message.chat && message.version < MIN_HOST_VERSION) {
				deps.onRejected('The app that runs the agent is older than this page. Install the newest Lifeboard desktop app.')
				return
			}
			deps.onWelcome(message.chat)
			return
		case 'chat':
			applyChatEvent(message.event)
			if (message.event.kind === 'done') announceTurn()
			return
		case 'chats.list':
			// A host that has just been started doesn't know which conversation is on screen.
			if (!message.activeId && resuming) {
				setChats(message.chats, resuming)
				deps.send({ type: 'chats', action: 'open', sessionId: resuming })
				return
			}
			resuming = null
			setChats(message.chats, message.activeId)
			if (message.activeId && lastAsked) setAgentSkillChat(lastAsked.at, message.activeId)
			return
		case 'chat.history':
			// The conversation already on screen, reopened in a host that had to be started again. The
			// transcript here is the fuller one: it knows how long things took, and that a turn was cut off.
			if (message.sessionId && message.sessionId === resuming) {
				resuming = null
				if (getChatState().rows.length > 0) return
			}
			loadHistory(message.sessionId, message.events)
			return
		case 'agents':
			setAgents(message.agents)
			return
		case 'vpn':
			agentVpn.set(message.server)
			return
		case 'rejected':
			deps.onRejected(message.reason)
			return
		case 'invoke': {
			const operation = getOperation(message.operation)
			const ctx = createOperationContext(deps.activeEditor())
			const result =
				deps.readOnly && operation && !operation.readOnly
					? failure(
							`"${message.operation}" changes the board, and Lifeboard is set to read-only for agents. Ask the user to turn that off in Settings → Agents.`
						)
					: ctx
						? await runForAgent(message.operation, { ...ctx, asked: deps.asked?.() }, message.args)
						: failure('Lifeboard is still starting up — try again in a moment.')

			deps.onOperation(message.operation)
			deps.send({ type: 'result', id: message.id, result })
			return
		}
	}
}

// ---------------------------------------------------------------------------
// The socket
// ---------------------------------------------------------------------------

/** Backoff between reconnects: doubles to a ceiling, so a server that is simply not running is cheap. */
const RECONNECT_BASE_MS = 1_000
const RECONNECT_MAX_MS = 30_000

/** Supplied by App, so the bridge can reach the board on screen without importing app state. */
let activeEditor: () => Editor | null = () => null

/** The board on screen, for what an agent proposed and the person now accepts. */
export const agentEditor = (): Editor | null => activeEditor()

export function setAgentEditorSource(source: () => Editor | null): void {
	activeEditor = source
}

const listeners = new Set<() => void>()

/** Either connection's status changed. */
export function subscribeToAgentStatus(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

interface HostAddress {
	port: number
	token: string
}

/** One process, kept connected until told to stop. */
class Connection {
	status: AgentStatus = OFF
	private socket: WebSocket | null = null
	private timer: ReturnType<typeof setTimeout> | null = null
	private delay = RECONNECT_BASE_MS
	private unsubscribe: (() => void) | null = null
	/** Set when the server refuses us, so a bad token does not become a reconnect loop. */
	private refused = false
	private host: HostAddress | null = null

	/** Safe to call on every change: it tears the old connection down first. */
	start(host: HostAddress): void {
		this.stop()
		this.host = host
		this.refused = false
		this.delay = RECONNECT_BASE_MS
		this.connect()
	}

	stop(): void {
		this.host = null
		this.teardown()
		this.status = OFF
		for (const listener of listeners) listener()
	}

	get open(): boolean {
		return this.socket?.readyState === WebSocket.OPEN
	}

	send(message: ClientMessage): void {
		if (this.open) this.socket?.send(encode(message))
	}

	private setStatus(next: Partial<AgentStatus>): void {
		// A fresh object each change and a stable one between: `useSyncExternalStore`'s contract.
		this.status = { ...this.status, ...next }
		for (const listener of listeners) listener()
	}

	private teardown(): void {
		if (this.timer !== null) clearTimeout(this.timer)
		this.timer = null
		this.unsubscribe?.()
		this.unsubscribe = null
		const socket = this.socket
		this.socket = null
		if (!socket) return
		// Detached before closing, so its handlers can't schedule a reconnect nobody asked for.
		socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null
		socket.close()
		this.leftChat()
	}

	/** The process with the agent is gone. Whatever it was doing is not going to finish. */
	private leftChat(): void {
		if (!this.status.chat) return
		agentVpn.set(null)
		const { busy, activeId } = getChatState()
		resuming = activeId
		if (busy) applyChatEvent({ kind: 'done', error: 'The agent stopped before it finished. Send a message to carry on.' })
	}

	private reconnectLater(): void {
		this.timer = setTimeout(() => this.connect(), this.delay)
		this.delay = Math.min(this.delay * 2, RECONNECT_MAX_MS)
	}

	private connect(): void {
		const host = this.host
		if (!host) return
		if (!host.token) {
			this.setStatus({
				connection: 'error',
				detail: 'No token. Paste the one the MCP server printed when it started.',
			})
			return
		}

		this.setStatus({ connection: 'connecting', detail: '' })
		let opened: WebSocket
		try {
			opened = new WebSocket(agentUrl(host))
		} catch {
			this.setStatus({ connection: 'error', detail: 'Could not open a connection.' })
			this.reconnectLater()
			return
		}
		this.socket = opened

		const deps: BridgeDeps = {
			send: (message) => this.send(message),
			activeEditor: () => activeEditor(),
			// Read each time, so switching to read-only holds from that instant.
			get readOnly() {
				return getAgentPrefs().readOnly
			},
			onWelcome: (chat) => this.setStatus({ chat }),
			asked: () => (this.status.chat && lastAsked ? { ...lastAsked, chat: getChatState().activeId } : undefined),
			onOperation: (id) => this.setStatus({ handled: this.status.handled + 1, lastOperation: id }),
			onRejected: (reason) => {
				// Terminal: a wrong token or an unspeakable version will be just as wrong in a second.
				this.refused = true
				this.teardown()
				this.setStatus({ connection: 'error', detail: reason, chat: false })
			},
		}

		opened.onopen = () => {
			this.delay = RECONNECT_BASE_MS
			this.setStatus({ connection: 'connected', detail: '' })
			this.send({
				type: 'hello',
				version: AGENT_PROTOCOL_VERSION,
				token: host.token,
				operations: offeredOperations(deps.readOnly),
			})

			// Re-announce when the offered set changes. Toggling an extension or read-only adds or removes
			// operations, and the server's tool list has to follow or an agent calls something gone.
			const announce = () => this.send({ type: 'manifest', operations: offeredOperations(deps.readOnly) })
			const stops = [
				subscribeToOperations(announce),
				subscribeToAgentPrefs(announce),
				// `agent.skill.open` names the agent skills that are on.
				react('lifeboard:agent-skills-offered', () => {
					agentSkills()
					// After this, so that what the manifest reads isn’t followed too.
					queueMicrotask(announce)
				}),
			]
			this.unsubscribe = () => stops.forEach((stop) => stop())
		}

		opened.onmessage = (event: MessageEvent) => {
			void handleServerMessage(event.data, deps)
		}

		opened.onclose = () => {
			this.teardown()
			if (this.refused) return
			// `chat` is cleared with the connection: whatever reconnects may be the other kind of process,
			// and a panel left offering a text box for an agent that is no longer there is a lie.
			this.setStatus({ connection: 'connecting', detail: 'Waiting for it to answer.', chat: false })
			this.reconnectLater()
		}
	}
}

const panel = new Connection()
const external = new Connection()

/** The connection the panel talks to. In a browser, only the user's own can have an agent behind it. */
function chatConnection(): Connection {
	return panel.status.connection === 'off' ? external : panel
}

export function getAgentStatus(): AgentStatus {
	return chatConnection().status
}

/** The connection set up in Settings → Agents. */
export function getExternalAgentStatus(): AgentStatus {
	return external.status
}

/** Starts the connection set up in Settings → Agents. Returns the stop. */
export function startAgentBridge(host: HostAddress): () => void {
	external.start(host)
	return () => external.stop()
}

/** Starts the panel's own connection, to a host that something else runs. Returns the stop. */
export function startPanelBridge(host: HostAddress): () => void {
	panel.start(host)
	return () => panel.stop()
}

/**
 * Sends a turn from the agent panel, and records it in the transcript.
 *
 * The user's own message is recorded here rather than in the panel so that the failure path is one
 * place: if the socket is gone, what the user typed still appears above the reason it did not go
 * anywhere, instead of vanishing from the box with nothing to show for it.
 */
/** @param skill An agent skill picked for this message, by name. */
export function sendPrompt(text: string, images: readonly PromptImage[] = [], skill?: string): void {
	const trimmed = text.trim() || (skill ? `Use the agent skill ${skill}.` : '')
	// Images alone are a turn — "what is this?" with a screenshot and no words is a real question.
	if (!trimmed && images.length === 0) return

	recordPrompt(trimmed, images)
	lastAsked = { text: trimmed || 'An image', at: Date.now() }

	const connection = chatConnection()
	if (!connection.open || !connection.status.chat) {
		recordSendFailure('Not sent, because no agent is connected.')
		return
	}
	// Read at send time rather than passed in by the composer: the picker writes to the store and the
	// wire reads from it, so there is one answer to "which model is this turn on" and no prop to
	// thread through a form. Same for the board context — it is whatever was true when Send was hit.
	const selection = getAgentModelSelection()
	const context = getSendableContext()
	const looking = [...(skill ? [`The user picked the agent skill "${skill}" for this message. Open it with agent.skill.open and follow it.`] : []), ...lookingAt()]
	connection.send({
		type: 'prompt',
		text: trimmed,
		// Stripped of the preview URL and id, which are the panel's business and not the wire's.
		...(images.length
			? { images: images.map(({ mediaType, data }) => ({ mediaType, data })) }
			: {}),
		agent: selection.agent,
		model: selection.model,
		// Omitted when the model has no reasoning control, which is how the host tells "no level" from
		// "a panel too old to have an opinion".
		...(selection.effort ? { effort: selection.effort } : {}),
		// The board and selection, so the agent's first move can be the work rather than two questions.
		...(context || looking.length
			? {
					context: {
						boardId: context?.boardId ?? null,
						boardName: context?.boardName ?? null,
						...(looking.length ? { looking: [...looking] } : {}),
						selection: (context?.selection ?? []).map(({ id, type, label }) => ({ id, type, label })),
						...(context && context.selectionTotal > context.selection.length
							? { selectionTotal: context.selectionTotal }
							: {}),
					},
				}
			: {}),
	})

	// Dismissing the selection is a decision about *this* turn, so sending ends it — see `dismissed`
	// in `boardContext.ts`.
	restoreSelection()
}

export function interruptAgent(): void {
	// Recorded before the frame goes out: the turn's fold row says "You stopped after" rather than
	// "Worked for", and nothing on the wire tells the panel that a stop was a stop.
	recordInterrupt()
	chatConnection().send({ type: 'interrupt' })
}

/** Asks the host for the conversations it can resume. */
export function listChats(): void {
	chatConnection().send({ type: 'chats', action: 'list' })
}

/** Opens a past conversation, or starts a new one when given `null`. */
export function openChat(sessionId: string | null): void {
	const chat = getChatState().chats.find((candidate) => candidate.sessionId === sessionId)
	if (chat && chat.agent !== getAgentModelSelection().agent) setAgent(chat.agent)
	chatConnection().send({ type: 'chats', action: 'open', ...(sessionId ? { sessionId } : {}) })
}

export function deleteChat(sessionId: string): void {
	chatConnection().send({ type: 'chats', action: 'delete', sessionId })
}

/** Puts another agent in the panel. It can't carry on another's conversation, so it starts a new one. */
export function switchAgent(agent: string): void {
	if (agent === getAgentModelSelection().agent) return
	setAgent(agent)
	if (getChatState().rows.length > 0) openChat(null)
}

/** The model picker's choice. */
export function pickModel(slug: string): void {
	switchAgent(findAgentModel(slug)?.agent ?? getAgentModelSelection().agent)
	setAgentModel(slug)
}

/** Opens that agent's own login page in the browser. */
export function signInToAgent(agent: string): void {
	chatConnection().send({ type: 'agent.login', agent })
}

/** Stops fetching videos through the VPN, until the user asks the agent for it again. */
export function stopVpn(): void {
	chatConnection().send({ type: 'vpn.stop' })
}
