import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, skipFirstRunDemo } from './helpers'

/**
 * A list from its card to a tier: put in a backlog, which a randomizer draws from and a ranking ranks. A
 * changed filter takes nothing back, and a last pick goes on to another backlog. The server's answers
 * are given here, so nothing is asked of anyone else.
 */

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const game = (id: number, title: string, year: number, platform: number, genre = 0) => [id, title, 'Studio', year, 80, 10, [`${id}.png`, `${id}-box.png`], [platform, [genre]]]
const ROWS = [game(3, 'Football', 1998, 0, 1), game(2, 'LSD', 1998, 0), game(4, 'Mine Storm', 1982, 1), game(1, 'Vib-Ribbon', 1999, 0)]
const INFO = { id: 'games', name: 'Every game', about: 'For a test', kind: { noun: 'games', one: 'game', creator: 'Developer', shape: 'poster' } }
const INDEX = {
	state: 'ready',
	version: 'v1',
	count: 4,
	fields: [
		{ id: 'platform', label: 'Platform', noun: 'platforms', options: [{ name: 'Sony Playstation', count: 3 }, { name: 'GCE Vectrex', count: 1 }] },
		{ id: 'genre', label: 'Genre', noun: 'genres', options: [{ name: 'Action', count: 3 }, { name: 'Sports', count: 1 }] },
	],
	pictures: { base: 'https://pictures.example/', kinds: [{ id: 'screenshot', label: 'Gameplay', small: true }, { id: 'box', label: 'Box art' }] },
	page: 'https://games.example/{id}',
	start: { only: {}, without: { genre: ['Sports'] } },
}

async function serveLists(page: Page) {
	await page.context().route('**/api/lists**', (route) => {
		const path = new URL(route.request().url()).pathname.split('/').slice(3).join('/')
		const json = { '': [INFO], games: INDEX, 'games/v1/all': ROWS }[path]
		return json ? route.fulfill({ json }) : route.fulfill({ status: 404, json: { error: 'No such list.' } })
	})
	await page.context().route('https://pictures.example/**', (route) => route.fulfill({ body: PIXEL, contentType: 'image/png' }))
}

const add = (page: Page, shape: { type: string; x: number; y: number; props?: object }) =>
	page.evaluate((s) => {
		;(window as unknown as { editor: { createShapes(shapes: unknown[]): void } }).editor.createShapes([s])
	}, shape)

// Room for the four cards, and the one a pick is dragged to, clear of the dock.
test.use({ viewport: { width: 1980, height: 1500 } })

test('a list goes in a backlog, for a randomizer to draw from and a ranking to rank', async ({ page }) => {
	await serveLists(page)
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	await add(page, { type: 'node.list', x: 100, y: 40 })
	const list = page.locator('.lb-lists')
	await list.getByRole('button', { name: /^Every game/ }).click()
	// The list starts without sports.
	await expect(list.locator('.lb-backlog__count')).toHaveText('3 games')

	await add(page, { type: 'node.backlog', x: 600, y: 40 })
	const backlog = page.getByLabel('Backlog', { exact: true }).first()
	await backlog.getByRole('button', { name: 'Add to the backlog' }).click()
	await backlog.getByLabel('Or a whole collection').selectOption({ label: 'Every game' })
	const count = backlog.locator('.lb-backlog__count')
	await expect(count).toHaveText('3')

	// Narrowed to one game, before anything draws from it.
	await list.getByRole('button', { name: 'Filters' }).click()
	await list.getByLabel('To year').fill('1985')
	await expect(count).toHaveText('1')

	await add(page, { type: 'node.randomizer', x: 1020, y: 40 })
	await page.locator('.lb-rand__source').click()
	await page.getByLabel('Shuffle from').selectOption({ label: 'Backlog' })
	await page.getByRole('button', { name: 'Done' }).click()
	await expect(page.locator('.lb-rand__count')).toHaveText('1 game')
	await expect(page.getByRole('img', { name: /Mine Storm by Studio/ })).toBeVisible()
	await page.getByRole('button', { name: 'Stamp this game' }).click()
	await page.getByRole('menuitem', { name: /^Liked/ }).click()

	await add(page, { type: 'node.ranking', x: 1020, y: 740 })
	await page.locator('.lb-rank__source').click()
	await page.getByLabel('Rank from').selectOption({ label: 'Backlog' })
	await page.getByRole('button', { name: 'Done' }).click()
	const mine = page.locator('.lb-rank__cover').filter({ hasText: 'Mine Storm' })
	await mine.focus()
	await page.keyboard.press('ArrowDown')
	await expect(page.getByText('Mine Storm moved to Heavy rotation.')).toBeAttached()

	// Only Playstation games now: the one ranked stays in its tier, and once back, is still out of the shuffle.
	await list.getByLabel('To year').fill('')
	await list.getByRole('button', { name: 'Sony Playstation' }).click()
	await expect(page.locator('.lb-rand__count')).toHaveText('2 games')
	await expect(mine).toBeVisible()
	await list.getByRole('button', { name: 'Clear' }).first().click()
	await expect(page.locator('.lb-rand__count')).toContainText('2 of 3')

	// A game drawn earlier, dragged to a backlog of what to play next.
	const picks = page.locator('.lb-rand__thumb:not(.lb-rand__thumb--empty)')
	await page.locator('.lb-rand__shuffle').click()
	await expect(page.locator('.lb-rand--busy')).toHaveCount(0, { timeout: 20_000 })
	await page.locator('.lb-rand__shuffle').click()
	await expect(picks).not.toHaveCount(0, { timeout: 20_000 })
	await add(page, { type: 'node.backlog', x: 1460, y: 40 })
	const next = page.locator('.lb-backlog:not(.lb-lists, :has(.lb-backlog__stack))')
	await picks.first().dragTo(next)
	await expect(next.locator('.lb-backlog__count')).toHaveText('1')
	await expect(next.locator('.lb-backlog__via')).toHaveText('from Backlogs')
})

test('a CSV dropped on a board is a list, kept through a reload, and its card dropped on a backlog adds it', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	const csv = 'Title,Director,Year,Country\n"Paris, Texas",Wim Wenders,1984,Germany\nMirror,Andrei Tarkovsky,1975,USSR\nStalker,Andrei Tarkovsky,1979,USSR\nAlice in the Cities,Wim Wenders,1974,Germany\n'
	await page.evaluate(async (text) => {
		const { editor } = window as unknown as { editor: { putExternalContent(content: unknown): Promise<void> } }
		await editor.putExternalContent({ type: 'files', files: [new File([text], 'To see.csv', { type: 'text/csv' })], point: { x: 760, y: 40 } })
	}, csv)
	const list = page.locator('.lb-lists')
	const count = list.locator('.lb-backlog__count')
	await expect(count).toHaveText('4 films')
	await list.getByRole('button', { name: 'Filters' }).click()
	await list.getByRole('button', { name: 'USSR' }).click()
	await expect(count).toHaveText('2 films')
	await list.getByLabel('Keep this as a list of its own').fill('Soviet films')
	await list.getByRole('button', { name: 'Save' }).click()
	await expect(list.getByRole('button', { name: 'Soviet films' })).toBeVisible()

	await page.waitForTimeout(1500)
	await page.reload()
	await expect(count).toHaveText('2 films')

	await add(page, { type: 'node.backlog', x: 100, y: 40 })
	const backlog = page.getByLabel('Backlog', { exact: true })
	const box = (await list.boundingBox())!
	const to = (await backlog.boundingBox())!
	await page.mouse.move(box.x + 6, box.y + 6)
	await page.mouse.down()
	await page.mouse.move(to.x + 120, to.y + 120, { steps: 12 })
	await expect(backlog.getByText('Drop to add to Backlog')).toBeVisible()
	await page.mouse.up()
	await expect(backlog.getByText('Soviet films')).toBeVisible()
	await expect(backlog.locator('.lb-backlog__count')).toHaveText('2')
	// The card goes back where it was.
	expect((await list.boundingBox())!.x).toBeCloseTo(box.x, 0)
})
