import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AgentHostState, DesktopApi, OpenedFile, PreferenceValues, UpdateState } from '../../web/src/desktop/api.ts'
import { CHANNEL, type CaptureState, type ConnectState, type RoleReply } from './channels.ts'

/** What the built-in connect page can do (static/connect.js). */
export interface ConnectApi {
	state(): Promise<ConnectState>
	/** Goes to that server. Resolves with what is wrong when it can't. */
	connect(address: string): Promise<string | null>
}

/** What the quick capture box can do (static/capture.js). */
export interface CaptureApi {
	/** Told now, and each time the box opens. */
	onState(listener: (state: CaptureState) => void): void
	/** Resolves with what is wrong when the note couldn't be added. */
	add(board: string, text: string): Promise<string | null>
	close(): void
}

function listen<T>(channel: string, listener: (value: T) => void): () => void {
	const handler = (_event: IpcRendererEvent, value: T) => listener(value)
	ipcRenderer.on(channel, handler)
	return () => ipcRenderer.off(channel, handler)
}

const { role, version, fullScreen } = ipcRenderer.sendSync(CHANNEL.role) as RoleReply

if (role === 'app') {
	const api: DesktopApi = {
		version,
		onCommand: (listener) => listen(CHANNEL.command, listener),
		onFullScreen: (listener) => {
			listener(fullScreen)
			return listen(CHANNEL.fullScreen, listener)
		},
		closeWindow: () => ipcRenderer.send(CHANNEL.closeWindow),
		agentHost: {
			onState: (listener: (state: AgentHostState) => void) => {
				const stop = listen(CHANNEL.agentHost, listener)
				ipcRenderer.send(CHANNEL.agentHost)
				return stop
			},
			restart: () => ipcRenderer.send(CHANNEL.agentRestart),
			chooseCommand: (agent) => ipcRenderer.send(CHANNEL.agentChoose, agent),
			resetCommand: (agent) => ipcRenderer.send(CHANNEL.agentReset, agent),
		},
		capture: {
			open: () => ipcRenderer.send(CHANNEL.captureOpen),
			setBoards: (boards) => ipcRenderer.send(CHANNEL.captureBoards, boards),
			onAdd: (add) =>
				listen<{ id: number; board: string; text: string }>(CHANNEL.captureNote, ({ id, board, text }) => {
					add(board, text).then(
						() => ipcRenderer.send(CHANNEL.captureAdded, id, null),
						(error: unknown) => ipcRenderer.send(CHANNEL.captureAdded, id, error instanceof Error ? error.message : String(error))
					)
				}),
		},
		files: {
			take: () => ipcRenderer.invoke(CHANNEL.filesTake) as Promise<OpenedFile[]>,
			onWaiting: (listener) => listen(CHANNEL.filesWaiting, () => listener()),
		},
		notify: (notification) => ipcRenderer.send(CHANNEL.notify, notification),
		preferences: {
			get: () => ipcRenderer.invoke(CHANNEL.preferences) as Promise<PreferenceValues>,
			set: (change) => ipcRenderer.invoke(CHANNEL.preferencesSet, change) as Promise<PreferenceValues>,
		},
		updates: {
			onState: (listener: (state: UpdateState) => void) => {
				const stop = listen(CHANNEL.updates, listener)
				ipcRenderer.send(CHANNEL.updates)
				return stop
			},
			check: () => ipcRenderer.invoke(CHANNEL.updatesCheck) as Promise<string | null>,
			download: () => ipcRenderer.send(CHANNEL.updatesDownload),
			restart: () => ipcRenderer.send(CHANNEL.updatesRestart),
		},
	}
	contextBridge.exposeInMainWorld('lifeboardDesktop', api)
}

if (role === 'connect') {
	const api: ConnectApi = {
		state: () => ipcRenderer.invoke(CHANNEL.connectState) as Promise<ConnectState>,
		connect: (address) => ipcRenderer.invoke(CHANNEL.connect, address) as Promise<string | null>,
	}
	contextBridge.exposeInMainWorld('lifeboardConnect', api)
}

if (role === 'capture') {
	const api: CaptureApi = {
		onState: (listener) => {
			listen(CHANNEL.captureState, listener)
			ipcRenderer.send(CHANNEL.captureState)
		},
		add: (board, text) => ipcRenderer.invoke(CHANNEL.captureAdd, board, text) as Promise<string | null>,
		close: () => ipcRenderer.send(CHANNEL.captureClose),
	}
	contextBridge.exposeInMainWorld('lifeboardCapture', api)
}

// The app draws its own strip to drag the window by. The login and connect pages have none, so they get one.
window.addEventListener('DOMContentLoaded', () => {
	if (role === 'capture' || document.getElementById('root')) return
	const strip = document.createElement('div')
	strip.style.cssText = 'position: fixed; inset: 0 0 auto; height: 52px; -webkit-app-region: drag'
	document.body.append(strip)
})
