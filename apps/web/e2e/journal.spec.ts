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

/** The journal: the daily page, the lists of weekly and monthly reviews, and a week's and a month's review. */
test.describe('the journal', () => {
	test('a week is reviewed from the list, and the list says so', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/journal')

		// The daily page, with a cell for every day of the week, the review day's included.
		await expect(page.locator('.lb-daily--daily')).toBeVisible()
		await expect(page.locator('.lb-daily-day')).toHaveCount(7)
		// Something done today, for the review to find.
		await page.getByRole('button', { name: 'Swim', exact: true }).click()

		// Week opens this week's review, and the list is a click from it: one week so far, not reviewed.
		await page.getByRole('navigation', { name: 'Journal' }).getByRole('button', { name: 'Week' }).click()
		await page.getByRole('button', { name: 'All weeks' }).click()
		const rows = page.locator('.lb-week-row')
		await expect(rows).toHaveCount(1)
		await expect(rows.first()).toContainText('Open · due Sunday')

		// Its review: four pages of widgets, two in view, built as the daily page is.
		await rows.first().click()
		await expect(page.locator('.lb-daily--review .lb-nb__page')).toHaveCount(2)
		await expect(page.locator('.lb-review-grid tbody tr')).toHaveCount(8)
		// Today's swim is in the grid, counted against its target.
		await expect(page.locator('.lb-review-tick[data-done]')).toHaveCount(1)
		await expect(page.locator('.lb-review-grid tbody tr').first()).toContainText('1/5')

		const task = page.getByLabel('New weekly task')
		await task.fill('Record guitar')
		await task.press('Enter')
		await expect(page.locator('.lb-daily-slot[data-type="weeklyTasks"]')).toContainText('Record guitar')

		// An evening's area is picked from a list.
		const evening = page.getByLabel('Monday evening', { exact: true })
		await evening.selectOption({ label: 'Music' })
		await expect(evening).toHaveValue('music')

		// What went well is on the next two pages.
		await page.getByRole('button', { name: 'Next page' }).click()
		await page.getByLabel('Went well').fill('Wrote the review')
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

	test('the review is laid out with the Library and the Inspector, and a link from before the journal still opens its week', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/daily/2026-11-29/review')
		await expect(page.locator('.lb-daily__when strong')).toHaveText('Week 48')
		await expect(page.locator('.lb-daily__when')).toContainText('23 – 29 Nov 2026')

		// A widget is selected on the page, changed in the Inspector and taken off the page there.
		const library = page.getByRole('complementary', { name: 'Library' })
		const inspector = page.getByRole('complementary', { name: 'Inspector' })
		const habits = page.locator('.lb-daily-slot[data-type="habits"]')
		await page.getByRole('button', { name: 'Edit layout' }).click()
		await habits.click()
		await expect(inspector.getByRole('region', { name: 'Rows' }).getByLabel('Row name')).toHaveCount(8)
		await inspector.getByRole('button', { name: /from layout$/ }).click()
		await inspector.getByRole('button', { name: 'Remove', exact: true }).click()
		await expect(habits).toHaveCount(0)

		// And put back from the Library.
		await library.getByRole('button', { name: 'Add Habits', exact: true }).click()
		await expect(habits).toHaveCount(1)
	})

	test('a review’s layout is saved for one week alone, and a month is reviewed from its weeks', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/journal')
		const journal = page.getByRole('navigation', { name: 'Journal' })
		await journal.getByRole('button', { name: 'Week' }).click()
		await expect(page.locator('.lb-daily--review')).toBeVisible()
		await page.getByRole('button', { name: 'Next page' }).click()
		await page.getByLabel('Went well').fill('Kept the evenings free')

		// The picks are taken off this week's review alone: Save asks, as it does on the daily page.
		const inspector = page.getByRole('complementary', { name: 'Inspector' })
		await page.getByRole('button', { name: 'Edit layout' }).click()
		const picks = page.locator('.lb-daily-slot[data-type="picks"]')
		await picks.click()
		await inspector.getByRole('button', { name: /from layout$/ }).click()
		await inspector.getByRole('button', { name: 'Remove', exact: true }).click()
		await page.getByRole('button', { name: 'Save…' }).first().click()
		await page.getByRole('dialog').getByRole('button', { name: /Only this review/ }).click()
		await expect(picks).toHaveCount(0)
		// The week before still has them.
		await page.getByRole('button', { name: 'Previous week' }).click()
		await expect(page.locator('.lb-daily-slot[data-type="nextWeek"]')).toBeVisible()
		await page.getByRole('button', { name: 'Next page' }).click()
		await expect(picks).toHaveCount(1)

		// The list of months opens one's review: pages of widgets built the same way.
		await journal.getByRole('button', { name: 'Month' }).click()
		await page.getByRole('button', { name: 'All months' }).click()
		// A week is its Thursday's month's, so at a month's end this week can be next month's already.
		const thursday = new Date()
		thursday.setDate(thursday.getDate() - ((thursday.getDay() + 6) % 7) + 3)
		const row = page.locator('.lb-week-row').filter({ hasText: thursday.toLocaleString('en', { month: 'long', year: 'numeric' }) })
		await row.click()
		await expect(page.locator('.lb-daily--month .lb-nb__page')).toHaveCount(2)
		// Its weeks side by side, with what the week's review wrote.
		await expect(page.locator('.lb-month-weeks')).toContainText('Kept the evenings free')
		// The rotation check is the month's now.
		await expect(page.locator('.lb-daily-slot[data-type="rotation"]')).toContainText('Is the rotation working?')

		await page.getByLabel('What worked').fill('Planning on Sundays')
		await page.getByRole('button', { name: 'Next page' }).click()
		await page.getByLabel('Music: next month’s goal').fill('Finish the EP')
		await page.getByRole('button', { name: 'Finish review' }).click()
		await page.getByRole('button', { name: 'All months' }).click()
		await expect(row).toContainText('Reviewed')
		await expect(row).toContainText('Planning on Sundays')
		await page.reload()
		await expect(row).toContainText('Planning on Sundays')
	})

	test('the journal is an extension: its areas and cycles are edited on its Settings page, and it can be switched off', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/journal')

		// The week strip's cycle picker leads to the journal's settings.
		await page.getByRole('button', { name: /Change the week's cycle/ }).click()
		await page.getByRole('link', { name: 'Edit areas and cycles' }).click()
		await expect(page.locator('.lb-extpage__name')).toHaveText('Journal')

		// A new area, and a cycle made of it.
		const areas = page.getByRole('group', { name: 'Areas' })
		await areas.getByRole('button', { name: 'Add area' }).click()
		await areas.getByLabel('Area name').last().fill('Kendo')
		const cycles = page.getByRole('group', { name: 'Week cycles' })
		await cycles.getByRole('button', { name: 'Add cycle' }).click()
		await cycles.getByLabel('Cycle name').last().fill('W4')
		await cycles.locator('.lb-daily-insp__cycle').last().getByRole('button', { name: 'Kendo' }).click()

		// The week takes it, and its days take Kendo.
		await page.goto('/#/journal')
		await page.getByRole('button', { name: /Change the week's cycle/ }).click()
		await page.getByRole('button', { name: 'W4 · Kendo' }).click()
		await expect(page.locator('.lb-daily-week__cyclebtn')).toContainText('W4 · Kendo')

		// Switched off, the sidebar loses it and its link says so. Nothing is deleted.
		await page.goto('/#/settings/extensions/lifeboard.journal')
		await page.getByLabel('Enable Journal').uncheck()
		await expect(page.locator('.lb-sidebar').getByText('Journal', { exact: true })).toHaveCount(0)
		await page.goto('/#/journal')
		await expect(page.getByText('Journal is switched off.')).toBeVisible()
		await page.getByRole('link', { name: 'Switch it on in Settings' }).click()
		await page.getByLabel('Enable Journal').check()
		await page.goto('/#/journal')
		await expect(page.locator('.lb-daily-week__cyclebtn')).toContainText('W4 · Kendo')
	})

	test('the Life page fills in every week since the birthday', async ({ page }) => {
		await gotoSettled(page)
		await page.goto('/#/journal')
		await page.getByRole('navigation', { name: 'Journal' }).getByRole('button', { name: 'Life' }).click()

		// 90 years of 52 weeks, none filled in until there is a birthday.
		const weeks = page.locator('.lb-life__week')
		await expect(weeks).toHaveCount(90 * 52)
		await expect(page.locator('.lb-life__week[data-state="past"]')).toHaveCount(0)

		// Born ten years and a day ago: ten rows filled, and the first week of the eleventh is this one.
		const now = new Date()
		const born = new Date(now.getFullYear() - 10, now.getMonth(), now.getDate() - 1)
		const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
		await page.getByLabel('Birthday').fill(day(born))
		await expect(page.locator('.lb-life__week[data-state="past"]')).toHaveCount(10 * 52)
		await expect(page.locator('.lb-life__week[data-state="now"]')).toHaveCount(1)
		await expect(page).toHaveURL(/#\/journal\/life$/)

		// Kept after a reload.
		await page.reload()
		await expect(page.locator('.lb-life__week[data-state="past"]')).toHaveCount(10 * 52)
	})
})
