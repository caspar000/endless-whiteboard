import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, test } from '@playwright/test'
import { logIn, newProfile } from './app.ts'

const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
const versionOf = (app: string) =>
	execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
const processOf = (app: string) => {
	try {
		return execFileSync('pgrep', ['-f', `^${app}/Contents/MacOS/Lifeboard`], { encoding: 'utf8' }).trim()
	} catch {
		return ''
	}
}

test('the installed app downloads a newer one, and restarts as it', async () => {
	test.setTimeout(240_000)
	const work = realpathSync(mkdtempSync(join(tmpdir(), 'lifeboard-update-e2e-')))
	// `LB_UPDATE_FOLDER=/Applications` tries it where macOS guards apps the most.
	const folder = process.env.LB_UPDATE_FOLDER ? realpathSync(mkdtempSync(join(process.env.LB_UPDATE_FOLDER, 'Lifeboard test '))) : join(work, 'Applications')
	execFileSync('mkdir', ['-p', folder, join(work, 'next')])
	const app = join(folder, 'Lifeboard.app')
	const next = join(work, 'next/Lifeboard.app')
	execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/install.mjs', import.meta.url)), '--to', folder])
	// Signed as GitHub's builds are, without a certificate.
	const sign = (path: string) => execFileSync('codesign', ['--force', '--deep', '--sign', '-', path], { stdio: 'ignore' })
	sign(app)
	const now = versionOf(app)

	// The same app, called 99.0.0, and a GitHub that has just released it.
	execFileSync('ditto', [app, next])
	execFileSync('plutil', ['-replace', 'CFBundleShortVersionString', '-string', '99.0.0', join(next, 'Contents/Info.plist')])
	sign(next)
	const zip = join(work, 'Lifeboard-mac.zip')
	execFileSync('ditto', ['-c', '-k', '--keepParent', next, zip])
	const bytes = readFileSync(zip)
	const github = createServer((request, response) => {
		const { port } = github.address() as AddressInfo
		if (request.url === '/zip') return void response.end(bytes)
		response.end(
			JSON.stringify({
				tag_name: 'desktop-v99.0.0',
				assets: [
					{
						name: 'Lifeboard-mac.zip',
						size: bytes.length,
						digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
						browser_download_url: `http://127.0.0.1:${port}/zip`,
					},
				],
			})
		)
	})
	await new Promise<void>((done) => github.listen(0, '127.0.0.1', done))
	const latest = `http://127.0.0.1:${(github.address() as AddressInfo).port}/latest`

	execFileSync(
		'open',
		['-n', '--env', `LIFEBOARD_DESKTOP_DATA=${newProfile()}`, '--env', `LIFEBOARD_DESKTOP_LATEST=${latest}`, app, '--args', '--remote-debugging-port=9395'],
		{ env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME } }
	)
	await expect.poll(() => fetch('http://127.0.0.1:9395/json/version').then((r) => r.ok, () => false)).toBe(true)
	const browser = await chromium.connectOverCDP('http://127.0.0.1:9395')
	const page = browser.contexts()[0]!.pages()[0] ?? (await browser.contexts()[0]!.waitForEvent('page'))
	await logIn(page)
	await page.evaluate(() => (location.hash = '#/settings/general'))
	await expect(page.getByText(`Desktop app ${now}`)).toBeVisible()

	// Found by itself soon after it opened.
	const shot = async (name: string) => {
		if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
	}
	await expect(page.getByRole('button', { name: 'Update to 99.0.0' })).toBeVisible()
	await shot('update-settings')
	await page.evaluate(() => (location.hash = '#/'))
	await expect(page.getByRole('button', { name: 'Update to Lifeboard 99.0.0' })).toBeVisible()
	await shot('update-available')
	await page.getByRole('button', { name: 'Update to Lifeboard 99.0.0' }).click()
	const restart = page.getByRole('button', { name: 'Restart to update' })
	await expect(restart).toBeVisible({ timeout: 90_000 })
	await shot('update-ready')
	expect(versionOf(app)).toBe(now)

	const before = processOf(app)
	expect(before).not.toBe('')
	await restart.click()
	await expect.poll(() => (existsSync(app) ? versionOf(app) : ''), { timeout: 60_000 }).toBe('99.0.0')
	await expect.poll(() => processOf(app), { timeout: 30_000 }).not.toBe('')
	expect(processOf(app)).not.toBe(before)
	execFileSync('codesign', ['--verify', '--deep', '--strict', app])
	await expect.poll(() => readdirSync(folder)).toEqual(['Lifeboard.app'])

	await browser.close().catch(() => {})
	execFileSync('kill', processOf(app).split('\n'))
	execFileSync(LSREGISTER, ['-u', app])
	github.close()
	rmSync(folder, { recursive: true, force: true })
	rmSync(work, { recursive: true, force: true })
})
