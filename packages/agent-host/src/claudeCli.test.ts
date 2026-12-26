import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AgentInfo } from '@lifeboard/mcp-server/protocol'
import { ClaudeCli, offeredModels, readLoggedIn } from './claudeCli.js'
import { environmentFor, findCommand } from './findCommand.js'

let folder: string

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'lifeboard-claude-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** A stand-in `claude`: a script that is signed in once the file `in` exists beside it. */
function fakeClaude(login = 'touch "$here/in"'): string {
	const path = join(folder, 'claude')
	writeFileSync(
		path,
		`#!/bin/sh
here="$(dirname "$0")"
case "$1 $2" in
	"--version ") echo "9.9.9 (Claude Code)" ;;
	"auth status") if [ -f "$here/in" ]; then echo '{"loggedIn":true}'; else echo '{"loggedIn":false}'; exit 1; fi ;;
	"auth login") ${login} ;;
	*) exit 1 ;;
esac
`
	)
	chmodSync(path, 0o755)
	return path
}

/** Every state it passes through, and a way to wait for one. */
function watched(path: string) {
	const seen: AgentInfo[] = []
	const cli: ClaudeCli = new ClaudeCli({ path, log: () => {}, onChange: () => seen.push(cli.status) })
	const reach = async (state: AgentInfo['state']) => {
		await expect.poll(() => cli.status.state, { timeout: 10_000 }).toBe(state)
		return cli.status
	}
	return { cli, seen, reach }
}

describe('finding a command', () => {
	it('looks through the PATH, and skips a file that can’t be run', () => {
		const other = mkdtempSync(join(tmpdir(), 'lifeboard-other-'))
		writeFileSync(join(other, 'claude'), 'not a program')
		const path = fakeClaude()
		expect(findCommand('claude', [other, folder].join(delimiter))).toBe(path)
		rmSync(other, { recursive: true })
	})

	it('puts the command’s own folder first on the PATH it runs with', () => {
		expect(environmentFor('/somewhere/odd/claude').PATH?.split(delimiter)[0]).toBe('/somewhere/odd')
	})
})

describe('Claude Code’s own state', () => {
	it('reads its login status, and an answer that isn’t one', () => {
		expect(readLoggedIn('{"loggedIn":true,"authMethod":"claude.ai"}')).toBe(true)
		expect(readLoggedIn('{"loggedIn":false}')).toBe(false)
		expect(readLoggedIn('error: unknown command')).toBeNull()
		expect(readLoggedIn(null)).toBeNull()
	})

	it('says signed out, then notices a login made anywhere else', async () => {
		const { cli } = watched(fakeClaude())
		await cli.check()
		expect(cli.status).toMatchObject({ state: 'signed-out', version: '9.9.9', path: join(folder, 'claude') })

		writeFileSync(join(folder, 'in'), '')
		await cli.check()
		expect(cli.status.state).toBe('ok')
	})

	it('goes through a login', async () => {
		const { cli, seen, reach } = watched(fakeClaude())
		await cli.check()
		cli.signIn()
		await reach('ok')
		expect(seen.map((info) => info.state)).toEqual(['checking', 'signed-out', 'signing-in', 'ok'])
	})

	it('says why a login failed, and keeps saying it', async () => {
		const { cli, reach } = watched(fakeClaude('echo "The code had expired." >&2; exit 1'))
		await cli.check()
		cli.signIn()
		expect(await reach('signed-out')).toMatchObject({ detail: 'The code had expired.' })
		await cli.check()
		expect(cli.status.detail).toBe('The code had expired.')
	})

	it('is missing when the command found doesn’t answer', async () => {
		const path = join(folder, 'claude')
		writeFileSync(path, '#!/bin/sh\nexit 1\n')
		chmodSync(path, 0o755)
		const { cli } = watched(path)
		await cli.check()
		expect(cli.status).toMatchObject({ state: 'missing', path })
	})
})

describe('the models offered', () => {
	it('leaves out the default row and superseded ones, and names each by what it resolves to', () => {
		const model = (value: string, extra = {}) => ({ value, displayName: value, description: '', ...extra })
		expect(
			offeredModels([
				model('default', { resolvedModel: 'claude-sonnet-5-6' }),
				model('opus', { resolvedModel: 'claude-opus-5-6', supportedEffortLevels: ['low', 'high'] }),
				model('haiku'),
				model('claude-opus-4-1', { overflow: true }),
			])
		).toEqual([
			{ slug: 'claude-opus-5-6', name: 'opus', efforts: ['low', 'high'] },
			{ slug: 'haiku', name: 'haiku', efforts: [] },
		])
	})
})
