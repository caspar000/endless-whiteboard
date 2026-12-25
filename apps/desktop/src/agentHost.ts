import { randomBytes } from 'node:crypto'
import { utilityProcess, type UtilityProcess } from 'electron'
import type { AgentHostState } from '../../web/src/desktop/api.ts'

/** What packages/agent-host prints once it listens. */
const READY = 'lifeboard-agent-ready '

const RESTART_MS = 1_000
/** Stopping this often within a minute is not going to get better by itself. */
const MAX_STOPS = 5

export interface AgentHostOptions {
	/** The bundled `packages/agent-host`. */
	entry: string
	/** The only page that may connect. */
	origin: () => string
	/** The commands the user picked, by agent. */
	commands: () => Record<string, string>
	onState: (state: AgentHostState) => void
}

/** Runs the agent host as a process of its own, and starts it again when it stops. */
export class AgentHost {
	state: AgentHostState = { state: 'starting' }
	private child: UtilityProcess | null = null
	private timer: ReturnType<typeof setTimeout> | null = null
	private stops: number[] = []
	private readonly options: AgentHostOptions

	constructor(options: AgentHostOptions) {
		this.options = options
	}

	private set(state: AgentHostState): void {
		this.state = state
		this.options.onState(state)
	}

	/** Starts it, in place of the one there is. */
	restart(): void {
		this.stop()
		this.stops = []
		this.start()
	}

	stop(): void {
		if (this.timer) clearTimeout(this.timer)
		this.timer = null
		const child = this.child
		this.child = null
		child?.kill()
	}

	private start(): void {
		this.set({ state: 'starting' })
		const commands = Object.entries(this.options.commands()).map(([agent, path]) => [`LIFEBOARD_${agent.toUpperCase()}_PATH`, path])
		const child = utilityProcess.fork(this.options.entry, ['--port', '0', '--origin', this.options.origin()], {
			serviceName: 'Lifeboard Agent',
			// The token is in the environment because `ps` shows everybody a process's arguments.
			stdio: ['ignore', 'ignore', 'pipe'],
			env: { ...process.env, ...Object.fromEntries(commands), LIFEBOARD_AGENT_TOKEN: randomBytes(24).toString('base64url') },
		})
		this.child = child

		let line = ''
		let last = ''
		child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
			const lines = (line + chunk).split('\n')
			line = lines.pop() ?? ''
			for (const text of lines) {
				if (text.startsWith(READY)) {
					const { port, token } = JSON.parse(text.slice(READY.length)) as { port: number; token: string }
					if (this.child === child) this.set({ state: 'ready', port, token })
				} else if (text.trim()) last = text.trim()
			}
		})
		child.on('exit', () => {
			if (this.child !== child) return
			this.child = null
			const now = Date.now()
			this.stops = [...this.stops.filter((at) => now - at < 60_000), now]
			if (this.stops.length >= MAX_STOPS) {
				this.set({ state: 'failed', reason: `It keeps stopping.${last ? ` The last thing it said was: ${last}` : ''}` })
				return
			}
			this.set({ state: 'starting' })
			this.timer = setTimeout(() => this.start(), RESTART_MS)
		})
	}
}
