import { expect, test, type Browser, type Page } from '@playwright/test'

/** The notebook's records and its files reach the server, and another device of the same vault has them. */

async function device(browser: Browser): Promise<Page> {
	const page = await (await browser.newContext()).newPage()
	await page.goto('/login')
	await page.locator('input[name="username"]').fill('owner')
	await page.locator('input[name="password"]').fill('lifeboard-e2e-password')
	await page.locator('input[name="password"]').press('Enter')
	await page.waitForURL((url) => !url.pathname.startsWith('/login'))
	return page
}

test('a quest, what is written and drawn round it and an errand are on another device too', async ({ browser }) => {
	const desk = await device(browser)
	// First run opens its demo board once it is ready, over any link followed before that.
	await expect(desk.locator('.tl-canvas:visible')).toBeVisible()
	await desk.goto('/#/journal/quests')
	await desk.getByRole('textbox', { name: 'New errand' }).fill('Renew the passport')
	await desk.keyboard.press('Enter')
	await desk.getByRole('button', { name: 'New quest' }).click()
	await desk.getByLabel('Quest title').fill('Find a new flat')
	const questUrl = desk.url()
	const paper = desk.locator('.lb-nb__page[data-side="right"]')
	const { x, y, width, height } = (await paper.boundingBox())!
	await desk.mouse.click(x + width * 0.3, y + height * 0.2)
	await desk.keyboard.type('Ask about the boiler.')
	await desk.keyboard.press('Escape')
	await desk.getByRole('banner').getByRole('button', { name: 'Draw' }).click()
	await desk.mouse.move(x + width * 0.3, y + height * 0.5)
	await desk.mouse.down()
	await desk.mouse.move(x + width * 0.7, y + height * 0.6, { steps: 8 })
	await desk.mouse.up()
	await desk.getByRole('button', { name: 'Done', exact: true }).click()

	// Everything is on the server, the drawing's file with it.
	type Settings = { journalQuests?: object; journalErrands?: object; journalSheets?: Record<string, { items: unknown[]; ink: Record<string, string> }> }
	const settings = async () => (await (await desk.request.get('/api/vault/settings')).json()) as Settings
	const sheet = async () => Object.values((await settings()).journalSheets ?? {})[0]
	await expect.poll(async () => (await sheet())?.ink['1'] ?? '').toMatch(/^[0-9a-f]{64}$/)
	expect((await sheet())!.items).toHaveLength(1)
	expect(Object.keys((await settings()).journalQuests ?? {})).toHaveLength(1)
	expect(Object.keys((await settings()).journalErrands ?? {})).toHaveLength(1)

	const laptop = await device(browser)
	await laptop.goto(questUrl)
	await expect(laptop.getByLabel('Quest title')).toHaveValue('Find a new flat')
	await expect(laptop.getByLabel('Writing on the page')).toHaveValue('Ask about the boiler.')
	await expect(laptop.locator('.lb-nb__ink path')).toHaveCount(1)

	// Ticked there, the errand is done here the next time the app opens, which is when it reads the vault.
	await laptop.goto('/#/journal/quests')
	await laptop.getByRole('checkbox', { name: 'Renew the passport' }).check()
	await expect.poll(async () => JSON.stringify((await settings()).journalErrands)).toContain('"done"')
	await desk.goto('/#/journal/quests/archive')
	await desk.reload()
	await expect(desk.getByRole('checkbox', { name: 'Renew the passport' })).toBeChecked()
})
