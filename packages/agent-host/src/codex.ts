import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import {
	EFFORT_LEVELS,
	type AgentModelInfo,
	type ChatEvent,
	type OperationManifestEntry,
	type PromptImage,
} from '@lifeboard/mcp-server/protocol'
import { resolveTool, toolsFromManifest } from '@lifeboard/mcp-server/tools'
import { formatTurnContext, isRecord, SESSION_DIR, summarise, systemPrompt, type AgentEvents, type Turn } from './agent.js'
import type { KeptChat } from './chatStore.js'
import { environmentFor } from './findCommand.js'
import { HostedAgent } from './hostedAgent.js'
import { Install, type InstallOptions } from './install.js'
import { LineRpc, type LineRpcOptions } from './lineRpc.js'

const ANSWER_MS = 20_000

/**
 * The conversation Lifeboard has with Codex, whose own tools include a shell.
 *
 * `isolatedDynamicTools` is what keeps it to the board: the model is offered `dynamicTools` and nothing
 * else, and none of the user's `AGENTS.md`, skills, plugins or MCP servers are loaded. Codex only does
 * that for an `ephemeral` conversation, one it doesn't keep, so this host keeps them. The three after it
 * would each stop a shell on their own.
 *
 * `codex.test.ts` runs the real Codex against a model that asks for a shell and for files.
 */
function limited(manifest: readonly OperationManifestEntry[]) {
	return {
		cwd: SESSION_DIR,
		isolatedDynamicTools: true,
		ephemeral: true,
		environments: [],
		sandbox: 'read-only',
		approvalPolicy: 'never',
		dynamicTools: toolsFromManifest(manifest).map(({ name, description, inputSchema }) => ({
			type: 'function',
			name,
			description,
			inputSchema,
		})),
	}
}

/** What Codex would report if it did something of its own. It is stopped there and then. */
const NEVER = new Set(['commandExecution', 'fileChange', 'mcpToolCall', 'collabAgentToolCall'])

const start = (path: string, options: Partial<LineRpcOptions> = {}) =>
	new LineRpc(path, ['app-server'], { cwd: SESSION_DIR, env: environmentFor(path), ...options })

async function greet(codex: LineRpc): Promise<void> {
	const clientInfo = { name: 'lifeboard', title: 'Lifeboard', version: '1' }
	await codex.call('initialize', { clientInfo, capabilities: { experimentalApi: true } }, ANSWER_MS)
	codex.notify('initialized')
}

/** The user's own Codex. */
export class CodexCli extends Install {
	constructor(options: InstallOptions) {
		super({ id: 'codex', name: 'Codex', command: 'codex', login: ['login'] }, options)
	}

	protected async ask(path: string): Promise<void> {
		const codex = start(path)
		try {
			await greet(codex)
			if (!(await canBeLimited(codex))) {
				this.move('missing', 'This version of Codex can’t be limited to the board. Update it, and this continues by itself.')
				return
			}
			const account = await codex.call('account/read', {}, ANSWER_MS)
			if (isRecord(account) && !account.account && account.requiresOpenaiAuth !== false) return this.noLogin()
			const models = readModels(await codex.call('model/list', {}, ANSWER_MS))
			if (models.length > 0) this.set({ models })
			this.move('ok')
		} finally {
			codex.close()
		}
	}
}

/**
 * Whether this Codex knows `isolatedDynamicTools`. One that doesn't would ignore it and offer its shell.
 *
 * Asked for without the instructions it has to come with, which a Codex that knows it refuses.
 */
async function canBeLimited(codex: LineRpc): Promise<boolean> {
	try {
		await codex.call('thread/start', limited([]), ANSWER_MS)
		return false
	} catch (error) {
		return error instanceof Error && error.message.includes('isolated dynamic tools')
	}
}

export function readModels(answer: unknown): AgentModelInfo[] {
	const listed = isRecord(answer) && Array.isArray(answer.data) ? answer.data : []
	return listed.filter(isRecord).flatMap((model) => {
		if (typeof model.model !== 'string' || model.hidden === true) return []
		const efforts = Array.isArray(model.supportedReasoningEfforts) ? model.supportedReasoningEfforts : []
		return [
			{
				slug: model.model,
				name: typeof model.displayName === 'string' ? model.displayName : model.model,
				efforts: EFFORT_LEVELS.filter((level) => efforts.some((effort) => isRecord(effort) && effort.reasoningEffort === level)),
			},
		]
	})
}

const dataUrl = ({ mediaType, data }: PromptImage) => `data:${mediaType};base64,${data}`

/** What was said before, as the entries of the model's own history. */
export function historyItems(events: readonly ChatEvent[]): object[] {
	return events.flatMap((event): object[] => {
		switch (event.kind) {
			case 'user':
				return [
					{
						type: 'message',
						role: 'user',
						content: [
							...(event.images ?? []).map((image) => ({ type: 'input_image', image_url: dataUrl(image) })),
							{ type: 'input_text', text: event.text },
						],
					},
				]
			case 'text':
				return [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: event.text }] }]
			case 'tool':
				// A call needs its result, which one that was cut off never got.
				if (!events.some((other) => other.kind === 'tool-result' && other.id === event.id)) return []
				return [{ type: 'function_call', call_id: event.id, name: event.name, arguments: JSON.stringify(event.input ?? {}) }]
			case 'tool-result':
				return [{ type: 'function_call_output', call_id: event.id, output: event.summary }]
			default:
				return []
		}
	})
}

interface Live {
	codex: LineRpc
	threadId: string
	/** The turn it is on. */
	turnId: string | null
}

/** Codex, through `codex app-server`. */
export class CodexAgent extends HostedAgent {
	protected readonly install: CodexCli
	private live: Live | null = null
	protected busy = false

	constructor(bridge: AgentBridge, events: AgentEvents, options: { path?: string | undefined } = {}) {
		super('codex', bridge, events)
		this.install = new CodexCli({ path: options.path, onChange: events.onChange, log: events.log })
	}

	protected end(): void {
		const live = this.live
		this.live = null
		this.busy = false
		live?.codex.close()
	}

	interrupt(): void {
		const { codex, threadId, turnId } = this.live ?? {}
		// It ends the turn, which is what the panel hears about.
		if (turnId) codex?.call('turn/interrupt', { threadId, turnId }).catch(() => {})
	}

	private async open(earlier: readonly ChatEvent[]): Promise<Live> {
		const path = this.install.path
		if (!path) throw new Error('Codex isn’t installed.')
		const is = () => this.live?.codex === codex
		const codex = start(path, {
			onNotification: (method, params) => {
				if (is()) this.hear(method, params)
			},
			onRequest: (method, params) => this.answer(method, params),
			onExit: (reason) => {
				if (!is()) return
				const { busy } = this
				this.end()
				if (busy) this.finish(`Codex stopped: ${reason}`)
			},
		})
		try {
			await greet(codex)
			const started = await codex.call(
				'thread/start',
				{
					...limited(this.bridge.getManifest() ?? []),
					baseInstructions: systemPrompt({ web: false }),
					developerInstructions: 'The Lifeboard tools are the only tools you have.',
				},
				ANSWER_MS
			)
			const thread = isRecord(started) && isRecord(started.thread) ? started.thread : {}
			const threadId = String(thread.id)
			const items = historyItems(earlier)
			if (items.length > 0) await codex.call('thread/inject_items', { threadId, items }, ANSWER_MS)
			return { codex, threadId, turnId: null }
		} catch (error) {
			codex.close()
			throw error
		}
	}

	protected async send(turn: Turn, chat: KeptChat, earlier: readonly ChatEvent[]): Promise<void> {
		if (!this.live) {
			const live = await this.open(earlier)
			if (this.chat !== chat) return live.codex.close()
			this.live = live
		}
		const { codex, threadId, turnId } = this.live
		const preamble = formatTurnContext(turn.context)
		const input = [
			...turn.images.map((image) => ({ type: 'image', url: dataUrl(image) })),
			{ type: 'text', text: preamble ? `${preamble}\n\n${turn.text}` : turn.text, text_elements: [] },
		]
		if (turnId) {
			try {
				await codex.call('turn/steer', { threadId, input, expectedTurnId: turnId }, ANSWER_MS)
				return
			} catch {
				// It finished in the meantime, so this is a turn of its own.
			}
		}
		this.busy = true
		const started = await codex.call(
			'turn/start',
			{ threadId, input, ...(turn.selection ? { model: turn.selection.model, effort: turn.selection.effort } : {}) },
			ANSWER_MS
		)
		// Known from here on, so a message right behind this one joins the turn. A quick one may be over by now.
		if (this.busy && this.live && isRecord(started) && isRecord(started.turn)) this.live.turnId ??= String(started.turn.id)
	}

	private hear(method: string, params: Record<string, unknown>): void {
		const item = isRecord(params.item) ? params.item : {}
		switch (method) {
			case 'item/started':
				if (NEVER.has(String(item.type))) {
					this.end()
					this.finish('Codex tried to use something other than the board, so it was stopped.')
				} else if (item.type === 'reasoning') this.emit({ kind: 'status', text: 'Thinking…' })
				return
			case 'item/agentMessage/delta':
				this.emit({ kind: 'delta', text: String(params.delta) })
				return
			case 'item/completed':
				if (item.type === 'agentMessage' && typeof item.text === 'string') this.emit({ kind: 'text', text: item.text })
				return
			case 'thread/tokenUsage/updated': {
				const usage = isRecord(params.tokenUsage) ? params.tokenUsage : {}
				const used = isRecord(usage.last) ? Number(usage.last.totalTokens) : NaN
				const max = Number(usage.modelContextWindow)
				if (Number.isFinite(used)) this.emit({ kind: 'usage', used, max: max > 0 ? max : null })
				return
			}
			case 'error':
				if (params.willRetry === true) this.emit({ kind: 'status', text: 'Trying again…' })
				return
			case 'turn/completed':
				this.turnOver(isRecord(params.turn) && isRecord(params.turn.error) ? params.turn.error : null)
				return
		}
	}

	private turnOver(error: Record<string, unknown> | null): void {
		if (this.live) this.live.turnId = null
		this.busy = false
		if (error?.codexErrorInfo === 'unauthorized') {
			// Answered with the sign-in screen, and closed so that the next turn has the new login.
			this.install.signedOut()
			this.end()
			this.finish()
			return
		}
		this.finish(error ? readError(String(error.message)) : undefined)
	}

	/** Codex asks for the board's tools to be run here. It asks for nothing else it would be given. */
	private async answer(method: string, params: Record<string, unknown>): Promise<unknown> {
		if (method !== 'item/tool/call') throw new Error('Lifeboard doesn’t allow that.')
		const name = String(params.tool)
		const id = String(params.callId)
		this.emit({ kind: 'tool', id, name, input: params.arguments })

		// Looked up as it is called, so an operation the app has withdrawn is refused from that instant.
		const operation = resolveTool(this.bridge.getManifest() ?? [], name)
		const result = operation
			? await this.bridge.invoke(operation.id, params.arguments ?? {})
			: { ok: false as const, error: `${name} is not one of the board’s tools.` }
		const text = result.ok ? JSON.stringify(result.data ?? null, null, 2) : result.error
		const images = (result.ok && result.images) || []

		this.emit({ kind: 'tool-result', id, ok: result.ok, summary: summarise([{ text }, ...images.map(() => ({ type: 'image' }))]) })
		return {
			success: result.ok,
			contentItems: [{ type: 'inputText', text }, ...images.map((image) => ({ type: 'inputImage', imageUrl: dataUrl(image) }))],
		}
	}
}

/** Codex passes some failures on as the JSON it was sent. */
function readError(message: string): string {
	try {
		const parsed: unknown = JSON.parse(message)
		const inner = isRecord(parsed) && isRecord(parsed.error) ? parsed.error.message : isRecord(parsed) ? parsed.detail : null
		return typeof inner === 'string' ? inner : message
	} catch {
		return message
	}
}
