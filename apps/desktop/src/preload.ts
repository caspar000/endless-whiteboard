import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AgentHostState, DesktopApi } from '../../web/src/desktop/api.ts'
import { CHANNEL, type ConnectState, type RoleReply } from './channels.ts'

/** What the built-in connect page can do (static/connect.js). */
export interface ConnectApi {
	state(): Promise<ConnectState>
	/** Goes to that server. Resolves with what is wrong when it can't. */
	connect(address: string): Promise<string | null>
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

// The app draws its own strip to drag the window by. The login and connect pages have none, so they get one.
window.addEventListener('DOMContentLoaded', () => {
	if (document.getElementById('root')) return
	const strip = document.createElement('div')
	strip.style.cssText = 'position: fixed; inset: 0 0 auto; height: 52px; -webkit-app-region: drag'
	document.body.append(strip)
})
