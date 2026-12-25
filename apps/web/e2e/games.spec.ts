import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, skipFirstRunDemo } from './helpers'

/**
 * Games, from the command to a tier: the game picker's three cards, a filter, a stamp that a changed
 * filter doesn't undo, and the stamped game waiting in the tier list. The server's answers are given
 * here, so nothing is asked of LaunchBox.
 */

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const row = (id: number, title: string, year: number, genre = 0) => [id, title, year, 'Studio', [genre], 4, 10, `${id}.png`, `${id}-box.png`, 0]
const FILES = {
	'sony-playstation': [row(1, 'Vib-Ribbon', 1999), row(2, 'LSD', 1998), row(3, 'Football', 1998, 1)],
	vectrex: [row(4, 'Mine Storm', 1982)],
}

async function serveGames(page: Page): Promise<string[]> {
	const asked: string[] = []
	await page.context().route('**/api/games**', (route) => {
		const name = new URL(route.request().url()).pathname.split('/').slice(3).join('/')
		asked.push(name)
		if (!name) {
			return route.fulfill({
				json: {
					state: 'ready',
					version: 'v1',
					genres: ['Action', 'Sports'],
					platforms: [
						{ slug: 'sony-playstation', name: 'Sony Playstation', category: 'Consoles', count: 3, best: 0 },
						{ slug: 'vectrex', name: 'GCE Vectrex', category: 'Consoles', count: 1, best: 0 },
					],
				},
			})
		}
		if (name === 'v1/all') return route.fulfill({ json: FILES })
		return route.fulfill({ status: 404, json: { error: 'No such list of games.' } })
	})
	await page.context().route('https://images.launchbox-app.com/**', (route) => route.fulfill({ body: PIXEL, contentType: 'image/png' }))
	return asked
}

test('a game picker draws a game, narrows, and ranks what you stamp', async ({ page }) => {
	const asked = await serveGames(page)
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator('.lb-palette__input').fill('> game picker')
	await page.getByText('Add a game picker').click()

	const count = page.locator('.lb-rand__count')
	await expect(count).toHaveText('3 games')
	expect(asked).toEqual(['', 'v1/all'])
	await expect(page.getByRole('heading', { name: 'How to judge a game' })).toBeVisible()
	await expect(page.getByText('Steal from this').first()).toBeVisible()

	// Narrowed by year to one game, which is then stamped.
	await page.locator('.lb-rand__source').click()
	await page.getByLabel('To year').fill('1985')
	await expect(count).toHaveText('1 game')
	await page.getByRole('button', { name: 'Done' }).click()
	await expect(page.getByRole('img', { name: /Mine Storm by Studio/ })).toBeVisible()
	await page.getByRole('button', { name: 'Stamp this game' }).click()
	await page.getByRole('menuitem', { name: /^Disliked/ }).click()
	const queued = page.locator('.lb-rank__cover').filter({ hasText: 'Mine Storm' })
	await expect(queued).toBeVisible()

	// Every year again: the stamp still counts.
	await page.locator('.lb-rand__source').click()
	await page.getByLabel('To year').fill('')
	await expect(count).toContainText('2 of 3')
	await page.getByRole('button', { name: 'Done' }).click()

	await queued.focus()
	await page.keyboard.press('ArrowDown')
	await expect(page.getByText('Mine Storm moved to Steal from this.')).toBeAttached()
})
