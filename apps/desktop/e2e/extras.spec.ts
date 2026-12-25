import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { chooseMenu, cutOffServer, launch, logIn, newProfile, relaunch } from './app.ts'

/** What the desktop app does beyond a browser's window (docs/desktop-plan.md, phase 5). */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC', 'base64')

interface Snapshot {
	store: Record<string, { typeName: string; type?: string; y?: number; props?: Record<string, unknown> }>
	schema: unknown
}

const snapshot = (page: Page, id: string) =>
	page.evaluate((id) => fetch(`/api/boards/${id}/snapshot`).then((r) => r.json() as Promise<unknown>), id) as Promise<Snapshot>

const shapes = async (page: Page, id: string, type: string) =>
	Object.values((await snapshot(page, id)).store).filter((record) => record.typeName === 'shape' && record.type === type)

/** A board made on the server behind the app's back, as another device would. */
const makeBoard = (page: Page, name: string, content?: unknown) =>
	page.evaluate(
		async ([name, snapshot]) => {
			const now = Date.now()
			const response = await fetch('/api/boards', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name, ...(snapshot ? { id: crypto.randomUUID(), snapshot, createdAt: now, updatedAt: now } : {}) }),
			})
			if (!response.ok) throw new Error(await response.text())
			return ((await response.json()) as { id: string }).id
		},
		[name, content] as const
	)

/** What coming back to the window does. */
const lookAgain = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')))

test('keeps every board and its files, and opens one never opened here with no server', async () => {
	const profile = newProfile()
	const first = await launch(profile)
	await logIn(first.page)
	await first.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))

	// A board with a picture that only the server has, made from the schema and page of an open one.
	await first.page.getByRole('button', { name: 'New board' }).first().click()
	await first.page.waitForURL(/#\/board\//)
	const source = decodeURIComponent(/#\/board\/([^?]+)/.exec(first.page.url())![1]!)
	await expect.poll(async () => Object.keys((await snapshot(first.page, source))?.store ?? {}).length).toBeGreaterThan(1)
	const bytes = Buffer.concat([PNG, Buffer.from(profile)])
	const hash = createHash('sha256').update(bytes).digest('hex')
	const put = await first.page.evaluate(
		([hash, bytes]) =>
			fetch(`/api/assets/${hash}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/octet-stream' },
				body: new Uint8Array(bytes),
			}).then((r) => r.status),
		[hash, [...bytes]] as const
	)
	expect(put).toBe(204)
	const { schema, store } = await snapshot(first.page, source)
	const shape = {
		id: 'shape:picture', typeName: 'shape', type: 'image', parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {},
		props: { w: 200, h: 200, playing: true, url: '', assetId: 'asset:picture', crop: null, flipX: false, flipY: false, altText: '' },
	}
	const asset = {
		id: 'asset:picture', typeName: 'asset', type: 'image', meta: {},
		props: { name: 'picture.png', src: `asset:${hash}`, w: 10, h: 10, mimeType: 'image/png', isAnimated: false, fileSize: bytes.length },
	}
	const board = await makeBoard(first.page, 'Never opened here', { schema, store: { ...store, [shape.id]: shape, [asset.id]: asset } })
	expect(await shapes(first.page, board, 'image')).toHaveLength(1)

	await lookAgain(first.page)
	await first.page.evaluate(() => (location.hash = '#/settings/storage'))
	const blobs = () =>
		first.page.evaluate(
			(hash) =>
				new Promise<boolean>((resolve) => {
					void indexedDB.databases().then(async (all) => {
						for (const { name } of all) {
							const db = await new Promise<IDBDatabase>((done) => {
								const open = indexedDB.open(name!)
								open.onsuccess = () => done(open.result)
							})
							for (const table of db.objectStoreNames) {
								const key = await new Promise<unknown>((done) => {
									const get = db.transaction(table).objectStore(table).getKey(hash)
									get.onsuccess = () => done(get.result)
									get.onerror = () => done(undefined)
								})
								if (key) return resolve(true)
							}
							db.close()
						}
						resolve(false)
					})
				}),
			hash
		)
	await expect.poll(blobs, { timeout: 45_000 }).toBe(true)
	await expect(first.page.getByText('Every board is on this Mac with its files')).toBeVisible()
	await first.app.close()

	const proxy = await cutOffServer()
	const second = await relaunch(profile, [`--proxy-server=127.0.0.1:${proxy.port}`, '--proxy-bypass-list=<-loopback>'])
	await second.page.locator('.lb-shell').waitFor()
	await second.page.evaluate((id) => (location.hash = `#/board/${encodeURIComponent(id)}`), board)
	const picture = second.page.locator('.lb-board-host:not([data-hidden]) .tl-image')
	await expect(picture).toBeVisible()
	await expect(picture).toHaveJSProperty('complete', true)
	expect(await picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
	await second.close()
	proxy.close()
})

/** The box, opened from the menu: a test can't press a shortcut for the whole Mac. */
async function openBox(app: ElectronApplication): Promise<Page> {
	await chooseMenu(app, 'File', 'Quick Capture…')
	await expect.poll(() => app.windows().some((window) => window.url().endsWith('capture.html'))).toBe(true)
	const box = app.windows().find((window) => window.url().endsWith('capture.html'))!
	await expect(box.locator('textarea')).toBeFocused()
	return box
}

const boxVisible = (app: ElectronApplication) =>
	app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().endsWith('capture.html')))

test('puts what is typed in the quick capture box on a closed board, with the window away', async () => {
	const { app, page } = await launch(newProfile())
	const early = await openBox(app)
	await expect(early.getByRole('alert')).toHaveText('Open Lifeboard and log in first.')
	await early.keyboard.press('Escape')
	await expect.poll(() => boxVisible(app)).toBe(false)

	await logIn(page)
	const name = `Inbox ${Date.now()}`
	const board = await makeBoard(page, name)
	await lookAgain(page)
	await expect(page.getByText(name).first()).toBeVisible()
	const tabs = await page.locator('.lb-tabs__tab').count()
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().endsWith('capture.html'))?.hide())

	const box = await openBox(app)
	await box.locator('select').selectOption({ label: name })
	await box.locator('textarea').fill('Buy kumquats')
	await box.keyboard.press('Enter')
	await expect.poll(() => boxVisible(app)).toBe(false)
	await expect.poll(async () => (await shapes(page, board, 'node.markdown')).map((note) => note.props?.md)).toEqual(['Buy kumquats'])

	// The box remembers the board, and the next note goes under the last.
	const again = await openBox(app)
	await expect(again.locator('textarea')).toHaveValue('')
	await expect(again.locator('select')).toHaveValue(board)
	await again.locator('textarea').fill('And limes')
	await again.keyboard.press('Enter')
	await expect.poll(async () => (await shapes(page, board, 'node.markdown')).length).toBe(2)
	const [first, second] = (await shapes(page, board, 'node.markdown')).sort((a, b) => a.y! - b.y!)
	expect([first!.props!.md, second!.props!.md]).toEqual(['Buy kumquats', 'And limes'])
	expect(second!.y! - first!.y!).toBeGreaterThan(40)
	expect(await page.locator('.lb-tabs__tab').count()).toBe(tabs)
	await app.close()
})

test('adds files opened with it to the board in front, or to a new one', async () => {
	const { app, page } = await launch(newProfile())
	await logIn(page)
	const file = join(mkdtempSync(join(tmpdir(), 'lifeboard-files-')), 'picture.png')
	writeFileSync(file, PNG)
	const open = () => app.evaluate(({ app }, path) => void app.emit('open-file', { preventDefault() {} }, path), file)
	const pictures = page.locator('.lb-board-host:not([data-hidden]) .tl-shape[data-shape-type="image"]')

	await open()
	await page.waitForURL(/#\/board\//)
	await expect(pictures).toHaveCount(1)
	const address = page.url()
	await open()
	await expect(pictures).toHaveCount(2)
	expect(page.url()).toBe(address)
	await app.close()
})

test('keeps the shortcut and the login setting', async () => {
	const { app, page } = await launch(newProfile())
	await logIn(page)
	// The real one would change this Mac's login items.
	await app.evaluate(({ app }) => {
		let openAtLogin = false
		app.getLoginItemSettings = () => ({ openAtLogin }) as Electron.LoginItemSettings
		app.setLoginItemSettings = (settings) => void (openAtLogin = !!settings.openAtLogin)
	})
	await page.evaluate(() => (location.hash = '#/settings/general'))
	const registered = (keys: string) => app.evaluate(({ globalShortcut }, keys) => globalShortcut.isRegistered(keys), keys)
	expect(await registered('ctrl+alt+n')).toBe(true)
	await page.getByRole('button', { name: 'Change the quick capture shortcut' }).click()
	await page.keyboard.press('Control+Alt+Shift+KeyJ')
	await expect(page.locator('.lb-desktop-shortcut kbd')).toHaveText('⌃⌥⇧J')
	expect(await registered('ctrl+alt+shift+j')).toBe(true)
	expect(await registered('ctrl+alt+n')).toBe(false)
	await page.getByRole('button', { name: 'Turn off' }).click()
	await expect.poll(() => registered('ctrl+alt+shift+j')).toBe(false)

	const login = page.getByRole('checkbox', { name: 'Open at login' })
	await expect(login).not.toBeChecked()
	await login.click()
	await expect(login).toBeChecked()
	await app.close()
})
