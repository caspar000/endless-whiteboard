import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, dialog, ipcMain, type IpcMainEvent } from 'electron'
import { AgentHost } from './agentHost.ts'
import { CHANNEL, type RoleReply } from './channels.ts'
import { installMenu } from './menu.ts'
import { SettingsFile } from './settings.ts'
import { guardSession, MainWindow } from './window.ts'

/**
 * The desktop app: one window on the Lifeboard server's own page (docs/desktop-plan.md). The interface,
 * the boards and the offline copy are the web app's; this adds what a browser tab can't have.
 */

// A copy run from the repo keeps its login and boards apart from the installed app's.
const data = process.env.LIFEBOARD_DESKTOP_DATA ?? join(app.getPath('appData'), app.isPackaged ? 'Lifeboard' : 'Lifeboard (development)')
mkdirSync(data, { recursive: true })
app.setPath('userData', data)

if (!app.requestSingleInstanceLock()) {
	app.quit()
} else {
	const settings = new SettingsFile(join(data, 'settings.json'))
	const window = new MainWindow(settings)
	const agentHost = new AgentHost({
		entry: fileURLToPath(new URL('./agent-host.js', import.meta.url)),
		origin: () => settings.get().server,
		commands: () => settings.get().commands ?? {},
		onState: (state) => window.send(CHANNEL.agentHost, state),
	})
	/** Only the server's own page may ask for these. */
	const onPage = (channel: string, handle: (...args: unknown[]) => void) =>
		ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
			if (window.roleOf(event.sender, event.senderFrame) === 'app') handle(...args)
		})

	ipcMain.on(CHANNEL.role, (event) => {
		event.returnValue = {
			role: window.roleOf(event.sender, event.senderFrame),
			version: app.getVersion(),
			fullScreen: window.isFullScreen,
		} satisfies RoleReply
	})
	onPage(CHANNEL.closeWindow, () => window.hide())
	onPage(CHANNEL.agentHost, () => window.send(CHANNEL.agentHost, agentHost.state))
	onPage(CHANNEL.agentRestart, () => agentHost.restart())
	const setCommand = (agent: string, path: string | undefined) => {
		const { [agent]: _before, ...others } = settings.get().commands ?? {}
		settings.update({ commands: path ? { ...others, [agent]: path } : others })
		agentHost.restart()
	}
	onPage(CHANNEL.agentReset, (agent) => setCommand(String(agent), undefined))
	onPage(CHANNEL.agentChoose, (agent) => {
		void window
			.ask((parent) =>
				dialog.showOpenDialog(parent, {
					message: `Choose the “${String(agent)}” command`,
					// Where command lines live is mostly hidden from the file dialog.
					properties: ['openFile', 'showHiddenFiles', 'treatPackageAsDirectory'],
				})
			)
			.then((answer) => answer?.filePaths[0] && setCommand(String(agent), answer.filePaths[0]))
	})
	ipcMain.handle(CHANNEL.connectState, (event) => {
		if (window.roleOf(event.sender, event.senderFrame) !== 'connect') throw new Error('Not allowed.')
		return window.connectState
	})
	ipcMain.handle(CHANNEL.connect, (event, address: unknown) => {
		if (window.roleOf(event.sender, event.senderFrame) !== 'connect') throw new Error('Not allowed.')
		const before = window.server
		return window.connect(String(address)).then((problem) => {
			if (window.server !== before) agentHost.restart()
			return problem
		})
	})

	app.on('second-instance', () => window.show())
	app.on('activate', () => window.show())
	app.on('will-quit', () => agentHost.stop())
	// On a Mac the app stays open without a window.
	app.on('window-all-closed', () => {})

	// Not a top-level await: Electron holds `ready` back until this module has finished.
	void app.whenReady().then(() => {
		guardSession(() => window.server)
		installMenu({
			command: (id) => window.command(id),
			chooseServer: () => window.chooseServer(),
			showWindow: () => window.show(),
		})
		window.show()
		agentHost.restart()
	})
}
