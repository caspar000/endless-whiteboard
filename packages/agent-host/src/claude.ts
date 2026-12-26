import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import type { Agent, AgentEvents, Turn } from './agent.js'
import { ClaudeCli } from './claudeCli.js'
import { AgentSession } from './session.js'

/** Claude Code, through its SDK. */
export class ClaudeAgent implements Agent {
	private readonly cli: ClaudeCli
	private readonly session: AgentSession

	constructor(bridge: AgentBridge, events: AgentEvents, options: { path?: string | undefined; model?: string | undefined }) {
		this.cli = new ClaudeCli({ path: options.path, onChange: events.onChange, log: events.log })
		this.session = new AgentSession({
			bridge,
			...(options.model ? { model: options.model } : {}),
			claudePath: () => this.cli.path,
			onSignedOut: (detail) => this.cli.signedOut(detail),
			log: events.log,
			onIdle: events.onIdle,
			onChatStarted: events.onChatStarted,
		})
	}

	get status() {
		return this.cli.status
	}

	get activeId() {
		return this.session.activeId
	}

	check() {
		return this.cli.check()
	}

	signIn() {
		this.cli.signIn()
	}

	chats() {
		return this.session.chats()
	}

	openChat(sessionId: string | null) {
		return this.session.openChat(sessionId)
	}

	removeChat(sessionId: string) {
		return this.session.removeChat(sessionId)
	}

	run({ text, images, selection, context }: Turn) {
		return this.session.run(text, images, selection, context)
	}

	interrupt() {
		this.session.interrupt()
	}

	close() {
		this.session.interrupt()
		this.cli.close()
	}
}
