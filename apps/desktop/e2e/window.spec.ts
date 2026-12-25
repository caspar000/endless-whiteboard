import { expect, test } from '@playwright/test'
import { chooseMenu, cutOffServer, launch, logIn, newProfile, relaunch, SERVER } from './app.ts'

test('logs in, keeps the login, and runs the menu’s commands', async () => {
	const profile = newProfile()
	const first = await launch(profile)
	await logIn(first.page)

	const tabs = first.page.locator('.lb-tabs__tab')
	await chooseMenu(first.app, 'File', 'New Tab')
	await chooseMenu(first.app, 'File', 'New Tab')
	await expect(tabs).toHaveCount(3)
	await chooseMenu(first.app, 'File', 'Close Tab')
	await expect(tabs).toHaveCount(2)
	await chooseMenu(first.app, 'File', 'Close Tab')
	await expect(tabs).toHaveCount(1)
	// Nothing left to close but the window, which the app outlives.
	const visible = () => first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible())
	expect(await visible()).toBe(true)
	await chooseMenu(first.app, 'File', 'Close Tab')
	await expect.poll(visible).toBe(false)
	await first.app.evaluate(({ app }) => app.emit('activate'))
	await expect.poll(visible).toBe(true)
	await chooseMenu(first.app, 'File', 'New Board')
	await first.page.waitForURL(/#\/board\//)
	await first.app.close()

	const second = await relaunch(profile)
	await second.page.locator('.lb-shell').waitFor()
	expect(new URL(second.page.url()).pathname).toBe('/')
	await second.close()
})

test('gives the bridge to the server’s page only, and sends other sites to the browser', async () => {
	const { app, page } = await launch(newProfile())
	await logIn(page)
	const opened = () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)
	await app.evaluate(({ shell }) => {
		const seen: string[] = []
		Object.assign(globalThis, { opened: seen })
		shell.openExternal = (url) => {
			seen.push(url)
			return Promise.resolve()
		}
	})

	expect(await page.evaluate(() => typeof window.lifeboardDesktop?.version)).toBe('string')
	expect(await page.evaluate(() => 'require' in window || 'process' in window)).toBe(false)

	const inFrame = await page.evaluate(
		(src) =>
			new Promise<string>((resolve) => {
				const frame = document.createElement('iframe')
				frame.src = src
				frame.onload = () => resolve(typeof frame.contentWindow?.lifeboardDesktop)
				document.body.append(frame)
			}),
		`${SERVER}/favicon.svg`
	)
	expect(inFrame).toBe('undefined')

	await page.evaluate(() => void window.open('https://example.com/a', '_blank'))
	await page.evaluate(() => void window.open('file:///etc/passwd', '_blank'))
	await page.evaluate(() => location.assign('https://example.com/b'))
	await expect.poll(opened).toEqual(['https://example.com/a', 'https://example.com/b'])
	expect(page.url()).toContain(SERVER)
	expect(app.windows()).toHaveLength(1)

	expect(await page.evaluate(() => navigator.storage.persist())).toBe(true)
	const refused = await page.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state))
	expect(refused).toBe('denied')
	await app.close()
})

test('says so when the server can’t be reached, and connects once given one that can', async () => {
	const { app, page } = await launch(newProfile('http://127.0.0.1:9'))
	await expect(page.getByRole('heading')).toHaveText('Can’t reach your server')
	await expect(page.getByRole('button')).toHaveText('Retry')

	const address = page.getByLabel('Server address')
	await address.fill('http://example.com')
	await page.getByRole('button').click()
	await expect(page.getByRole('alert')).toContainText('https://')
	await address.fill('http://127.0.0.1:10')
	await page.getByRole('button').click()
	await expect(page.getByRole('alert')).toHaveText('No Lifeboard server answers there.')

	await address.fill(SERVER)
	await page.getByRole('button').click()
	await page.waitForURL(/\/login/)
	await logIn(page)
	await app.close()
})

test('opens and keeps working with no server, and sends the work when it is back', async () => {
	const profile = newProfile()
	const first = await launch(profile)
	await logIn(first.page)
	await first.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
	await first.app.close()

	// The app's own way out is cut, from before its first request.
	const proxy = await cutOffServer()
	const second = await relaunch(profile, [`--proxy-server=127.0.0.1:${proxy.port}`, '--proxy-bypass-list=<-loopback>'])
	await second.page.locator('.lb-shell').waitFor()
	await second.page.getByRole('button', { name: 'New board' }).first().click()
	await second.page.waitForURL(/#\/board\//)
	const boardId = decodeURIComponent(/#\/board\/([^?]+)/.exec(second.page.url())![1]!)
	await expect(second.page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()
	await second.close()
	proxy.close()

	const third = await relaunch(profile)
	await third.page.locator('.lb-shell').waitFor()
	await expect
		.poll(() => third.page.evaluate((id) => fetch(`/api/boards/${id}/snapshot`).then((r) => r.status), boardId))
		.toBe(200)
	await third.close()
})
