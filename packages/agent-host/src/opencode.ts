import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import { EFFORT_LEVELS, type AgentModelInfo, type ChatEvent } from '@lifeboard/mcp-server/protocol'
import { formatTurnContext, isRecord, SESSION_DIR, summarise, systemPrompt, type AgentEvents, type Turn } from './agent.js'
import { serveBoard, type BoardServer } from './boardServer.js'
import type { KeptChat } from './chatStore.js'
import { environmentFor } from './findCommand.js'
import { HostedAgent } from './hostedAgent.js'
import { Install, type InstallOptions } from './install.js'
import { LineRpc } from './lineRpc.js'

const ANSWER_MS = 30_000

/** The name of the board's tool server, which OpenCode puts in front of each tool. */
const BOARD = 'lifeboard_'
const WEB_TOOLS = ['webfetch', 'websearch']

/** A home folder of its own, where none of the user's OpenCode settings are. */
const HOME = join(SESSION_DIR, 'opencode')

/**
 * How OpenCode is set up for the board.
 *
 * It has a shell and file tools, and `permission` switches every one of them off: the last rule that
 * matches decides, and these come after OpenCode's own. A tool that is off is not offered to the model,
 * and calling it anyway is refused. The other agents OpenCode comes with keep those tools, so they go.
 *
 * `opencode.test.ts` runs the real OpenCode against a model that asks for a shell and for files.
 */
const CONFIG = {
	share: 'disabled',
	autoupdate: false,
	default_agent: 'lifeboard',
	agent: {
		lifeboard: {
			mode: 'primary',
			prompt: systemPrompt({ web: true }),
			permission: { '*': 'deny', [`${BOARD}*`]: 'allow', websearch: 'allow', webfetch: 'ask' },
		},
		...Object.fromEntries(['build', 'plan', 'general', 'explore', 'title'].map((name) => [name, { disable: true }])),
	},
}

/**
 * The environment OpenCode runs in. The user's login is kept. Their settings are not, since an MCP server,
 * a plugin or a permission in them would come along into the board's conversation.
 */
function environment(path: string): NodeJS.ProcessEnv {
	const env = environmentFor(path)
	const own = Object.entries(env).filter(([name]) => !name.startsWith('OPENCODE_') && name !== 'XDG_CONFIG_HOME')
	mkdirSync(HOME, { recursive: true })
	return {
		...Object.fromEntries(own),
		HOME,
		// Its logins, and the models it has downloaded a list of.
		XDG_DATA_HOME: env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'),
		XDG_CACHE_HOME: env.XDG_CACHE_HOME ?? join(homedir(), '.cache'),
		// The board's conversations stay out of the list of the user's own.
		OPENCODE_DB: join(HOME, 'chats.db'),
		OPENCODE_CONFIG_CONTENT: JSON.stringify(CONFIG),
		OPENCODE_PURE: '1',
		OPENCODE_DISABLE_PROJECT_CONFIG: '1',
		OPENCODE_DISABLE_CLAUDE_CODE: '1',
		OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
		OPENCODE_DISABLE_AUTOUPDATE: '1',
	}
}

/** The user's own OpenCode. */
export class OpenCodeCli extends Install {
	constructor(options: InstallOptions) {
		super({ id: 'opencode', name: 'OpenCode', command: 'opencode' }, options)
	}

	protected async ask(path: string): Promise<void> {
		const options = { env: environment(path), cwd: HOME }
		const agent = await this.run(path, ['debug', 'agent', 'lifeboard'], options)
		if (agent === null) return this.unanswered(path)
		if (!isLimited(agent)) {
			this.move('missing', 'This version of OpenCode can’t be limited to the board. Update it, and this continues by itself.')
			return
		}
		const models = readModels((await this.run(path, ['models', '--verbose'], options)) ?? '')
		if (models.length === 0) return this.noLogin()
		this.set({ models })
		this.move('ok')
	}

	/** Deletes OpenCode's own copy of a conversation. */
	async forget(path: string, session: string): Promise<void> {
		await this.run(path, ['session', 'delete', session], { env: environment(path), cwd: HOME })
	}
}

/** Whether the tools OpenCode says are on, with the settings above, are only the ones meant to be. */
export function isLimited(answer: string): boolean {
	try {
		const agent: unknown = JSON.parse(answer)
		if (!isRecord(agent) || !isRecord(agent.tools)) return false
		const on = Object.entries(agent.tools).filter(([, enabled]) => enabled !== false)
		return on.every(([name]) => WEB_TOOLS.includes(name))
	} catch {
		return false
	}
}

/** `opencode models --verbose` prints each model's name on a line, and what it knows of it as JSON below. */
export function readModels(printed: string): AgentModelInfo[] {
	return [...printed.matchAll(/^(\S+\/\S+)\n(\{\n[\s\S]*?^\})/gm)].flatMap(([, slug, json]) => {
		try {
			const model: unknown = JSON.parse(json ?? '')
			if (!slug || !isRecord(model)) return []
			// Without tools it could only talk about the board.
			if (isRecord(model.capabilities) && model.capabilities.toolcall === false) return []
			const variants = isRecord(model.variants) ? model.variants : {}
			return [
				{
					slug,
					name: typeof model.name === 'string' ? model.name : slug,
					efforts: EFFORT_LEVELS.filter((level) => level in variants),
				},
			]
		} catch {
			return []
		}
	})
}

/**
 * Whether the agent may open this address.
 *
 * OpenCode fetches from this machine, which can reach what the internet can't: a router, a dev server,
 * another computer in the house.
 */
export function isPublicPage(address: unknown): boolean {
	if (typeof address !== 'string' || !URL.canParse(address)) return false
	const { protocol, hostname } = new URL(address)
	if (protocol !== 'https:' && protocol !== 'http:') return false
	// `URL` has turned every way of writing an IPv4 address into the usual one, and IPv6 has brackets.
	if (hostname.startsWith('[') || /^[\d.]+$/.test(hostname)) return false
	return hostname.includes('.') && !/\.(local|localhost|internal|lan|home|arpa|ts\.net)\.?$/.test(hostname)
}

interface Live {
	opencode: LineRpc
	board: BoardServer
	sessionId: string
	settings: Record<string, string>
}

/** OpenCode, through the Agent Client Protocol. */
export class OpenCodeAgent extends HostedAgent {
	protected readonly install: OpenCodeCli
	private live: Live | null = null
	/** Messages it hasn't finished with. One sent during a turn is read as part of it. */
	private unanswered = 0
	/** The paragraph being written, which arrives in pieces only. */
	private written = ''
	/** The tool calls under way, by id. `shown` once the panel has been told. */
	private readonly calls = new Map<string, { name: string; shown: boolean }>()
	/** A page it was not allowed to open, which ends its turn without a word. */
	private refused = ''

	constructor(bridge: AgentBridge, events: AgentEvents, options: { path?: string | undefined } = {}) {
		super('opencode', bridge, events)
		this.install = new OpenCodeCli({ path: options.path, onChange: events.onChange, log: events.log })
	}

	protected get busy(): boolean {
		return this.unanswered > 0
	}

	protected end(): void {
		const live = this.live
		this.live = null
		this.unanswered = 0
		this.written = ''
		this.refused = ''
		this.calls.clear()
		live?.opencode.close()
		live?.board.close()
	}

	interrupt(): void {
		if (this.live) this.live.opencode.notify('session/cancel', { sessionId: this.live.sessionId })
	}

	private async open(chat: KeptChat): Promise<Live> {
		const path = this.install.path
		if (!path) throw new Error('OpenCode isn’t installed.')
		const env = environment(path)
		const board = await serveBoard(this.bridge, this.events.log)
		const is = () => this.live?.opencode === opencode
		const opencode = new LineRpc(path, ['acp'], {
			cwd: HOME,
			env,
			onNotification: (method, params) => {
				// Reopening a conversation replays it, before it is the live one.
				if (method === 'session/update' && is() && isRecord(params.update)) this.hear(params.update)
			},
			onRequest: async (method, params) => this.permit(method, params),
			onExit: (reason) => {
				board.close()
				if (!is()) return
				const { busy } = this
				this.end()
				if (busy) this.finish(`OpenCode stopped: ${reason}`)
			},
		})
		try {
			await opencode.call(
				'initialize',
				{ protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'lifeboard', version: '1' } },
				ANSWER_MS
			)
			const setup = {
				cwd: HOME,
				mcpServers: [
					{
						type: 'http',
						name: 'lifeboard',
						url: board.url,
						headers: [{ name: 'Authorization', value: `Bearer ${board.token}` }],
					},
				],
			}
			const session = chat.native
				? await opencode.call('session/resume', { sessionId: chat.native, ...setup }, ANSWER_MS)
				: await opencode.call('session/new', setup, ANSWER_MS)
			const { sessionId = chat.native, configOptions } = isRecord(session) ? session : {}
			if (typeof sessionId !== 'string') throw new Error('OpenCode did not start a conversation.')
			chat.native = sessionId
			return { opencode, board, sessionId, settings: readSettings(configOptions) }
		} catch (error) {
			opencode.close()
			board.close()
			throw error
		}
	}

	/** Puts the conversation on the model and effort the composer has. */
	private async apply(live: Live, turn: Turn): Promise<void> {
		const wanted = { model: turn.selection?.model, effort: turn.selection?.effort ?? undefined }
		for (const [configId, value] of Object.entries(wanted)) {
			if (!value || !(configId in live.settings) || live.settings[configId] === value) continue
			const { sessionId } = live
			const answer = await live.opencode.call('session/set_config_option', { sessionId, configId, value }, ANSWER_MS)
			// Another model has another set of efforts.
			live.settings = { ...readSettings(isRecord(answer) ? answer.configOptions : null), [configId]: value }
		}
	}

	protected async send(turn: Turn, chat: KeptChat): Promise<void> {
		if (!this.live) {
			const live = await this.open(chat)
			if (this.chat !== chat) {
				live.opencode.close()
				live.board.close()
				return
			}
			this.live = live
		}
		const live = this.live
		if (!this.busy) await this.apply(live, turn)

		const preamble = formatTurnContext(turn.context)
		const prompt = [
			...turn.images.map(({ mediaType, data }) => ({ type: 'image', mimeType: mediaType, data })),
			{ type: 'text', text: preamble ? `${preamble}\n\n${turn.text}` : turn.text },
		]
		this.unanswered++
		// Answered when the turn is over, which is not what `send` waits for.
		void live.opencode.call('session/prompt', { sessionId: live.sessionId, prompt }).then(
			() => this.answered(live),
			(error: unknown) => this.answered(live, error instanceof Error ? error.message : String(error))
		)
	}

	private answered(live: Live, error?: string): void {
		if (this.live !== live) return
		this.unanswered--
		if (this.busy) return
		this.paragraph()
		this.calls.clear()
		const refused = this.refused
		this.refused = ''
		this.finish(error ?? (refused ? `It tried to open ${refused}, which isn’t a public web page, so it was stopped.` : undefined))
	}

	/** Closes the paragraph being written. */
	private paragraph(): void {
		if (this.written.trim()) this.emit({ kind: 'text', text: this.written })
		this.written = ''
	}

	private hear(update: Record<string, unknown>): void {
		switch (update.sessionUpdate) {
			case 'agent_message_chunk': {
				const text = isRecord(update.content) && typeof update.content.text === 'string' ? update.content.text : ''
				this.written += text
				if (text) this.emit({ kind: 'delta', text })
				return
			}
			case 'agent_thought_chunk':
				this.paragraph()
				this.emit({ kind: 'status', text: 'Thinking…' })
				return
			case 'tool_call':
				this.paragraph()
				this.calls.set(String(update.toolCallId), { name: String(update.title), shown: false })
				return
			case 'tool_call_update':
				this.hearCall(String(update.toolCallId), update)
				return
			case 'usage_update':
				this.emit({ kind: 'usage', used: Number(update.used) || 0, max: Number(update.size) || null })
				return
		}
	}

	private hearCall(id: string, update: Record<string, unknown>): void {
		const call = this.calls.get(id)
		if (!call) return
		if (!call.shown) {
			call.shown = true
			const name = call.name.startsWith(BOARD) ? call.name.slice(BOARD.length) : call.name
			this.emit({ kind: 'tool', id, name, input: update.rawInput })
		}
		if (update.status !== 'completed' && update.status !== 'failed') return
		this.calls.delete(id)

		const content = Array.isArray(update.content) ? update.content : []
		const blocks = content.map((entry: unknown) => (isRecord(entry) ? entry.content : null))
		this.emit({ kind: 'tool-result', id, ok: update.status === 'completed', summary: summarise(blocks) })

		// A call to a tool that is switched off fails. One that didn't means the settings no longer hold.
		if (update.status === 'completed' && !call.name.startsWith(BOARD) && !WEB_TOOLS.includes(call.name)) {
			this.end()
			this.finish('OpenCode used something other than the board, so it was stopped.')
		}
	}

	/** OpenCode asks before opening a page. It asks for nothing else it would be given. */
	private permit(method: string, params: Record<string, unknown>): object {
		if (method !== 'session/request_permission') throw new Error('Lifeboard doesn’t allow that.')
		const call = isRecord(params.toolCall) ? params.toolCall : {}
		const url = isRecord(call.rawInput) ? call.rawInput.url : null
		const allowed = call.kind === 'fetch' && isPublicPage(url)
		if (!allowed) this.refused = String(url ?? call.title)
		const options = Array.isArray(params.options) ? params.options.filter(isRecord) : []
		const option = options.find(({ kind }) => kind === (allowed ? 'allow_once' : 'reject_once'))
		return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } }
	}

	override async removeChat(sessionId: string): Promise<void> {
		const native = this.store.read(sessionId)?.native
		await super.removeChat(sessionId)
		const path = this.install.path
		if (native && path) await this.install.forget(path, native)
	}
}

/** What the session is set to, by the setting's id. */
function readSettings(options: unknown): Record<string, string> {
	const known = Array.isArray(options) ? options.filter(isRecord) : []
	return Object.fromEntries(known.map(({ id, currentValue }) => [String(id), String(currentValue)]))
}
