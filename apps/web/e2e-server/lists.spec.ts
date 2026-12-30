import { expect, test, type Browser, type Page } from '@playwright/test'
import { pick } from '../e2e/helpers'

/** A list someone makes is a record in the vault and a file beside it: another device of the vault has both. */

async function device(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage()
	await page.goto('/login')
	await page.locator('input[name="username"]').fill('owner')
	await page.locator('input[name="password"]').fill('lifeboard-e2e-password')
	await page.locator('input[name="password"]').press('Enter')
	await page.waitForURL((url) => !url.pathname.startsWith('/login'))
	// A board of its own: the vault's first device opens on a demo, the next on the list of boards.
	await page.getByRole('button', { name: 'New board' }).first().click()
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
	return page
}

const addList = (page: Page) =>
	page.evaluate(() => {
		const { editor } = window as unknown as { editor: { getViewportPageBounds(): { x: number; y: number }; createShape(shape: object): void } }
		const { x, y } = editor.getViewportPageBounds()
		editor.createShape({ type: 'node.list', x: x + 420, y: y + 80 })
	})

test('a list made on one device is on another, items and all', async ({ browser }) => {
	const desk = await device(browser)
	await addList(desk)
	const made = desk.locator('.lb-lists')
	await made.getByLabel('Name').fill('To see')
	await pick(made.getByLabel('They are'), 'films')
	await made.getByLabel('Items, one on each line').fill('Mirror — Andrei Tarkovsky — 1975\nLate Spring — Yasujirō Ozu — 1949')
	await made.getByRole('button', { name: 'Make the list' }).click()
	await expect(made.getByText('2 films')).toBeVisible()

	// The record is in the vault, and the file it names on the server.
	const file = async () => {
		const { lists = {} } = (await (await desk.request.get('/api/vault/settings')).json()) as { lists?: Record<string, { name: string; from: string }> }
		return Object.values(lists).find((list) => list.name === 'To see')?.from.replace('file:', '') ?? ''
	}
	await expect.poll(file).toMatch(/^[0-9a-f]{64}$/)
	const hash = await file()
	await expect.poll(async () => (await desk.request.get(`/api/assets/${hash}`)).status()).toBe(200)

	const laptop = await device(browser)
	await addList(laptop)
	const taken = laptop.locator('.lb-lists')
	await pick(taken.getByLabel('One you have'), { label: 'To see' })
	await expect(taken.getByText('2 films')).toBeVisible()
	await expect(taken.getByText('Late Spring')).toBeVisible()
})
