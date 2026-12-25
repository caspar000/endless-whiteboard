import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { DEFAULT_SERVER } from './server.ts'
import { parseSettings, SettingsFile } from './settings.ts'

it('falls back field by field when the file is damaged', () => {
	expect(parseSettings('{ half')).toEqual({ server: DEFAULT_SERVER })
	expect(parseSettings('null')).toEqual({ server: DEFAULT_SERVER })
	const bounds = { x: 1, y: 2, width: 900, height: 700 }
	expect(parseSettings(JSON.stringify({ server: 'ftp://x', bounds }))).toEqual({ server: DEFAULT_SERVER, bounds })
	expect(parseSettings(JSON.stringify({ server: 'https://a.net', bounds: { x: 1 } }))).toEqual({ server: 'https://a.net' })
	expect(parseSettings(JSON.stringify({ server: 'https://a.net', commands: { claude: 1 } }))).toEqual({ server: 'https://a.net' })
	expect(parseSettings(JSON.stringify({ commands: { claude: '/bin/claude' } })).commands).toEqual({ claude: '/bin/claude' })
})

it('keeps what was saved', () => {
	const path = join(mkdtempSync(join(tmpdir(), 'lb-settings-')), 'settings.json')
	new SettingsFile(path).update({ server: 'https://a.net' })
	expect(new SettingsFile(path).get().server).toBe('https://a.net')
})
