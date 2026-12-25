import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { app, BrowserWindow, nativeTheme, screen, session, shell, type Rectangle, type WebContents } from 'electron'
import { CHANNEL, type Role } from './channels.ts'
import { addContextMenu } from './contextMenu.ts'
import { answers, isExternalLink, isFrom, parseServer } from './server.ts'
import type { SettingsFile } from './settings.ts'

const DIST = fileURLToPath(new URL('.', import.meta.url))
const CONNECT_PAGE = join(DIST, 'connect.html')
const CONNECT_URL = pathToFileURL(CONNECT_PAGE).href

const DEFAULT_SIZE = { width: 1440, height: 920 }

/** What pages of the server may use. Everything else is refused, and an embed in a board gets only full screen. */
const SERVER_PERMISSIONS = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage'])

/** The remembered place, unless the screen it was on is gone. */
function placeFor(bounds: Rectangle | undefined): Partial<Rectangle> {
	if (!bounds) return DEFAULT_SIZE
	const { workArea } = screen.getDisplayMatching(bounds)
	const visible =
		bounds.x < workArea.x + workArea.width - 80 &&
		bounds.x + bounds.width > workArea.x + 80 &&
		bounds.y >= workArea.y - 1 &&
		bounds.y < workArea.y + workArea.height - 40
	return visible ? bounds : { width: bounds.width, height: bounds.height }
}

/** The one window, and the rules for what may happen in it. */
export class MainWindow {
	private window: BrowserWindow | null = null
	/** The server didn't answer the last time the window asked for it. */
	private failed = false
	private quitting = false
	private readonly settings: SettingsFile

	constructor(settings: SettingsFile) {
		this.settings = settings
		app.on('before-quit', () => {
			this.quitting = true
		})
	}

	get server(): string {
		return this.settings.get().server
	}

	get connectState() {
		return { server: this.server, failed: this.failed }
	}

	get isFullScreen(): boolean {
		return this.window?.isFullScreen() ?? false
	}

	/** What the page in this frame is to the app. Only the window's own page, never an embed inside it. */
	roleOf(contents: WebContents, frame: Electron.WebFrameMain | null): Role {
		if (!frame || !this.window || contents !== this.window.webContents || frame !== contents.mainFrame) return null
		if (isFrom(this.server, frame.url)) return 'app'
		return frame.url === CONNECT_URL ? 'connect' : null
	}

	/** Sends to the page, if it is one of the server's. */
	send(channel: string, value: unknown): void {
		const contents = this.window?.webContents
		if (contents && this.roleOf(contents, contents.mainFrame) === 'app') contents.send(channel, value)
	}

	/** Opens a dialog on the window. */
	async ask<T>(open: (parent: BrowserWindow) => Promise<T>): Promise<T | null> {
		return this.window ? open(this.window) : null
	}

	/** Loads the page without bringing up the window, as at login. */
	prepare(): void {
		this.window ??= this.create()
	}

	get isInFront(): boolean {
		return this.window?.isFocused() ?? false
	}

	show(): void {
		const window = (this.window ??= this.create())
		if (window.isMinimized()) window.restore()
		window.show()
		window.focus()
	}

	/** ⌘W with no tabs, and the red button. Hidden rather than destroyed: the page goes on syncing. */
	hide(): void {
		const window = this.window
		if (!window) return
		if (!window.isFullScreen()) return window.hide()
		// Hidden while full screen, it would leave an empty black space behind.
		window.once('leave-full-screen', () => window.hide())
		window.setFullScreen(false)
	}

	/** A command from the menu bar: the page's if the server's page is up. */
	command(id: string): void {
		const contents = this.window?.webContents
		const app = contents && this.roleOf(contents, contents.mainFrame) === 'app'
		if (id === 'tab.close' && (!app || !this.window?.isVisible())) return this.hide()
		this.show()
		this.send(CHANNEL.command, id)
	}

	chooseServer(): void {
		this.failed = false
		this.show()
		void this.window?.loadFile(CONNECT_PAGE)
	}

	/** Moves to another server. Resolves with what is wrong when it can't. */
	async connect(address: string): Promise<string | null> {
		const server = parseServer(address)
		if (!server) return 'That isn’t a server address. It starts with https://.'
		// The same server needs no answer first: the page may open from its offline copy.
		if (server !== this.server && !(await answers(server))) return 'No Lifeboard server answers there.'
		this.settings.update({ server })
		this.load()
		return null
	}

	private load(): void {
		this.window?.loadURL(`${this.server}/`).catch(() => {
			// `did-fail-load` below shows why.
		})
	}

	private create(): BrowserWindow {
		const window = new BrowserWindow({
			...placeFor(this.settings.get().bounds),
			// Narrower, the page would switch to its phone layout.
			minWidth: 800,
			minHeight: 560,
			show: false,
			title: 'Lifeboard',
			titleBarStyle: 'hidden',
			// Where styles.css leaves room for them (`[data-lb-desktop]`).
			trafficLightPosition: { x: 28, y: 23 },
			backgroundColor: nativeTheme.shouldUseDarkColors ? '#101012' : '#f6f6f8',
			webPreferences: {
				preload: join(DIST, 'preload.cjs'),
				sandbox: true,
				contextIsolation: true,
				nodeIntegration: false,
				spellcheck: true,
			},
		})
		this.window = window
		const contents = window.webContents

		window.on('close', (event) => {
			this.settings.update({ bounds: window.getNormalBounds() })
			if (this.quitting) return
			event.preventDefault()
			this.hide()
		})
		window.on('closed', () => {
			this.window = null
		})
		window.on('enter-full-screen', () => this.send(CHANNEL.fullScreen, true))
		window.on('leave-full-screen', () => this.send(CHANNEL.fullScreen, false))

		// Only the server's pages load in the window. Everything else opens in the browser.
		contents.setWindowOpenHandler(({ url }) => {
			if (isFrom(this.server, url)) void window.loadURL(url)
			else if (isExternalLink(url)) void shell.openExternal(url)
			return { action: 'deny' }
		})
		const guard = (event: { url: string; preventDefault(): void }) => {
			if (isFrom(this.server, event.url)) return
			event.preventDefault()
			if (isExternalLink(event.url)) void shell.openExternal(event.url)
		}
		contents.on('will-navigate', guard)
		contents.on('will-redirect', (event) => {
			// Unlike `will-navigate`, this also speaks for the frames of embeds, which go where they like.
			if (event.isMainFrame) guard(event)
		})
		contents.on('will-attach-webview', (event) => event.preventDefault())

		const showFailure = () => {
			this.failed = true
			void window.loadFile(CONNECT_PAGE)
		}
		contents.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
			// -3 is a load given up for another, and no failure.
			if (isMainFrame && code !== -3 && isFrom(this.server, url)) showFailure()
		})
		contents.on('did-navigate', (_event, url, status) => {
			if (!isFrom(this.server, url)) return
			// The proxy in front of a server that is down answers for it.
			if (status >= 500) showFailure()
			else this.failed = false
		})
		contents.on('render-process-gone', (_event, { reason }) => {
			if (reason !== 'clean-exit') this.load()
		})
		addContextMenu(contents)

		this.load()
		return window
	}
}

/** Permissions and downloads, which belong to the session rather than the window. */
export function guardSession(server: () => string): void {
	const { defaultSession } = session
	const allowed = (permission: string, origin: string, isMainFrame: boolean) =>
		permission === 'fullscreen' || (isMainFrame && isFrom(server(), origin) && SERVER_PERMISSIONS.has(permission))

	defaultSession.setPermissionRequestHandler((_contents, permission, done, details) =>
		done(allowed(permission, details.requestingUrl, details.isMainFrame))
	)
	defaultSession.setPermissionCheckHandler((_contents, permission, origin, details) =>
		allowed(permission, origin, details.isMainFrame)
	)
	defaultSession.on('will-download', (_event, item) => {
		item.setSaveDialogOptions({ defaultPath: join(app.getPath('downloads'), item.getFilename()) })
	})
}
