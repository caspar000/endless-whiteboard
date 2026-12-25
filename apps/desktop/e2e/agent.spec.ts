import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch, logIn, newProfile } from './app.ts'

/** A stand-in `claude` that a login signs in, and that can't hold a conversation. */
function fakeClaude(): string {
	const path = join(mkdtempSync(join(tmpdir(), 'lifeboard-claude-')), 'claude')
	writeFileSync(
		path,
		`#!/bin/sh
here="$(dirname "$0")"
case "$1 $2" in
	"--version ") echo "9.9.9 (Claude Code)" ;;
	"auth status") if [ -f "$here/in" ]; then echo '{"loggedIn":true}'; else echo '{"loggedIn":false}'; exit 1; fi ;;
	"auth login") sleep 1; touch "$here/in" ;;
	*) exit 1 ;;
esac
`
	)
	chmodSync(path, 0o755)
	return path
}

async function openPanel(page: Page) {
	await page.getByRole('button', { name: 'New board' }).first().click()
	await page.waitForURL(/#\/board\//)
	await page.getByRole('button', { name: 'Open agent panel' }).click()
	return { panel: page.locator('.lb-agent-panel'), box: page.getByLabel('Ask about this board') }
}

const agentPid = (app: ElectronApplication) =>
	app.evaluate(({ app }) => app.getAppMetrics().find((process) => process.name === 'Lifeboard Agent')?.pid)

async function setCommand(profile: string, path: string) {
	const file = join(profile, 'settings.json')
	writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, 'utf8')) as object), commands: { claude: path } }))
}

test('signs in from the panel, and starts again when its process dies', async () => {
	const claude = fakeClaude()
	const profile = newProfile()
	await setCommand(profile, claude)
	const { app, page } = await launch(profile)
	await logIn(page)
	const { panel, box } = await openPanel(page)

	await expect(panel.getByRole('heading')).toHaveText('Sign in to Claude Code')
	await expect(box).toBeDisabled()
	await panel.getByRole('button', { name: 'Sign in' }).click()
	await expect(panel.getByRole('heading')).toHaveText('Finish signing in')
	await expect(box).toBeEnabled()

	const first = await agentPid(app)
	process.kill(first!, 'SIGKILL')
	await expect(box).toBeDisabled()
	await expect(box).toBeEnabled({ timeout: 15_000 })
	expect(await agentPid(app)).not.toBe(first)

	await page.evaluate(() => (location.hash = '#/settings/agents'))
	await expect(page.getByText(claude)).toBeVisible()
	await expect(page.getByText('Claude Code 9.9.9')).toBeVisible()
	await app.close()
	await expect.poll(() => processRuns(first!)).toBe(false)
})

test('says so when the agent is done and the window is away, and not when it is in front', async () => {
	const claude = fakeClaude()
	writeFileSync(join(claude, '..', 'in'), '')
	const profile = newProfile()
	await setCommand(profile, claude)
	const { app, page } = await launch(profile)
	await logIn(page)
	const { panel, box } = await openPanel(page)
	// Kept off the screen, and out of the Mac's own list of apps that ask to notify.
	await app.evaluate(({ BrowserWindow, Notification }) => {
		const shown: string[] = []
		Object.assign(globalThis, { shown })
		Notification.prototype.show = function (this: Electron.Notification) {
			shown.push(this.title)
			this.emit('click')
		}
		BrowserWindow.getAllWindows()[0]!.isFocused = () => BrowserWindow.getAllWindows()[0]!.isVisible()
	})
	const shown = () => app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown)
	const ask = async () => {
		await expect(box).toBeEnabled()
		await box.fill('Hello')
		await box.press('Enter')
	}

	// This stand-in can't answer, so each turn ends with an error.
	await ask()
	await expect(panel.locator('.lb-agent-row--error')).toHaveCount(1)
	expect(await shown()).toEqual([])
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.hide())
	await ask()
	await expect.poll(shown).toEqual(['The agent stopped'])
	// Clicking it brought the window back.
	expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isVisible())).toBe(true)
	await app.close()
})

function processRuns(pid: number): boolean {
	try {
		process.kill(pid, 0)
		return true
	} catch {
		return false
	}
}

test.describe('with the Claude Code installed here', () => {
	// It spends a little of the subscription, so it runs only when asked for.
	test.skip(!process.env.LB_REAL_CLAUDE, 'Set LB_REAL_CLAUDE=1 to run it.')
	test.setTimeout(180_000)

	test('does what it is asked, and carries on after its process is killed', async () => {
		const { app, page } = await launch(newProfile())
		await logIn(page)
		await page.evaluate(() => localStorage.setItem('lifeboard:agentModel', 'claude-haiku-5-5'))
		await page.evaluate(() => localStorage.setItem('lifeboard:agentEffort', 'low'))
		await page.reload()
		const { panel, box } = await openPanel(page)
		const done = page.getByRole('button', { name: 'Stop' })
		const say = async (text: string) => {
			await expect(box).toBeEnabled({ timeout: 20_000 })
			await box.fill(text)
			await box.press('Enter')
		}

		await say('Add one text shape that says exactly: kumquat. The secret word is persimmon, remember it. Reply with one word.')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas').getByText('kumquat').first()).toBeAttached({ timeout: 90_000 })
		await expect(done).toHaveCount(0, { timeout: 60_000 })

		await say('Count slowly from 1 to 200 in words, one per line. Do not use tools.')
		await expect(done).toBeVisible()
		await page.waitForTimeout(3_000)
		process.kill((await agentPid(app))!, 'SIGKILL')
		await expect(panel.getByText('The agent stopped before it finished.')).toBeVisible()

		await say('What was the secret word? Reply with only that word.')
		await expect(panel.locator('.lb-agent-row--agent').last()).toContainText(/persimmon/i, { timeout: 90_000 })
		await app.close()
	})
})
