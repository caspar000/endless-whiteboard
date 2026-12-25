import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import type { ChatEvent, OperationManifestEntry, OperationResult } from '@lifeboard/mcp-server/protocol'
import type { Agent, AgentEvents, Turn } from '../agent.js'

const operation = (id: string, properties: Record<string, unknown> = {}): OperationManifestEntry => ({
	id,
	title: id,
	description: `Does ${id}.`,
	readOnly: true,
	inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
})

/** The app's end of the bridge, with two operations and no app behind it. */
export class FakeBoard {
	manifest = [operation('board.list'), operation('node.insert', { type: { type: 'string', description: 'What to add.' } })]
	readonly invoked: [string, unknown][] = []
	readonly heard: ChatEvent[] = []
	result: OperationResult = { ok: true, data: { fine: true } }

	readonly bridge = {
		getManifest: () => this.manifest,
		invoke: async (id: string, args: unknown) => {
			this.invoked.push([id, args])
			return this.result
		},
		sendChat: (event: ChatEvent) => void this.heard.push(event),
	} as unknown as AgentBridge

	readonly events: AgentEvents = { onChange: () => {}, onChatStarted: () => {}, onIdle: () => {}, log: () => {} }

	get turnsOver(): number {
		return this.heard.filter((event) => event.kind === 'done').length
	}

	get said(): string[] {
		return this.heard.flatMap((event) => (event.kind === 'text' ? [event.text] : []))
	}

	/** Sends a message and waits until the agent has nothing left to do. */
	async ask(agent: Agent, text: string, model: string, extra: Partial<Turn> = {}): Promise<void> {
		const over = this.turnsOver + 1
		await agent.run({ text, images: [], selection: { model, effort: null }, context: null, ...extra })
		await this.until(() => this.turnsOver >= over)
	}

	async until(holds: () => boolean, timeout = 30_000): Promise<void> {
		const end = Date.now() + timeout
		while (!holds()) {
			if (Date.now() > end) throw new Error(`Waited too long. Heard: ${JSON.stringify(this.heard)}`)
			await new Promise((resolve) => setTimeout(resolve, 20))
		}
	}
}
