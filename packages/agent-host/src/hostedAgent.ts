import { randomUUID } from 'node:crypto'
import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import type { AgentInfo, ChatEvent, ChatSummary } from '@lifeboard/mcp-server/protocol'
import type { Agent, AgentEvents, Turn } from './agent.js'
import { ChatStore, type KeptChat } from './chatStore.js'
import type { Install } from './install.js'

/**
 * What Codex and OpenCode have in common: a program per conversation, whose words and tool calls this
 * passes to the panel and writes down.
 *
 * Claude Code is not one of these. Its SDK runs the program and it keeps its own transcripts.
 */
export abstract class HostedAgent implements Agent {
	protected readonly bridge: AgentBridge
	protected readonly events: AgentEvents
	protected abstract readonly install: Install
	protected readonly store: ChatStore
	/** The conversation on screen, or `null` for a new one that nothing has been said in. */
	protected chat: KeptChat | null = null
	/** One message is handed over at a time, so that the first has started a turn the second can join. */
	private handing: Promise<void> = Promise.resolve()
	private offered = ''

	constructor(id: string, bridge: AgentBridge, events: AgentEvents) {
		this.bridge = bridge
		this.events = events
		this.store = new ChatStore(id)
	}

	/** Whether the program is running a turn. */
	protected abstract readonly busy: boolean
	/**
	 * Hands the message over. Resolves once the agent has it, with `finish` called when it is done.
	 * `earlier` is what was said before it.
	 */
	protected abstract send(turn: Turn, chat: KeptChat, earlier: readonly ChatEvent[]): Promise<void>
	/** Stops the program. */
	protected abstract end(): void
	abstract interrupt(): void

	get status(): AgentInfo {
		return this.install.status
	}

	get activeId(): string | null {
		return this.chat?.id ?? null
	}

	check(): Promise<void> {
		return this.install.check()
	}

	signIn(): void {
		this.install.signIn()
	}

	async chats(): Promise<ChatSummary[]> {
		return this.store.list()
	}

	async openChat(sessionId: string | null): Promise<ChatEvent[]> {
		if (this.busy) this.save()
		this.end()
		this.chat = sessionId ? this.store.read(sessionId) : null
		return this.chat?.events ?? []
	}

	async removeChat(sessionId: string): Promise<void> {
		if (this.chat?.id === sessionId) {
			this.end()
			this.chat = null
		}
		this.store.remove(sessionId)
	}

	run(turn: Turn): Promise<void> {
		this.handing = this.handing.then(() => this.take(turn))
		return this.handing
	}

	private async take(turn: Turn): Promise<void> {
		const manifest = this.bridge.getManifest()
		if (!manifest?.length) {
			this.bridge.sendChat({ kind: 'done', error: 'Lifeboard is not connected, so there is nothing to act on yet.' })
			return
		}
		// The tools are settled as the program starts, so one that has a different set now starts again.
		const offered = JSON.stringify(manifest)
		if (offered !== this.offered && !this.busy) {
			this.end()
			this.offered = offered
		}

		const started = this.chat === null
		this.chat ??= { id: randomUUID(), title: titleOf(turn), updatedAt: 0, events: [] }
		const chat = this.chat
		try {
			const earlier = [...chat.events]
			chat.events.push({ kind: 'user', text: turn.text, ...(turn.images.length ? { images: [...turn.images] } : {}) })
			this.save()
			if (started) this.events.onChatStarted()
			await this.send(turn, chat, earlier)
		} catch (error) {
			// Another conversation was opened while this one was starting.
			if (this.chat !== chat) return
			this.finish(error instanceof Error ? error.message : String(error))
			this.end()
		}
	}

	/** Something for the panel to show. */
	protected emit(event: ChatEvent): void {
		this.bridge.sendChat(event)
		if (event.kind === 'text' || event.kind === 'tool' || event.kind === 'tool-result') this.chat?.events.push(event)
	}

	/** Nothing is left to do. */
	protected finish(error?: string): void {
		if (error) this.events.log(`${this.status.name}: ${error}`)
		this.save()
		this.bridge.sendChat({ kind: 'done', ...(error ? { error } : {}) })
		this.events.onIdle()
	}

	protected save(): void {
		if (!this.chat || this.chat.events.length === 0) return
		this.chat.updatedAt = Date.now()
		this.store.write(this.chat)
	}

	close(): void {
		if (this.busy) this.save()
		this.end()
		this.install.close()
	}
}

function titleOf(turn: Turn): string {
	const line = turn.text.trim().replace(/\s+/g, ' ')
	return line.length > 80 ? `${line.slice(0, 80)}…` : line || 'New chat'
}
