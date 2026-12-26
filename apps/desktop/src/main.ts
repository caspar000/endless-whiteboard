import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, dialog, ipcMain, Notification, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import type { CaptureBoard, PreferenceValues } from '../../web/src/desktop/api.ts'
import { AgentHost } from './agentHost.ts'
import { CHANNEL, type Role, type RoleReply } from './channels.ts'
import { installMenu } from './menu.ts'
import { OpenedFiles } from './openedFiles.ts'
import { QuickCapture } from './quickCapture.ts'
import { SettingsFile } from './settings.ts'
import { Updates } from './updates.ts'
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
	const capture = new QuickCapture({ settings, add: (note) => window.send(CHANNEL.captureNote, note) })
	const files = new OpenedFiles(
		() => window.send(CHANNEL.filesWaiting, undefined),
		(message, detail) => void window.ask((parent) => dialog.showMessageBox(parent, { type: 'warning', message, detail }))
	)

	const updates = new Updates({
		version: app.getVersion(),
		// …/Lifeboard.app/Contents/MacOS/Lifeboard
		bundle: app.isPackaged ? resolve(app.getPath('exe'), '../../..') : null,
		bundleId: 'net.darkroomlab.lifeboard',
		onState: (state) => window.send(CHANNEL.updates, state),
		quit: () => app.quit(),
		latest: process.env.LIFEBOARD_DESKTOP_LATEST,
		environment: ['LIFEBOARD_DESKTOP_DATA', 'LIFEBOARD_DESKTOP_LATEST'].flatMap((name) =>
			process.env[name] ? [`${name}=${process.env[name]}`] : []
		),
	})
	const tell = (type: 'info' | 'warning', message: string, detail?: string, buttons: string[] = ['OK']) =>
		window.ask((parent) => dialog.showMessageBox(parent, { type, message, ...(detail ? { detail } : {}), buttons, defaultId: 0, cancelId: buttons.length - 1 }))
	/** From the menu bar, where every answer is a dialog. The page shows the same in its sidebar. */
	const checkForUpdates = async () => {
		window.show()
		const problem = await updates.check()
		if (problem) return void tell('warning', 'Lifeboard couldn’t check for updates', problem)
		const found = updates.state
		if (found.state === 'off') return void tell('info', 'This copy runs from the repo, so it has no updates.')
		if (found.state === 'none') return void tell('info', 'Lifeboard is up to date', `Version ${app.getVersion()} is the newest.`)
		if (found.state === 'downloading') return void tell('info', `Lifeboard ${found.version} is downloading`)
		if (found.state !== 'ready') {
			const answer = await tell('info', `Lifeboard ${found.version} is out`, `You have ${app.getVersion()}.`, ['Update', 'Later'])
			if (answer?.response !== 0) return
			await updates.download()
		}
		const { state } = updates
		if (state.state === 'failed') return void tell('warning', 'The update didn’t work', state.reason)
		if (state.state !== 'ready') return
		const answer = await tell('info', `Lifeboard ${state.version} is ready`, 'Restart to use it.', ['Restart', 'Later'])
		if (answer?.response === 0) updates.restart()
	}

	const roleOf = ({ sender, senderFrame }: IpcMainEvent | IpcMainInvokeEvent): Role =>
		capture.owns(sender) ? 'capture' : window.roleOf(sender, senderFrame)
	/** Each message is answered only for the page it is meant for. */
	const on = (role: Role, channel: string, handle: (...args: unknown[]) => void) =>
		ipcMain.on(channel, (event, ...args: unknown[]) => {
			if (roleOf(event) === role) handle(...args)
		})
	const answer = (role: Role, channel: string, handle: (...args: unknown[]) => unknown) =>
		ipcMain.handle(channel, (event, ...args: unknown[]) => {
			if (roleOf(event) !== role) throw new Error('Not allowed.')
			return handle(...args)
		})
	const onPage = (channel: string, handle: (...args: unknown[]) => void) => on('app', channel, handle)

	ipcMain.on(CHANNEL.role, (event) => {
		event.returnValue = {
			role: roleOf(event),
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

	onPage(CHANNEL.captureOpen, () => capture.show())
	onPage(CHANNEL.captureBoards, (boards) => capture.setBoards(boards as CaptureBoard[]))
	onPage(CHANNEL.captureAdded, (id, problem) => capture.added(Number(id), problem === null ? null : String(problem)))
	on('capture', CHANNEL.captureState, () => capture.sendState())
	on('capture', CHANNEL.captureClose, () => capture.hide())
	answer('capture', CHANNEL.captureAdd, (board, text) => capture.add(String(board), String(text)))

	answer('app', CHANNEL.filesTake, () => files.take())
	onPage(CHANNEL.notify, (value) => {
		if (window.isInFront) return
		const { title, body } = value as { title: unknown; body: unknown }
		const notification = new Notification({ title: String(title), body: String(body) })
		notification.on('click', () => window.show())
		notification.show()
	})

	const preferences = (): PreferenceValues => ({
		captureShortcut: capture.shortcut,
		captureShortcutWorks: capture.works,
		openAtLogin: app.getLoginItemSettings().openAtLogin,
	})
	answer('app', CHANNEL.preferences, preferences)
	answer('app', CHANNEL.preferencesSet, (value) => {
		const { captureShortcut, openAtLogin } = value as Partial<PreferenceValues>
		if (captureShortcut === null || typeof captureShortcut === 'string') {
			settings.update({ captureShortcut })
			capture.register()
		}
		if (typeof openAtLogin === 'boolean') app.setLoginItemSettings({ openAtLogin })
		return preferences()
	})

	onPage(CHANNEL.updates, () => window.send(CHANNEL.updates, updates.state))
	answer('app', CHANNEL.updatesCheck, () => updates.check())
	onPage(CHANNEL.updatesDownload, () => void updates.download())
	onPage(CHANNEL.updatesRestart, () => updates.restart())

	answer('connect', CHANNEL.connectState, () => window.connectState)
	answer('connect', CHANNEL.connect, (address) => {
		const before = window.server
		return window.connect(String(address)).then((problem) => {
			if (window.server !== before) agentHost.restart()
			return problem
		})
	})

	// Before `ready` too: the Mac may have started the app to open a file.
	app.on('open-file', (event, path) => {
		event.preventDefault()
		files.add(path)
		if (app.isReady()) window.show()
	})
	app.on('second-instance', () => window.show())
	app.on('activate', () => window.show())
	app.on('will-quit', () => {
		agentHost.stop()
		updates.swap()
	})
	// On a Mac the app stays open without a window.
	app.on('window-all-closed', () => {})

	// Not a top-level await: Electron holds `ready` back until this module has finished.
	void app.whenReady().then(() => {
		guardSession(() => window.server)
		installMenu({
			command: (id) => window.command(id),
			chooseServer: () => window.chooseServer(),
			showWindow: () => window.show(),
			quickCapture: () => capture.show(),
			checkForUpdates: () => void checkForUpdates(),
		})
		capture.register()
		// Started by the Mac at login, it waits in the Dock.
		if (app.getLoginItemSettings().wasOpenedAtLogin) window.prepare()
		else window.show()
		agentHost.restart()
		updates.start()
	})
}
