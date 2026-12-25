import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { query, type ModelInfo } from '@anthropic-ai/claude-agent-sdk'
import { EFFORT_LEVELS, type AgentInfo, type AgentModelInfo } from '@lifeboard/mcp-server/protocol'
import { environmentFor, findCommand, findInShell } from './findCommand.js'

const CLAUDE = { id: 'claude', name: 'Claude Code' }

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

/**
 * The user's own Claude Code: where it is, whether it is signed in, and which models it has.
 *
 * It is asked rather than guessed at. `index.ts` calls `check` again every few seconds while something is
 * wrong, so installing it or signing in from anywhere is noticed without restarting anything.
 */
export class ClaudeCli {
	private info: AgentInfo = { ...CLAUDE, state: 'checking', models: [] }
	private readonly preferred: string | undefined
	private readonly onChange: () => void
	private readonly log: (message: string) => void
	private askedShell = false
	private login: ChildProcess | null = null
	private checking: Promise<void> | null = null

	constructor(options: { path?: string; onChange: () => void; log: (message: string) => void }) {
		this.preferred = options.path
		this.onChange = options.onChange
		this.log = options.log
	}

	get status(): AgentInfo {
		return this.info
	}

	/** The command to run, or `undefined` before one is found. */
	get path(): string | undefined {
		return this.info.path
	}

	private set(next: AgentInfo): void {
		if (JSON.stringify(next) === JSON.stringify(this.info)) return
		this.info = next
		this.onChange()
	}

	/** The same install in another state. `detail` is left behind: it was about the state before. */
	private move(state: AgentInfo['state'], detail?: string): void {
		const { detail: _before, ...rest } = this.info
		this.set({ ...rest, state, ...(detail ? { detail } : {}) })
	}

	private async find(): Promise<string | null> {
		if (this.preferred && existsSync(this.preferred)) return this.preferred
		const found = findCommand('claude') ?? bundledClaude()
		if (found || this.askedShell) return found
		this.askedShell = true
		return findInShell('claude')
	}

	/** Runs `claude <args>` and resolves with what it printed, or `null` when it couldn't run at all. */
	private run(path: string, args: string[]): Promise<string | null> {
		return new Promise((resolve) => {
			execFile(path, args, { env: environmentFor(path), timeout: 20_000 }, (error, stdout) => {
				// `auth status` exits with 1 when signed out, having answered.
				resolve(error && !stdout ? null : stdout)
			})
		})
	}

	/** Looks at the machine as it is now. Runs one at a time. */
	check(): Promise<void> {
		this.checking ??= this.look().finally(() => {
			this.checking = null
		})
		return this.checking
	}

	private async look(): Promise<void> {
		const known = this.info.path
		const path = known && existsSync(known) ? known : await this.find()
		if (!path) {
			this.set({ ...CLAUDE, state: 'missing', models: [] })
			return
		}
		if (path !== known) {
			const version = /^\S+/.exec((await this.run(path, ['--version'])) ?? '')?.[0]
			this.set({
				...CLAUDE,
				state: 'checking',
				path,
				...(version ? { version } : {}),
				...(path === this.preferred ? { chosen: true } : {}),
				models: [],
			})
		}

		const loggedIn = readLoggedIn(await this.run(path, ['auth', 'status']))
		if (loggedIn === null) {
			this.move('missing', `${path} didn’t answer. Claude Code may need updating, or installing again.`)
		} else if (!loggedIn) {
			// A login under way answers for itself in `signIn`, and one that failed keeps its reason.
			if (this.info.state !== 'signing-in' && this.info.state !== 'signed-out') this.move('signed-out')
		} else {
			this.move('ok')
			if (this.info.models.length === 0) await this.readModels(path)
		}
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
			this.set({ ...this.info, models: offeredModels(await conversation.supportedModels()) })
		} catch (error) {
			this.log(`Could not list models: ${error instanceof Error ? error.message : String(error)}`)
		} finally {
			finish()
			conversation.close()
		}
	}

	/** A turn came back refused for want of a login, whatever the last look said. */
	signedOut(detail?: string): void {
		this.move('signed-out', detail)
	}

	/** Runs Claude Code's own login, which opens its page in the browser and waits for it. */
	signIn(): void {
		const path = this.info.path
		if (!path) return
		this.login?.kill()
		const login = spawn(path, ['auth', 'login'], { env: environmentFor(path), stdio: ['ignore', 'ignore', 'pipe'] })
		this.login = login
		let printed = ''
		login.stderr.setEncoding('utf8').on('data', (chunk: string) => {
			printed = `${printed}${chunk}`.slice(-500)
		})
		const over = async (problem: string) => {
			// A second press of the button replaced this one.
			if (this.login !== login) return
			this.login = null
			// A look already under way may have read the state from before the login finished.
			await this.checking
			await this.check()
			if (this.info.state === 'signing-in') this.move('signed-out', problem)
		}
		login.on('error', (error) => void over(error.message))
		login.on('close', (code) => void over(code === 0 ? '' : printed.trim().split('\n').pop() || 'The login did not finish.'))
		this.move('signing-in')
	}

	close(): void {
		this.login?.kill()
	}
}
