import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BrowserWindow, globalShortcut, screen, type WebContents } from 'electron'
import type { CaptureBoard } from '../../web/src/desktop/api.ts'
import { CHANNEL, type CaptureState } from './channels.ts'
import type { SettingsFile } from './settings.ts'

const DIST = fileURLToPath(new URL('.', import.meta.url))
const PAGE = join(DIST, 'capture.html')
const SIZE = { width: 560, height: 196 }

/** What opens the box until Settings says otherwise. */
export const DEFAULT_SHORTCUT = 'ctrl+alt+n'
/** How long the page has to open the board and write the note. A big board takes a while to open. */
const ANSWER_MS = 25_000

export interface QuickCaptureOptions {
	settings: SettingsFile
	/** Hands a note to the page. */
	add: (note: { id: number; board: string; text: string }) => void
}

/**
 * The small box a global shortcut opens over whatever is on screen. What is typed there goes to the page,
 * which writes it on the board picked in the box.
 */
export class QuickCapture {
	/** Whether the shortcut is ours: `false` when another app has it. */
	works = true
	private boards: readonly CaptureBoard[] = []
	private window: BrowserWindow | null = null
	private registered: string | null = null
	private nextId = 1
	private readonly waiting = new Map<number, (problem: string | null) => void>()
	private readonly options: QuickCaptureOptions

	constructor(options: QuickCaptureOptions) {
		this.options = options
	}

	/** `null` when it is switched off. */
	get shortcut(): string | null {
		const { captureShortcut } = this.options.settings.get()
		return captureShortcut === undefined ? DEFAULT_SHORTCUT : captureShortcut
	}

	private get state(): CaptureState {
		return { boards: this.boards, board: this.options.settings.get().captureBoard ?? null }
	}

	/** Takes the shortcut in the settings, in place of the one before. */
	register(): void {
		if (this.registered) globalShortcut.unregister(this.registered)
		this.registered = null
		this.works = true
		const { shortcut } = this
		if (!shortcut) return
		try {
			this.works = globalShortcut.register(shortcut, () => this.toggle())
		} catch {
			// Keys Electron has no name for.
			this.works = false
		}
		if (this.works) this.registered = shortcut
	}

	/** Empty while the page has no boards to offer: nobody is logged in. */
	setBoards(boards: readonly CaptureBoard[]): void {
		this.boards = boards
		this.sendState()
	}

	sendState(): void {
		this.window?.webContents.send(CHANNEL.captureState, this.state)
	}

	owns(contents: WebContents): boolean {
		return contents === this.window?.webContents
	}

	toggle(): void {
		if (this.window?.isVisible()) this.window.hide()
		else this.show()
	}

	show(): void {
		const window = (this.window ??= this.create())
		const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
		window.setBounds({
			...SIZE,
			x: Math.round(workArea.x + (workArea.width - SIZE.width) / 2),
			y: Math.round(workArea.y + workArea.height * 0.2),
		})
		this.sendState()
		window.show()
	}

	hide(): void {
		this.window?.hide()
	}

	/** Resolves with what went wrong, or `null` once the note is on the board. */
	add(board: string, text: string): Promise<string | null> {
		this.options.settings.update({ captureBoard: board })
		return new Promise((resolve) => {
			const id = this.nextId++
			const done = (problem: string | null) => {
				clearTimeout(timer)
				this.waiting.delete(id)
				resolve(problem)
			}
			const timer = setTimeout(() => done('Lifeboard didn’t answer. Your text is still here.'), ANSWER_MS)
			this.waiting.set(id, done)
			this.options.add({ id, board, text })
		})
	}

	/** The page's answer to `add`. */
	added(id: number, problem: string | null): void {
		this.waiting.get(id)?.(problem)
	}

	private create(): BrowserWindow {
		const window = new BrowserWindow({
			...SIZE,
			// A panel takes the keys without bringing the whole app to the front, so closing it leaves you
			// where you were.
			type: 'panel',
			frame: false,
			show: false,
			resizable: false,
			fullscreenable: false,
			maximizable: false,
			minimizable: false,
			alwaysOnTop: true,
			skipTaskbar: true,
			transparent: true,
			title: 'Quick capture',
			webPreferences: { preload: join(DIST, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
		})
		// Over full-screen apps too. Without the last option the app would leave the Dock.
		window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
		window.on('blur', () => window.hide())
		window.on('closed', () => {
			this.window = null
		})
		window.webContents.on('will-navigate', (event) => event.preventDefault())
		window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
		void window.loadFile(PAGE)
		return window
	}
}
