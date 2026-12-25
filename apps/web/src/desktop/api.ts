/**
 * What the desktop app (apps/desktop) gives the page it shows, as `window.lifeboardDesktop`. Its preload
 * script implements this; a browser has nothing there.
 *
 * The page comes from the server and the desktop app is installed by hand, so either can be the older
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
