import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, pick, skipFirstRunDemo } from './helpers'

/**
 * A ranking of a CSV list: its Unranked block searched, a tier set to a stamp and a cover put in it, both
 * taken back with ⌘Z, and a randomizer then drawing from two of its tiers at once.
 */

const SHOTS = process.env.LB_SHOTS
const shoot = async (page: Page, name: string) => {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

const add = (page: Page, shape: { type: string; x: number; y: number; props?: object }) =>
	page.evaluate((s) => {
		;(window as unknown as { editor: { createShapes(shapes: unknown[]): void } }).editor.createShapes([s])
	}, shape)

test.use({ viewport: { width: 1980, height: 1300 } })

test('a tier stamps what you set it to, undo takes it back, and a randomizer draws from two tiers', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	const csv = ['Title,Director,Year', ...Array.from({ length: 60 }, (_, i) => `Film ${String(i + 1).padStart(2, '0')},Director ${(i % 7) + 1},${1950 + i}`)].join('\n')
	await page.evaluate(async (text) => {
		const { editor } = window as unknown as { editor: { putExternalContent(content: unknown): Promise<void> } }
		await editor.putExternalContent({ type: 'files', files: [new File([text], 'To see.csv', { type: 'text/csv' })], point: { x: 260, y: 40 } })
	}, csv)
	await expect(page.locator('.lb-lists .lb-backlog__count')).toHaveText('60 films')
	await add(page, { type: 'node.backlog', x: 560, y: 40 })
	const backlog = page.getByLabel('Backlog', { exact: true }).first()
	await backlog.getByRole('button', { name: 'Add to the backlog' }).click()
	await pick(backlog.getByLabel('Or a whole collection'), { label: 'To see' })
	await expect(backlog.locator('.lb-backlog__count')).toHaveText('60')
	// Its form is a menu to the board, whose keys wait while it is open.
	await backlog.getByRole('button', { name: 'Cancel' }).click()

	await add(page, { type: 'node.ranking', x: 940, y: 40 })
	const ranking = page.getByLabel('Ranking tiers', { exact: true })
	await ranking.locator('.lb-rank__source').click()
	await pick(page.getByLabel('Rank from'), { label: 'Backlog' })
	await page.getByRole('button', { name: 'Done' }).click()

	// The Unranked block, closed to a line, then open with a search.
	await shoot(page, 'rank-closed')
	await ranking.getByRole('button', { name: 'Unranked 60' }).click()
	const unranked = ranking.getByRole('list', { name: 'Unranked' })
	await expect(unranked.getByRole('listitem')).toHaveCount(24)
	await shoot(page, 'rank-open')
	await ranking.getByRole('searchbox', { name: 'Search unranked' }).fill('film 31')
	await expect(unranked.getByRole('listitem')).toHaveCount(1)

	// A tier with no stamp stamps nothing.
	const tier = (name: string) => ranking.getByRole('region', { name: `${name} tier` })
	await unranked.getByRole('listitem').dragTo(tier('Heavy rotation'))
	await expect(tier('Heavy rotation').getByRole('listitem')).toHaveCount(1)
	await expect(page.getByText('Film 31 moved to Heavy rotation.', { exact: true })).toBeAttached()

	await tier('Rarely').getByRole('button', { name: 'Rarely options' }).click()
	await page.getByRole('radiogroup', { name: 'Rarely stamp' }).getByRole('radio', { name: 'Disliked' }).click()
	await shoot(page, 'rank-menu')
	await page.keyboard.press('Escape')
	await ranking.getByRole('searchbox', { name: 'Search unranked' }).fill('film 07')
	await unranked.getByRole('listitem').dragTo(tier('Rarely'))
	await expect(tier('Rarely').getByRole('listitem')).toHaveCount(1)
	await expect(page.getByText('Film 07 moved to Rarely. Stamped Disliked.')).toBeAttached()
	await expect(ranking.getByRole('button', { name: 'Unranked 58' })).toBeVisible()

	// One step back takes the cover and its stamp: it is unranked, not waiting in the queue as stamped.
	await page.keyboard.press('ControlOrMeta+z')
	await expect(tier('Rarely').getByRole('listitem')).toHaveCount(0)
	await expect(ranking.getByRole('button', { name: 'Unranked 59' })).toBeVisible()
	await expect(ranking.getByRole('region', { name: 'Rank queue, 0 waiting' })).toBeVisible()
	await page.keyboard.press('ControlOrMeta+Shift+z')
	await expect(tier('Rarely').getByRole('listitem')).toHaveCount(1)

	// Two tiers at once.
	await unranked.getByRole('listitem').first().waitFor({ state: 'detached' })
	await ranking.getByRole('searchbox', { name: 'Search unranked' }).fill('film 1')
	await unranked.getByRole('listitem').first().dragTo(tier('Often'))
	await add(page, { type: 'node.randomizer', x: 1600, y: 40 })
	await page.locator('.lb-rand__source').click()
	const from = page.getByLabel('Shuffle from')
	await from.click()
	await page.getByRole('searchbox', { name: /^Search/ }).last().fill('ranked')
	await page.getByRole('option', { name: /Often/ }).click()
	await page.getByRole('option', { name: /Rarely/ }).click()
	await shoot(page, 'rand-select')
	await page.locator('.lb-select-pop__done').click()
	await expect(page.locator('.lb-rand__source')).toHaveText('Often+1')
	// The disliked one too: a tier you choose is drawn from whatever its stamps.
	await expect(page.locator('.lb-rand__count')).toHaveText('2 films')
	await page.locator('.lb-rand-editor__done').click()
	await shoot(page, 'rand-two')
})
