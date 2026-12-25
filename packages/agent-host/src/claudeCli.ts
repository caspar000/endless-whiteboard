import { createRequire } from 'node:module'
import { query, type ModelInfo } from '@anthropic-ai/claude-agent-sdk'
import { EFFORT_LEVELS, type AgentModelInfo } from '@lifeboard/mcp-server/protocol'
import { environmentFor } from './findCommand.js'
import { Install, type InstallOptions } from './install.js'

/** The copy that comes with the SDK. The desktop app leaves its 290 MB out, so there it isn't found. */
function bundledClaude(): string | null {
	try {
		const sdk = createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk')
		return createRequire(sdk).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`)
	} catch {
		return null
	}
}

/**
 * The models to offer, out of everything Claude Code answers to.
 *
 * Its list opens with a "Default" row that repeats another one, and ends with superseded models marked
 * `overflow`. Named by what each row resolves to today, so a remembered choice means the same model
 * tomorrow.
 */
export function offeredModels(listed: readonly (ModelInfo & { overflow?: boolean })[]): AgentModelInfo[] {
	return listed
		.filter((model) => model.value !== 'default' && !model.overflow)
		.map((model) => ({
			slug: model.resolvedModel ?? model.value,
			name: model.displayName,
			efforts: EFFORT_LEVELS.filter((level) => model.supportedEffortLevels?.includes(level)),
		}))
}

/** `claude auth status` as a yes or no, or `null` when that isn't what came back. */
export function readLoggedIn(answer: string | null): boolean | null {
	try {
		const status: unknown = JSON.parse(answer ?? '')
		if (typeof status !== 'object' || status === null || !('loggedIn' in status)) return null
		return status.loggedIn === true
	} catch {
		return null
	}
}

/** The user's own Claude Code. */
export class ClaudeCli extends Install {
	constructor(options: InstallOptions) {
		super({ id: 'claude', name: 'Claude Code', command: 'claude', login: ['auth', 'login'] }, options)
	}

	protected override fallback(): string | null {
		return bundledClaude()
	}

	protected async ask(path: string): Promise<void> {
		const loggedIn = readLoggedIn(await this.run(path, ['auth', 'status']))
		if (loggedIn === null) return this.unanswered(path)
		if (!loggedIn) return this.noLogin()
		this.move('ok')
		if (this.status.models.length === 0) await this.readModels(path)
	}

	/** Claude Code tells its models to a conversation, so this opens one and never says anything in it. */
	private async readModels(path: string): Promise<void> {
		let finish = () => {}
		const finished = new Promise<void>((resolve) => {
			finish = resolve
		})
		const conversation = query({
			prompt: (async function* () {
				await finished
			})(),
			options: { pathToClaudeCodeExecutable: path, env: environmentFor(path), settingSources: [], tools: [], strictMcpConfig: true },
		})
		// The query runs only while something reads it.
		void (async () => {
			try {
				for await (const _message of conversation);
			} catch {
				// Closed below, or failed, which the call beside it reports.
			}
		})()
		try {
			this.set({ models: offeredModels(await conversation.supportedModels()) })
		} catch (error) {
			this.log(`Could not list models: ${error instanceof Error ? error.message : String(error)}`)
		} finally {
			finish()
			conversation.close()
		}
	}
}
