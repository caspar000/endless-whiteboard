/** The messages between the main process and the preload script. */
export const CHANNEL = {
	/** Sync, page → main: what this page is, which decides what it gets. */
	role: 'lb:role',
	command: 'lb:command',
	fullScreen: 'lb:full-screen',
	closeWindow: 'lb:close-window',
	/** Page → main: the state now, and then each change comes on the same channel. */
	agentHost: 'lb:agent-host',
	agentRestart: 'lb:agent-restart',
	agentChoose: 'lb:agent-choose',
	agentReset: 'lb:agent-reset',
	/** The built-in page that asks for a server. */
	connectState: 'lb:connect-state',
	connect: 'lb:connect',
} as const

/** `app` is the server's own pages, `connect` the built-in one. Anything else gets nothing. */
export type Role = 'app' | 'connect' | null

export interface RoleReply {
	role: Role
	version: string
	fullScreen: boolean
}

export interface ConnectState {
	server: string
	/** The server didn't answer, rather than the menu asking for another address. */
	failed: boolean
}
