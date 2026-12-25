import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron, chromium, expect, type ElectronApplication, type Page } from '@playwright/test'

export const SERVER = `http://127.0.0.1:${process.env.LB_E2E_SERVER_PORT ?? 4394}`

const ELECTRON = createRequire(import.meta.url)('electron') as unknown as string
const ROOT = fileURLToPath(new URL('..', import.meta.url))

const environment = (profile: string) => ({
	...(process.env as Record<string, string>),
	LIFEBOARD_DESKTOP_DATA: profile,
	// Not the user's own conversations.
	LIFEBOARD_AGENT_DIR: join(profile, 'agent'),
})

/** An empty profile, pointed at `server`. */
export function newProfile(server = SERVER): string {
	const dir = mkdtempSync(join(tmpdir(), 'lifeboard-desktop-'))
	writeFileSync(join(dir, 'settings.json'), JSON.stringify({ server }))
	return dir
}

export async function launch(profile: string, env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
	const app = await _electron.launch({ args: [ROOT], env: { ...environment(profile), ...env } })
	const page = await app.firstWindow()
	return { app, page }
}

/**
 * Opens a profile that has been used before. Its first page comes from the service worker, and
 * Playwright's own Electron launcher never sees such a page, so this attaches over the debugging port.
 */
export async function relaunch(profile: string, flags: string[] = []): Promise<{ page: Page; close(): Promise<void> }> {
	const port = await freePort()
	const child = spawn(ELECTRON, [ROOT, `--remote-debugging-port=${port}`, ...flags], { env: environment(profile), stdio: 'ignore' })
	const exited = once(child, 'exit')
	// A test that fails before `close` would leave the app open.
	process.once('exit', () => child.kill())
	await expect.poll(() => fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => false)).toBe(true)
	const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
	const page = browser.contexts()[0]!.pages()[0] ?? (await browser.contexts()[0]!.waitForEvent('page'))
	return {
		page,
		async close() {
			await browser.close()
			child.kill()
			await exited
		},
	}
}

export async function logIn(page: Page): Promise<void> {
	await page.locator('input[name="username"]').fill('owner')
	await page.locator('input[name="password"]').fill('lifeboard-e2e-password')
	await page.locator('input[name="password"]').press('Enter')
	await page.waitForURL((url) => !url.pathname.startsWith('/login'))
	await page.locator('.lb-shell').waitFor()
}

async function freePort(): Promise<number> {
	const server = createServer().listen(0, '127.0.0.1')
	await once(server, 'listening')
	const { port } = server.address() as AddressInfo
	server.close()
	return port
}

/** Chooses an item in the Mac's menu bar, by its label. */
export function chooseMenu(app: ElectronApplication, menu: string, item: string): Promise<void> {
	return app.evaluate(
		({ Menu }, [menu, item]) => {
			const found = Menu.getApplicationMenu()
				?.items.find((top) => top.label === menu)
				?.submenu?.items.find((entry) => entry.label === item)
			if (!found) throw new Error(`No ${menu} → ${item}`)
			found.click()
		},
		[menu, item] as const
	)
}

/** A proxy that hangs up on everything: a Mac with no way to its server. */
export async function cutOffServer(): Promise<{ port: number; close(): void }> {
	const server = createServer((socket) => socket.destroy())
	server.listen(0, '127.0.0.1')
	await once(server, 'listening')
	return { port: (server.address() as AddressInfo).port, close: () => server.close() }
}
