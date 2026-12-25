import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, ipcMain } from 'electron'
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

	ipcMain.on(CHANNEL.role, (event) => {
		event.returnValue = {
			role: window.roleOf(event.sender, event.senderFrame),
			version: app.getVersion(),
			fullScreen: window.isFullScreen,
		} satisfies RoleReply
	})
	ipcMain.on(CHANNEL.closeWindow, (event) => {
		if (window.roleOf(event.sender, event.senderFrame) === 'app') window.hide()
	})
	ipcMain.handle(CHANNEL.connectState, (event) => {
		if (window.roleOf(event.sender, event.senderFrame) !== 'connect') throw new Error('Not allowed.')
		return window.connectState
	})
	ipcMain.handle(CHANNEL.connect, (event, address: unknown) => {
		if (window.roleOf(event.sender, event.senderFrame) !== 'connect') throw new Error('Not allowed.')
		return window.connect(String(address))
	})

	app.on('second-instance', () => window.show())
	app.on('activate', () => window.show())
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
	})
}
