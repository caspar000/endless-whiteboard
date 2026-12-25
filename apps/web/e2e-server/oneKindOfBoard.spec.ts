import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { WebSocketServer } from 'ws'

/**
 * With a server, every board is on it (docs/desktop-plan.md, phase 1): one made offline uploads by itself
 * once the server is back, and so does one from before there was a server.
 */

interface EditorHandle {
	createShapes(shapes: unknown[]): void
	getShape(id: string): { x: number } | undefined
	getContainer(): HTMLElement
	putExternalContent(content: unknown): Promise<void>
	store: { allRecords(): Array<{ id: string; typeName: string; props?: { src?: string } }> }
}

async function logIn(page: Page) {
	await page.goto('/login')
	await page.locator('input[name="username"]').fill('owner')
	await page.locator('input[name="password"]').fill('lifeboard-e2e-password')
	await page.locator('input[name="password"]').press('Enter')
	await page.waitForURL((url) => !url.pathname.startsWith('/login'))
	// A first visit opens the demo board; let it, so it doesn't take the screen later.
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
	// The service worker has the app before anything goes offline.
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
}

const editorReady = (page: Page) =>
	expect
		.poll(() =>
			page.evaluate(() => {
				const editor = (window as unknown as { editor?: EditorHandle }).editor
				return Boolean(editor?.getContainer().closest('.lb-board-host:not([data-hidden])'))
			})
		)
		.toBe(true)

const boardIdOf = (page: Page) => decodeURIComponent(/#\/board\/([^?]+)/.exec(page.url())![1]!)

/** A new board, named on its tab, as someone would. */
async function newBoard(page: Page, name: string): Promise<string> {
	await page.goto('/#/')
	const before = page.url()
	await page.getByRole('button', { name: 'New board' }).first().click()
	await page.waitForURL((url) => url.href !== before && url.hash.startsWith('#/board/'))
	await editorReady(page)
	const label = page.locator('.lb-tabs__tab--active .lb-tabs__label')
	await expect(label).toHaveText('Untitled board')
	await label.dblclick()
	await page.locator('.lb-tabs').getByLabel('Board name').fill(name)
	await page.locator('.lb-tabs').getByLabel('Board name').press('Enter')
	await expect(label).toHaveText(name)
	return boardIdOf(page)
}

const addBox = (page: Page, id: string, x: number) =>
	page.evaluate(
		([id, x]) => {
			;(window as unknown as { editor: EditorHandle }).editor.createShapes([
				{ id, type: 'geo', x, y: 100, props: { w: 120, h: 80 } },
			])
		},
		[id, x] as const
	)

const onBoard = (page: Page, id: string) =>
	page.evaluate((id) => Boolean((window as unknown as { editor: EditorHandle }).editor.getShape(id)), id)

/** Drops a small picture on the board, and resolves the hash it is stored under. */
async function addPicture(page: Page): Promise<string> {
	await page.evaluate(async () => {
		const canvas = document.createElement('canvas')
		canvas.width = canvas.height = 40
		const context = canvas.getContext('2d')!
		context.fillStyle = '#3388cc'
		context.fillRect(0, 0, 40, 40)
		const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'))
		const file = new File([blob], 'blue.png', { type: 'image/png' })
		await (window as unknown as { editor: EditorHandle }).editor.putExternalContent({ type: 'files', files: [file], point: { x: 300, y: 300 } })
	})
	const src = () =>
		page.evaluate(() => {
			const { store } = (window as unknown as { editor: EditorHandle }).editor
			return store.allRecords().find((record) => record.typeName === 'asset')?.props?.src ?? ''
		})
	await expect.poll(src).toMatch(/^asset:[0-9a-f]{64}$/)
	return (await src()).slice('asset:'.length)
}

interface Listed {
	id: string
	name: string
	favorite: boolean
}
const serverBoards = async (page: Page) => (await (await page.request.get('/api/boards')).json()) as Listed[]
const namesOnServer = async (page: Page) => (await serverBoards(page)).map((board) => board.name)
const shapeOnServer = async (page: Page, boardId: string, shapeId: string) => {
	const response = await page.request.get(`/api/boards/${boardId}/snapshot`)
	return response.ok() && shapeId in ((await response.json()) as { store: object }).store
}

const card = (page: Page, name: string) => page.locator('.lb-list__board', { hasText: name })

/** Reaches the app with its server out of reach, whatever the browser thinks of the network. */
const cutServer = (context: BrowserContext) => context.route('**/api/**', (route) => route.abort())

async function secondBrowser(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage()
	await logIn(page)
	return page
}

test('a board made offline survives a reload and uploads by itself, picture and all, once closed', async ({ page, context, browser }) => {
	await logIn(page)
	await context.setOffline(true)
	const id = await newBoard(page, 'Made on the train')
	await addBox(page, 'shape:train', 100)
	const hash = await addPicture(page)
	await expect(page.getByTestId('lb.sync-status')).toContainText('kept on this device')

	await page.reload()
	await editorReady(page)
	expect(boardIdOf(page)).toBe(id)
	expect(await onBoard(page, 'shape:train')).toBe(true)

	// Closed and reloaded, so nothing has it open when the server is back.
	await page.locator('.lb-tabs__tab--active').getByRole('button', { name: /^Close/ }).click()
	await page.goto('/#/')
	await page.reload()
	await expect(card(page, 'Made on the train').locator('.lb-list__meta')).toContainText('Waiting to upload')

	await context.setOffline(false)
	await expect.poll(() => namesOnServer(page)).toContain('Made on the train')
	await expect.poll(() => shapeOnServer(page, id, 'shape:train')).toBe(true)
	expect((await page.request.get(`/api/assets/${hash}`)).ok()).toBe(true)
	await expect(card(page, 'Made on the train').locator('.lb-list__meta')).not.toContainText('Waiting')

	const other = await secondBrowser(browser)
	await other.goto(`/#/board/${encodeURIComponent(id)}`)
	await editorReady(other)
	expect(await onBoard(other, 'shape:train')).toBe(true)
})

test('a board still open when the server is back goes on where it was', async ({ page, context }) => {
	await logIn(page)
	await context.setOffline(true)
	const id = await newBoard(page, 'Open all along')
	await addBox(page, 'shape:before', 100)
	await context.setOffline(false)
	await expect.poll(() => shapeOnServer(page, id, 'shape:before')).toBe(true)
	await addBox(page, 'shape:after', 300)
	await expect.poll(() => shapeOnServer(page, id, 'shape:after')).toBe(true)
	expect(await onBoard(page, 'shape:before')).toBe(true)
})

test('a rename, a star and a delete made offline reach the server', async ({ page, context }) => {
	await logIn(page)
	const kept = await newBoard(page, 'Before the tunnel')
	await newBoard(page, 'Thrown away')
	await expect.poll(() => namesOnServer(page)).toEqual(expect.arrayContaining(['Before the tunnel', 'Thrown away']))

	await context.setOffline(true)
	await page.goto('/#/')
	await page.reload()
	await expect(page.getByTestId('lb.server-offline')).toBeVisible()
	await card(page, 'Before the tunnel').hover()
	await card(page, 'Before the tunnel').getByRole('button', { name: /^Favourite / }).click()
	await card(page, 'Before the tunnel').hover()
	await card(page, 'Before the tunnel').getByRole('button', { name: 'Rename' }).click()
	await page.locator('.lb-list__rename input').fill('After the tunnel')
	await page.locator('.lb-list__rename input').press('Enter')
	await expect(card(page, 'After the tunnel')).toHaveCount(1)
	await card(page, 'Thrown away').hover()
	await card(page, 'Thrown away').getByRole('button', { name: 'Delete', exact: true }).click()
	await page.getByRole('button', { name: 'Delete for good' }).click()
	await expect(card(page, 'Thrown away')).toHaveCount(0)
	// Kept through a reload too.
	await page.reload()
	await expect(card(page, 'After the tunnel')).toHaveCount(1)
	await expect(card(page, 'Thrown away')).toHaveCount(0)

	await context.setOffline(false)
	await expect.poll(async () => (await serverBoards(page)).find((board) => board.id === kept)).toMatchObject({
		name: 'After the tunnel',
		favorite: true,
	})
	await expect.poll(() => namesOnServer(page)).not.toContain('Thrown away')
})

test('a connection cut before the answer leaves one board, not two', async ({ page, context }) => {
	await logIn(page)
	let cut = 0
	await context.route('**/api/boards', async (route) => {
		if (route.request().method() !== 'POST' || cut > 0) return route.fallback()
		cut++
		await route.fetch()
		await route.abort()
	})
	const id = await newBoard(page, 'Only one of me')
	await addBox(page, 'shape:one', 100)
	await expect.poll(async () => (await serverBoards(page)).filter((board) => board.id === id).map((board) => board.name), { timeout: 40_000 }).toEqual(['Only one of me'])
	await expect.poll(() => shapeOnServer(page, id, 'shape:one')).toBe(true)
	expect(cut).toBe(1)
	expect((await namesOnServer(page)).filter((name) => name === 'Only one of me')).toHaveLength(1)
})

test('a board from before there was a server uploads by itself, even while it is open', async ({ page, context, browser }) => {
	// Logged in, with an app that has never found the server: boards are this browser's.
	await cutServer(context)
	await logIn(page)
	const id = await newBoard(page, 'From the old days')
	await addBox(page, 'shape:old', 100)
	const hash = await addPicture(page)
	expect(await page.evaluate(() => localStorage.getItem('lifeboard:serverSeen'))).toBeNull()

	await context.unroute('**/api/**')
	await page.evaluate(() => window.dispatchEvent(new Event('online')))
	// An edit in the last moment before it goes.
	await addBox(page, 'shape:last-moment', 300)
	await expect.poll(() => shapeOnServer(page, id, 'shape:old'), { timeout: 40_000 }).toBe(true)
	expect(await shapeOnServer(page, id, 'shape:last-moment')).toBe(true)
	expect((await page.request.get(`/api/assets/${hash}`)).ok()).toBe(true)

	// Still on screen, now the server's: what is done to it next goes there.
	await editorReady(page)
	expect(await onBoard(page, 'shape:old')).toBe(true)
	await addBox(page, 'shape:next', 500)
	await expect.poll(() => shapeOnServer(page, id, 'shape:next')).toBe(true)
	await page.goto('/#/')
	await expect(card(page, 'From the old days')).toHaveCount(1)

	const other = await secondBrowser(browser)
	await other.goto(`/#/board/${encodeURIComponent(id)}`)
	await editorReady(other)
	for (const shape of ['shape:old', 'shape:last-moment', 'shape:next']) expect(await onBoard(other, shape)).toBe(true)
})

test('logging out asks before it deletes what the server doesn’t have', async ({ page, context }) => {
	await logIn(page)
	await context.route('**/api/boards', (route) =>
		route.request().method() === 'POST' ? route.fulfill({ status: 503, json: { error: 'Not now.' } }) : route.fallback()
	)
	await newBoard(page, 'Not up yet')
	await page.goto('/#/settings/account')
	await page.getByRole('button', { name: 'Log out' }).click()
	await expect(page.getByRole('alert')).toContainText('1 board has changes the server doesn’t have yet', { timeout: 40_000 })

	await context.unroute('**/api/boards')
	await page.getByRole('button', { name: 'Upload and log out' }).click()
	await page.waitForURL(/\/login/)
	await logIn(page)
	expect(await namesOnServer(page)).toContain('Not up yet')
})

test('an imported backup goes up to the server as copies', async ({ page }) => {
	await logIn(page)
	const original = await newBoard(page, 'Worth keeping')
	await addBox(page, 'shape:worth', 100)
	await expect.poll(() => shapeOnServer(page, original, 'shape:worth')).toBe(true)
	await page.goto('/#/settings/storage')
	const download = page.waitForEvent('download')
	await page.getByRole('button', { name: 'Download server backup (.zip)' }).click()
	const zip = readFileSync((await (await download).path())!)

	const chooser = page.waitForEvent('filechooser')
	await page.getByRole('button', { name: 'Import backup' }).click()
	await (await chooser).setFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: zip })
	const copies = async () => (await serverBoards(page)).filter((board) => board.name.startsWith('Worth keeping') && board.id !== original)
	await expect.poll(async () => (await copies()).length, { timeout: 60_000 }).toBe(1)
	const copy = (await copies())[0]!
	expect(await shapeOnServer(page, copy.id, 'shape:worth')).toBe(true)
	// Nothing is left behind on this device.
	await expect(page.locator('.lb-sidebar__moves')).toHaveCount(0, { timeout: 60_000 })
})

test('the agent sees and opens the server’s boards', async ({ page }) => {
	await logIn(page)
	const id = await newBoard(page, 'For the agent')
	await page.goto('/#/')

	const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
	try {
		await new Promise<void>((resolve) => wss.once('listening', () => resolve()))
		const call = new Promise<(operation: string, args?: object) => Promise<{ ok: boolean; data?: unknown }>>((connected) => {
			wss.on('connection', (socket) => {
				const answers = new Map<number, (result: { ok: boolean; data?: unknown }) => void>()
				let next = 1
				socket.on('message', (raw) => {
					const message = JSON.parse(raw.toString()) as { type: string; id: number; result: { ok: boolean } }
					if (message.type === 'result') return answers.get(message.id)?.(message.result)
					if (message.type !== 'hello') return
					socket.send(JSON.stringify({ type: 'welcome', version: 1 }))
					connected((operation, args = {}) => {
						const call = next++
						socket.send(JSON.stringify({ type: 'invoke', id: call, operation, args }))
						return new Promise((resolve) => answers.set(call, resolve))
					})
				})
			})
		})
		await page.evaluate((port) => {
			localStorage.setItem('lifeboard:agentEnabled', 'true')
			localStorage.setItem('lifeboard:agentToken', 'e2e')
			localStorage.setItem('lifeboard:agentPort', String(port))
		}, (wss.address() as { port: number }).port)
		await page.reload()
		const invoke = await call
		await expect.poll(async () => JSON.stringify(await invoke('board.list'))).toContain('For the agent')
		expect(await invoke('board.open', { boardId: id })).toMatchObject({ ok: true })
		await page.waitForURL((url) => url.hash.includes(encodeURIComponent(id)))
	} finally {
		for (const socket of wss.clients) socket.terminate()
		wss.close()
	}
})
