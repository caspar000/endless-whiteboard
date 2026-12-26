/**
 * What the desktop app (apps/desktop) gives the page it shows, as `window.lifeboardDesktop`. Its preload
 * script implements this; a browser has nothing there.
 *
 * The page comes from the server and the desktop app is installed on the Mac, so either can be the older
 * one. Anything added after version 0.1.0 is optional here, and the page checks for it before using it.
 */
export interface DesktopApi {
	/** The installed desktop app's version, `0.1.0`. */
	version: string
	/** A command id (`tab.new`) chosen in the Mac's menu bar. Returns the unsubscribe. */
	onCommand(listener: (commandId: string) => void): () => void
	/** Whether the window fills the screen, where the Mac hides its close, minimise and zoom buttons. */
	onFullScreen(listener: (fullScreen: boolean) => void): () => void
	/** Puts the window away. The app keeps running, as Mac apps do. */
	closeWindow(): void
	/** The process that runs the agents. Since 0.2.0. */
	agentHost?: DesktopAgentHost
	/** The small box a shortcut opens over any app, to put a note on a board. Since 0.3.0. */
	capture?: DesktopCapture
	/** Files dropped on the Dock icon, or opened with Lifeboard. Since 0.3.0. */
	files?: DesktopFiles
	/** Shows a notification, unless the window is in front. Clicking it brings the window up. Since 0.3.0. */
	notify?(notification: { title: string; body: string }): void
	/** Lifeboard's own settings on this Mac. Since 0.3.0. */
	preferences?: DesktopPreferences
	/** Newer versions of the desktop app itself. Since 0.5.0. */
	updates?: DesktopUpdates
}

export type UpdateState =
	/** A copy run from the repo, which has nothing to replace. */
	| { state: 'off' }
	/** This is the newest, as far as it knows. */
	| { state: 'none' }
	| { state: 'available'; version: string }
	/** `share` goes from 0 to 1. */
	| { state: 'downloading'; version: string; share: number }
	/** Downloaded and checked. Restarting moves to it. */
	| { state: 'ready'; version: string }
	| { state: 'failed'; version: string; reason: string }

export interface DesktopUpdates {
	/** Told the state now, and each time it changes. Returns the unsubscribe. */
	onState(listener: (state: UpdateState) => void): () => void
	/** Asks whether there is a newer one. Resolves with what is wrong when it can't tell. */
	check(): Promise<string | null>
	/** Downloads the one that is available, or tries again after it failed. */
	download(): void
	/** Quits, and opens the downloaded one. */
	restart(): void
}

export interface CaptureBoard {
	id: string
	name: string
}

export interface DesktopCapture {
	open(): void
	/** The boards the box offers, in order. */
	setBoards(boards: readonly CaptureBoard[]): void
	/** Asked to put `text` on a board. What the promise rejects with is shown in the box. */
	onAdd(add: (boardId: string, text: string) => Promise<void>): () => void
}

export interface OpenedFile {
	name: string
	data: Uint8Array<ArrayBuffer>
}

export interface DesktopFiles {
	/** The files waiting, which are the page's from then on. */
	take(): Promise<OpenedFile[]>
	/** More arrived. */
	onWaiting(listener: () => void): () => void
}

export interface PreferenceValues {
	/** The keys that open quick capture, as `ctrl+alt+n`, or `null` for none. */
	captureShortcut: string | null
	/** Whether the shortcut is Lifeboard's: `false` when another app already uses those keys. */
	captureShortcutWorks: boolean
	openAtLogin: boolean
}

export interface DesktopPreferences {
	get(): Promise<PreferenceValues>
	set(change: Partial<Pick<PreferenceValues, 'captureShortcut' | 'openAtLogin'>>): Promise<PreferenceValues>
}

/** Where the agent host is, for the page to connect to. */
export type AgentHostState =
	| { state: 'starting' }
	| { state: 'ready'; port: number; token: string }
	/** It kept stopping, and starting it again is up to the user. */
	| { state: 'failed'; reason: string }

export interface DesktopAgentHost {
	/** Told the state now, and each time it changes. Returns the unsubscribe. */
	onState(listener: (state: AgentHostState) => void): () => void
	restart(): void
	/** Asks the user for the command to run for that agent (`claude`), and restarts with it. */
	chooseCommand(agent: string): void
	/** Goes back to the one found on its own. */
	resetCommand(agent: string): void
}

declare global {
	interface Window {
		lifeboardDesktop?: DesktopApi
	}
}
