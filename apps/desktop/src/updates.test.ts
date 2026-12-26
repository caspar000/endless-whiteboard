import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import type { UpdateState } from '../../web/src/desktop/api.ts'
import { parseRelease, Updates } from './updates.ts'

const SHA = 'a'.repeat(64)
const asset = { name: 'Lifeboard-mac.zip', digest: `sha256:${SHA}`, size: 5, browser_download_url: 'https://github.com/x.zip' }

it('reads the Mac app’s release, and nothing else’s', () => {
	expect(parseRelease({ tag_name: 'desktop-v0.6.0', assets: [{ name: 'notes.txt' }, asset] })).toEqual({
		version: '0.6.0',
		url: 'https://github.com/x.zip',
		size: 5,
		sha256: SHA,
	})
	// Without a checksum there is nothing to hold the download against.
	const { digest: _digest, ...unchecked } = asset
	for (const bad of [null, {}, { tag_name: 'v1.0.0', assets: [asset] }, { tag_name: 'desktop-v1.0.0', assets: [] }, { tag_name: 'desktop-v1.0.0', assets: [unchecked] }])
		expect(parseRelease(bad)).toBeNull()
})

let server: Server | null = null
afterEach(() => server?.close())

/** An app at 0.5.0, and a GitHub whose newest release is `version` with `digest` for its zip. */
async function setUp(version: string, digest: string) {
	server = createServer((request, response) => {
		const url = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/zip`
		if (request.url === '/zip') return void response.end('hello')
		response.end(JSON.stringify({ tag_name: `desktop-v${version}`, assets: [{ ...asset, digest: `sha256:${digest}`, browser_download_url: url }] }))
	})
	await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done))
	const folder = mkdtempSync(join(tmpdir(), 'lifeboard-updates-'))
	const bundle = join(folder, 'Lifeboard.app')
	mkdirSync(bundle)
	const seen: UpdateState['state'][] = []
	const updates = new Updates({
		version: '0.5.0',
		bundle,
		bundleId: 'net.darkroomlab.lifeboard',
		onState: ({ state }) => seen.push(state),
		quit: () => seen.push('off'),
		latest: `http://127.0.0.1:${(server.address() as AddressInfo).port}/latest`,
	})
	return { updates, seen, folder, bundle }
}

it('offers only a newer version', async () => {
	const same = await setUp('0.5.0', SHA)
	expect(await same.updates.check()).toBeNull()
	expect(same.updates.state).toEqual({ state: 'none' })
	server?.close()
	const newer = await setUp('0.10.0', SHA)
	await newer.updates.check()
	expect(newer.updates.state).toEqual({ state: 'available', version: '0.10.0' })
})

it('refuses a download that isn’t the file GitHub lists, and leaves the app alone', async () => {
	const { updates, seen, folder, bundle } = await setUp('0.6.0', SHA)
	await updates.check()
	await updates.download()
	expect(updates.state).toMatchObject({ state: 'failed', version: '0.6.0', reason: 'The download was damaged on the way.' })
	updates.restart()
	expect(seen).not.toContain('off')
	expect(existsSync(bundle)).toBe(true)
	expect(readdirSync(folder)).toEqual(['Lifeboard.app'])
})

it('refuses a file that matches but isn’t an app', async () => {
	const { updates, folder } = await setUp('0.6.0', createHash('sha256').update('hello').digest('hex'))
	await updates.check()
	await updates.download()
	expect(updates.state.state).toBe('failed')
	expect(readdirSync(folder)).toEqual(['Lifeboard.app'])
})

it('says so when GitHub can’t be reached, and shows nothing for it', async () => {
	const { updates } = await setUp('0.6.0', SHA)
	server?.close()
	server?.closeAllConnections()
	expect(await updates.check()).toMatch(/can’t be reached/)
	expect(updates.state).toEqual({ state: 'none' })
})

it('has nothing to update in a copy run from the repo', () => {
	expect(new Updates({ version: '0.5.0', bundle: null, bundleId: '', onState: () => {}, quit: () => {} }).state).toEqual({ state: 'off' })
})
