import { AgentBridge, type BridgeOptions } from '@lifeboard/mcp-server/bridge'
import type { OperationManifestEntry, OperationResult } from '@lifeboard/mcp-server/protocol'

/** Something the host does itself, because a page can't: it needs programs and files of this Mac. */
export interface HostTool {
	entry: OperationManifestEntry
	run: (args: Record<string, unknown>) => Promise<OperationResult>
}

export type Invoke = (operation: string, args: Record<string, unknown>) => Promise<OperationResult>

/** The page's operations with the host's own among them, so every agent gets both the same way. */
export class HostBridge extends AgentBridge {
	private readonly tools: readonly HostTool[]

	constructor(tools: (page: Invoke) => readonly HostTool[], options: BridgeOptions) {
		super(options)
		this.tools = tools((operation, args) => super.invoke(operation, args))
	}

	override getManifest(): OperationManifestEntry[] | null {
		const page = super.getManifest()
		return page && [...page, ...this.tools.map((tool) => tool.entry)]
	}

	override async invoke(operation: string, args: unknown): Promise<OperationResult> {
		const tool = this.tools.find((t) => t.entry.id === operation)
		if (!tool) return super.invoke(operation, args)
		try {
			return await tool.run((args ?? {}) as Record<string, unknown>)
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) }
		}
	}
}
