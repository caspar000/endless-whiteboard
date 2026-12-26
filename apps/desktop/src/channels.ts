import type { CaptureBoard } from '../../web/src/desktop/api.ts'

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
	/** Quick capture: the page's boards, a note for the page and its answer. */
	captureOpen: 'lb:capture-open',
	captureBoards: 'lb:capture-boards',
	captureNote: 'lb:capture-note',
	captureAdded: 'lb:capture-added',
	/** Between the box and the main process. */
	captureState: 'lb:capture-state',
	captureAdd: 'lb:capture-add',
	captureClose: 'lb:capture-close',
	/** Files opened with the app: the page is told, and takes them. */
	filesWaiting: 'lb:files-waiting',
	filesTake: 'lb:files-take',
	notify: 'lb:notify',
	preferences: 'lb:preferences',
	preferencesSet: 'lb:preferences-set',
	/** Page → main: the state now, and then each change comes on the same channel. */
	updates: 'lb:updates',
	updatesCheck: 'lb:updates-check',
	updatesDownload: 'lb:updates-download',
	updatesRestart: 'lb:updates-restart',
	/** The built-in page that asks for a server. */
	connectState: 'lb:connect-state',
	connect: 'lb:connect',
} as const

/** `app` is the server's own pages, `connect` and `capture` the built-in ones. Anything else gets nothing. */
export type Role = 'app' | 'connect' | 'capture' | null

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

export interface CaptureState {
	boards: readonly CaptureBoard[]
	/** The board the last note went to. */
	board: string | null
}
