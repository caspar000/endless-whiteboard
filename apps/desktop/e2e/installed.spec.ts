import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, test } from '@playwright/test'
import { logIn, newProfile } from './app.ts'

const install = (folder: string) =>
	execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/install.mjs', import.meta.url)), '--to', folder], { encoding: 'utf8' })

const processOf = (app: string) => {
	try {
		return execFileSync('pgrep', ['-f', `^${app}/Contents/MacOS/Lifeboard`], { encoding: 'utf8' }).trim()
	} catch {
		return ''
	}
}

test('the installed app opens as from Finder, finds Claude Code, and is replaced while it runs', async () => {
	const folder = realpathSync(mkdtempSync(join(tmpdir(), 'lifeboard-applications-')))
	const app = join(folder, 'Lifeboard.app')
	expect(install(folder)).toContain(app)

	// Through `open`, an app gets what Finder gives it: a bare PATH, and no terminal.
	execFileSync('open', ['-n', '--env', `LIFEBOARD_DESKTOP_DATA=${newProfile()}`, app, '--args', '--remote-debugging-port=9394'], {
		env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME },
	})
	await expect.poll(() => fetch('http://127.0.0.1:9394/json/version').then((r) => r.ok, () => false)).toBe(true)
	const browser = await chromium.connectOverCDP('http://127.0.0.1:9394')
	const page = browser.contexts()[0]!.pages()[0] ?? (await browser.contexts()[0]!.waitForEvent('page'))
	await logIn(page)

	await page.evaluate(() => (location.hash = '#/settings/agents'))
	await expect(page.getByText(/^Claude Code \d/)).toBeVisible()
	await page.evaluate(() => (location.hash = '#/settings/general'))
	await expect(page.getByText(/Desktop app \d/)).toBeVisible()
	await browser.close()

	const before = processOf(app)
	expect(before).not.toBe('')
	install(folder)
	await expect.poll(() => processOf(app)).not.toBe('')
	const after = processOf(app)
	expect(after).not.toBe(before)
	execFileSync('kill', [after])
})
