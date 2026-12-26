import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Rectangle } from 'electron'
import { DEFAULT_SERVER, parseServer } from './server.ts'

export interface Settings {
	server: string
	/** The window, where it was last. */
	bounds?: Rectangle
	/** The commands picked by hand, by agent: `{ claude: '/opt/homebrew/bin/claude' }`. */
	commands?: Record<string, string>
	/** What opens quick capture, `null` for nothing. */
	captureShortcut?: string | null
	/** The board the last captured note went to. */
	captureBoard?: string
}

function isRectangle(value: unknown): value is Rectangle {
	if (typeof value !== 'object' || value === null) return false
	const { x, y, width, height } = value as Record<string, unknown>
	return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
}

function isCommands(value: unknown): value is Record<string, string> {
	return typeof value === 'object' && value !== null && Object.values(value).every((path) => typeof path === 'string')
}

/** Read field by field, so a hand-edited or half-written file costs only what is wrong in it. */
export function parseSettings(text: string): Settings {
	let raw: Record<string, unknown> = {}
	try {
		const parsed: unknown = JSON.parse(text)
		if (typeof parsed === 'object' && parsed !== null) raw = parsed as Record<string, unknown>
	} catch {
		// The defaults below.
	}
	return {
		server: (typeof raw.server === 'string' && parseServer(raw.server)) || DEFAULT_SERVER,
		...(isRectangle(raw.bounds) ? { bounds: raw.bounds } : {}),
		...(isCommands(raw.commands) ? { commands: raw.commands } : {}),
		...(typeof raw.captureShortcut === 'string' || raw.captureShortcut === null ? { captureShortcut: raw.captureShortcut } : {}),
		...(typeof raw.captureBoard === 'string' ? { captureBoard: raw.captureBoard } : {}),
	}
}

/** The shell's own few settings, in one file. Everything else belongs to the page and its server. */
export class SettingsFile {
	private readonly path: string
	private current: Settings

	constructor(path: string) {
		this.path = path
		let text = ''
		try {
			text = readFileSync(path, 'utf8')
		} catch {
			// The first run.
		}
		this.current = parseSettings(text)
	}

	get(): Settings {
		return this.current
	}

	update(change: Partial<Settings>): void {
		this.current = { ...this.current, ...change }
		// Written beside and moved over, so quitting halfway never leaves half a file.
		writeFileSync(`${this.path}.new`, JSON.stringify(this.current, null, '\t'))
		renameSync(`${this.path}.new`, this.path)
	}
}
