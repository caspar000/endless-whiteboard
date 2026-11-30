import { expect, test } from '@playwright/test'
import { gotoFresh } from './helpers'

/**
 * A fresh app, once it has settled. First run opens its demo board when the board is ready, and a
 * journal link followed before that is overridden by it.
 */
async function gotoSettled(page: import('@playwright/test').Page) {
	await gotoFresh(page)
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
}

/** The journal: the daily page, the list of weekly reviews and a week's review. */
test.describe('the journal', () => {
	test('a week is reviewed from the list, and the list says so', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/journal')

		// The daily page, with a cell for every day of the week, the review day's included.
		await expect(page.locator('.lb-daily--daily')).toBeVisible()
		await expect(page.locator('.lb-daily-day')).toHaveCount(7)
		// Something done today, for the review to find.
		await page.getByRole('button', { name: 'Swim', exact: true }).click()

		// Week opens the list: one week so far, not reviewed.
		await page.getByRole('navigation', { name: 'Journal' }).getByRole('button', { name: 'Week' }).click()
		const rows = page.locator('.lb-week-row')
		await expect(rows).toHaveCount(1)
		await expect(rows.first()).toContainText('Open · due Sunday')

		// Its review: the three steps in order, filled from the starting setup.
		await rows.first().click()
		await expect(page.locator('.lb-week-step')).toHaveCount(3)
		await expect(page.locator('.lb-week-step h2')).toContainText(['Look back', 'Reflect', 'Plan next week'])
		await expect(page.locator('.lb-week-day')).toHaveCount(7)
		await expect(page.locator('.lb-week-grid tbody tr')).toHaveCount(8)
		// Today's swim is in the grid, counted against its target.
		await expect(page.locator('.lb-week-tick[data-done]')).toHaveCount(1)
		await expect(page.locator('.lb-week-grid tbody tr').first()).toContainText('1/5')

		await page.getByLabel('Went well').fill('Wrote the review')
		const task = page.getByLabel('New task for next week')
		await task.fill('Record guitar')
		await task.press('Enter')
		await expect(page.locator('.lb-week-rows')).toContainText('Record guitar')

		await page.getByRole('button', { name: 'Finish review' }).click()
		await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible()

		// Back in the list, the week is reviewed and shows what was written.
		await page.getByRole('button', { name: 'All weeks' }).click()
		await expect(rows.first()).toContainText('Reviewed')
		await expect(rows.first()).toContainText('Wrote the review')

		// What was written is still there after a reload.
		await page.reload()
		await expect(rows.first()).toContainText('Wrote the review')
	})

	test('the settings switch a part off and on, and a link from before the journal still opens its week', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/daily/2026-11-29/review')
		await expect(page.locator('.lb-daily__when')).toContainText('Week 48 · 23 – 29 Nov 2026')

		await page.locator('.lb-week').getByRole('button', { name: 'Settings' }).click()
		const settings = page.getByRole('complementary', { name: 'Review settings' })
		await expect(page.locator('.lb-week-grid')).toBeVisible()
		await settings.getByRole('button', { name: 'Habits and numbers', exact: true }).click()
		await expect(page.locator('.lb-week-grid')).toHaveCount(0)
		await settings.getByRole('button', { name: 'Habits and numbers', exact: true }).click()
		await expect(page.locator('.lb-week-grid tbody tr')).toHaveCount(8)
	})
})
