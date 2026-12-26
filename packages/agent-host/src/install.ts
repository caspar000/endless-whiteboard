import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { AgentInfo } from '@lifeboard/mcp-server/protocol'
import { environmentFor, findCommand, findInShell } from './findCommand.js'

export interface InstallOptions {
	/** The command to run, over any that would be found. */
	path?: string | undefined
	onChange: () => void
	log: (message: string) => void
}

/** An agent's command line, as it is on this machine. */
interface Program {
	id: string
	name: string
	command: string
	/** What makes it log in, by opening a page in the browser and waiting for it. Not every one can. */
	login?: string[]
}

/**
 * An agent's own command line: where it is, whether it is signed in, and which models it has.
 *
 * It is asked rather than guessed at. `index.ts` calls `check` again every few seconds while something is
 * wrong, so installing it or signing in from anywhere is noticed without restarting anything.
 */
export abstract class Install {
	private info: AgentInfo
	private readonly program: Program
	private readonly preferred: string | undefined
	private readonly onChange: () => void
	protected readonly log: (message: string) => void
	private askedShell = false
	private login: ChildProcess | null = null
	private checking: Promise<void> | null = null

	constructor(program: Program, options: InstallOptions) {
		this.program = program
		this.info = { ...this.blank, state: 'checking' }
		this.preferred = options.path
		this.onChange = options.onChange
		this.log = options.log
	}

	/** Finds out whether the command found is signed in, and its models. Ends in `set` or `move`. */
	protected abstract ask(path: string): Promise<void>

	/** Another place to look for it, after the usual ones. */
	protected fallback(): string | null {
		return null
	}

	private get blank() {
		return { id: this.program.id, name: this.program.name, models: [] }
	}

	get status(): AgentInfo {
		return this.info
	}

	/** The command to run, or `undefined` before one is found. */
	get path(): string | undefined {
		return this.info.path
	}

	protected set(next: Partial<AgentInfo>): void {
		const info = { ...this.info, ...next }
		if (JSON.stringify(info) === JSON.stringify(this.info)) return
		this.info = info
		this.onChange()
	}

	/** The same install in another state. `detail` is left behind: it was about the state before. */
	protected move(state: AgentInfo['state'], detail?: string): void {
		const { detail: _before, ...rest } = this.info
		const next = { ...rest, state, ...(detail ? { detail } : {}) }
		if (JSON.stringify(next) === JSON.stringify(this.info)) return
		this.info = next
		this.onChange()
	}

	private async find(): Promise<string | null> {
		if (this.preferred && existsSync(this.preferred)) return this.preferred
		const found = findCommand(this.program.command) ?? this.fallback()
		if (found || this.askedShell) return found
		this.askedShell = true
		return findInShell(this.program.command)
	}

	/** Runs `<command> <args>` and resolves with what it printed, or `null` when it couldn't run at all. */
	protected run(path: string, args: string[], options: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): Promise<string | null> {
		return new Promise((resolve) => {
			execFile(
				path,
				args,
				{ env: environmentFor(path), timeout: 20_000, maxBuffer: 32 * 1024 * 1024, ...options },
				(error, stdout) => {
					// `claude auth status` exits with 1 when signed out, having answered.
					resolve(error && !stdout ? null : stdout)
				}
			)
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
			if (this.info.state === 'missing' && !known) return
			this.info = { ...this.blank, state: 'missing' }
			this.onChange()
			return
		}
		if (path !== known) {
			const version = /\d+\.\d+\S*/.exec((await this.run(path, ['--version'])) ?? '')?.[0]
			this.info = {
				...this.blank,
				state: 'checking',
				path,
				...(version ? { version } : {}),
				...(path === this.preferred ? { chosen: true } : {}),
			}
			this.onChange()
		}
		try {
			await this.ask(path)
		} catch (error) {
			this.log(`Could not ask ${this.program.name}: ${error instanceof Error ? error.message : String(error)}`)
			this.unanswered(path)
		}
	}

	protected unanswered(path: string): void {
		this.move('missing', `${path} didn’t answer. ${this.program.name} may need updating, or installing again.`)
	}

	/** It answered that it has no login. */
	protected noLogin(): void {
		// A login under way answers for itself in `signIn`, and one that failed keeps its reason.
		if (this.info.state !== 'signing-in' && this.info.state !== 'signed-out') this.move('signed-out')
	}

	/** A turn came back refused for want of a login, whatever the last look said. */
	signedOut(detail?: string): void {
		this.move('signed-out', detail)
	}

	/** Runs the agent's own login, which opens its page in the browser and waits for it. */
	signIn(): void {
		const path = this.info.path
		if (!path || !this.program.login) return
		this.login?.kill()
		const login = spawn(path, this.program.login, { env: environmentFor(path), stdio: ['ignore', 'ignore', 'pipe'] })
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
