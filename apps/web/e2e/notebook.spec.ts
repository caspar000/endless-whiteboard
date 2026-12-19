import { expect, test, type Page } from '@playwright/test'
import { gotoFresh } from './helpers'

/** What is put on the notebook's paper itself: writing, pictures and drawings (packages/journal/src/Paper.tsx). */

// 16 × 12 px, a blue-grey gradient.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAABNUlEQVR42g3LkbbFQAxA0ffZl0qlUikUCg0NhQJnhUKh0HzO6/b99xMu4RYe4RVEUMGEJWzBhRBSKKGFEf5+yqXcyqO8iiiqmLKUrbgSSiqltDL6BeMybuMxXkMMNcxYxjbcCCONMtoY+8LiWtyLZ/EuZKELW6zFXvgiFrmoRS9mfWFzbe7Ns3k3stGNbdZmb3wTm9zUpjezv+Bczu08zuuIo445y9mOO+GkU047418IruAOnuANJNDAghXswIMIMqigg4kvJFdyJ0/yJpJoYslKduJJJJlU0snkF4qruIuneAsptLBiFbvwIoosquhi6gvN1dzN07yNNNpYs5rdeBNNNtV0M/2F4Rru4RneQQYdbFjDHnyIIYcaepj5wuE63Ifn8B7koAc7rMM++CEOeahDH+bwDwyIk5CCe2JDAAAAAElFTkSuQmCC', 'base64')

async function openJournal(page: Page, path = '') {
	await gotoFresh(page)
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
	await page.goto(`/#/journal${path}`)
	await expect(page.locator('.lb-nb__page')).toHaveCount(2)
}
const right = (page: Page) => page.locator('.lb-nb__page[data-side="right"]')
/** A click on the right page, by how far across it and down it. */
async function clickPaper(page: Page, across: number, down: number) {
	const { width, height } = (await right(page).boundingBox())!
	await right(page).click({ position: { x: width * across, y: height * down } })
}
const shot = async (page: Page, name: string) => {
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
}

test('the notebook keeps its size and place in every section, wide or narrow', async ({ page }) => {
	await openJournal(page)
	const marks = page.getByRole('navigation', { name: 'Journal' })
	for (const [width, height] of [[1440, 900], [1000, 800]] as const) {
		await page.setViewportSize({ width, height })
		const boxes = new Set<string>()
		for (const name of ['Quests', 'Day', 'Week', 'Month', 'Life']) {
			const mark = marks.getByRole('button', { name, exact: true })
			await mark.click()
			await expect(mark).toHaveAttribute('aria-current', 'page')
			const { x, y, width: w, height: h } = (await page.locator('.lb-nb__spread').boundingBox())!
			boxes.add([x, y, w, h].map(Math.round).join(' '))
			await shot(page, `${name}-${width}`)
		}
		expect([...boxes]).toHaveLength(1)
	}
})

test('the tabs on the right edge go to the pages next to this one', async ({ page }) => {
	await openJournal(page)
	const days = page.getByRole('group', { name: 'Days of the week' })
	await expect(days.getByRole('button')).toHaveCount(7)
	const monday = days.getByRole('button', { name: /^Monday/ })
	await monday.click()
	await expect(monday).toHaveAttribute('aria-current', 'page')
	await expect(page.locator('.lb-daily__when')).toContainText('Monday')
	// A month still to come has nothing to review.
	await page.getByRole('navigation', { name: 'Journal' }).getByRole('button', { name: 'Month' }).click()
	await expect(page.getByRole('group', { name: 'Months of the year' }).getByRole('button')).toHaveCount(12)
})

test('a click on the paper writes there, on that page alone', async ({ page }) => {
	await openJournal(page)
	await expect(right(page)).toContainText('Click anywhere to write')
	await clickPaper(page, 0.3, 0.4)
	await page.keyboard.type('Walked home the long way.\nSnow by the river.')
	await page.keyboard.press('Escape')
	const writing = page.getByLabel('Writing on the page')
	await expect(writing).toHaveValue('Walked home the long way.\nSnow by the river.')
	await expect(right(page)).not.toContainText('Click anywhere to write')

	// A click beside it starts another; with nothing written, nothing is kept.
	await clickPaper(page, 0.3, 0.8)
	await expect(writing).toHaveCount(2)
	await page.keyboard.press('Escape')
	await expect(writing).toHaveCount(1)
	await shot(page, 'writing')

	// Kept after a reload, and not on the day before.
	await page.reload()
	await expect(writing).toHaveValue(/Snow by the river/)
	await page.getByRole('button', { name: 'Previous day' }).click()
	await expect(writing).toHaveCount(0)
	await page.getByRole('button', { name: 'Next day' }).click()

	// Dragged by its handle, it moves on the dots.
	const before = (await writing.boundingBox())!
	await writing.hover()
	await page.getByRole('button', { name: 'Move the writing', exact: true }).hover()
	await page.mouse.down()
	await page.mouse.move(before.x + 40, before.y + 90, { steps: 5 })
	await page.mouse.up()
	await expect.poll(async () => (await writing.boundingBox())!.y).toBeGreaterThan(before.y + 40)

	// Emptied, it is gone.
	await writing.fill('')
	await writing.press('Escape')
	await expect(writing).toHaveCount(0)
	await page.reload()
	await expect(right(page)).toContainText('Click anywhere to write')
})

test('a picture is taped to the page, given a caption, made larger and taken off', async ({ page }) => {
	await openJournal(page)
	await page.getByLabel('Pictures for the page').setInputFiles({ name: 'river.png', mimeType: 'image/png', buffer: PNG })
	const picture = page.locator('.lb-nb__photo')
	await expect(picture.locator('img')).toBeVisible()
	await picture.getByLabel('Caption').fill('The river')
	const before = (await picture.boundingBox())!
	await picture.locator('.lb-nb__corner-grip').hover()
	await page.mouse.down()
	await page.mouse.move(before.x + before.width + 70, before.y + before.height, { steps: 5 })
	await page.mouse.up()
	await expect.poll(async () => (await picture.boundingBox())!.width).toBeGreaterThan(before.width + 30)
	await shot(page, 'picture-selected')
	// A click on the paper only puts its handles away.
	await clickPaper(page, 0.2, 0.9)
	await expect(picture.locator('.lb-nb__corner-grip')).toHaveCount(0)
	await expect(page.getByLabel('Writing on the page')).toHaveCount(0)

	await page.reload()
	await expect(picture.locator('img')).toBeVisible()
	await expect(picture.getByLabel('Caption')).toHaveValue('The river')
	await shot(page, 'picture')
	await picture.locator('img').click()
	await page.getByRole('button', { name: 'Remove the picture' }).click()
	await expect(picture).toHaveCount(0)
})

test('the page is drawn on, undone and erased', async ({ page }) => {
	await openJournal(page)
	await page.getByRole('banner').getByRole('button', { name: 'Draw' }).click()
	const paper = (await right(page).boundingBox())!
	const line = async (y: number) => {
		await page.mouse.move(paper.x + 60, paper.y + y)
		await page.mouse.down()
		await page.mouse.move(paper.x + 120, paper.y + y + 25, { steps: 8 })
		await page.mouse.move(paper.x + 190, paper.y + y, { steps: 8 })
		await page.mouse.up()
	}
	const strokes = right(page).locator('.lb-nb__ink path')
	await line(200)
	await page.getByRole('button', { name: 'Rust ink' }).click()
	await page.getByRole('button', { name: 'Broad nib' }).click()
	await line(250)
	await expect(strokes).toHaveCount(2)
	await shot(page, 'drawing')
	await line(300)
	await expect(strokes).toHaveCount(3)
	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(strokes).toHaveCount(2)
	await page.getByRole('button', { name: 'Eraser' }).click()
	await page.mouse.move(paper.x + 60, paper.y + 180)
	await page.mouse.down()
	await page.mouse.move(paper.x + 62, paper.y + 220, { steps: 10 })
	await page.mouse.up()
	await expect(strokes).toHaveCount(1)
	await page.getByRole('button', { name: 'Done', exact: true }).click()
	await expect(page.getByRole('toolbar', { name: 'Pens' })).toHaveCount(0)
	await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => /"ink":\{"1":"[0-9a-f]{64}"\}/.test(localStorage.getItem(k) ?? '')))).toBe(true)
	await page.reload()
	await expect(strokes).toHaveCount(1)
})

test('a quest is started, tracked, written round and finished, and nothing of it is on the day', async ({ page }) => {
	await openJournal(page)
	const marks = page.getByRole('navigation', { name: 'Journal' })
	await marks.getByRole('button', { name: 'Quests' }).click()
	await page.getByRole('button', { name: 'New main quest' }).click()
	// Named first, then told.
	await expect(page.getByLabel('Quest title')).toBeFocused()
	await page.keyboard.type('Find a new flat')
	await page.keyboard.press('Enter')
	await page.getByRole('textbox', { name: 'Description' }).fill('The lease ends in spring and the landlord will not renew it. Somewhere with morning light.')
	for (const text of ['Work out the budget', 'See five flats', 'Ask the neighbours about noise']) {
		const line = page.getByRole('textbox', { name: /^(First|Next) objective$/ })
		await line.fill(text)
		await line.press('Enter')
	}
	const objectives = page.getByRole('region', { name: 'Objectives' })
	await objectives.getByRole('checkbox', { name: 'Work out the budget' }).check()
	await objectives.getByRole('listitem').last().hover()
	await objectives.getByRole('listitem').last().getByRole('button', { name: 'optional' }).click()
	await page.getByRole('textbox', { name: 'Reward' }).fill('A desk by the window.')
	await page.getByRole('button', { name: 'Track', exact: true }).click()
	await clickPaper(page, 0.2, 0.15)
	await page.keyboard.type('The flat on the hill is the best so far.')
	await page.keyboard.press('Escape')
	await expect(page.locator('.lb-daily__when')).toContainText('1 of 2 done')
	await shot(page, 'quest')

	// The contents names it, with how far it is and what is next; its tab goes back to it.
	await page.getByRole('button', { name: 'All quests' }).click()
	const row = page.getByRole('button', { name: /^Find a new flat/ })
	await expect(row).toContainText('1 of 2')
	await expect(row).toContainText('Next: See five flats')
	await page.getByRole('button', { name: 'New side quest' }).click()
	await page.getByLabel('Quest title').fill('Repair the old bicycle')
	await page.getByRole('button', { name: 'Tracked: Find a new flat' }).click()
	await expect(page.getByLabel('Quest title')).toHaveValue('Find a new flat')
	// Its neighbour is a page on, and nothing comes after that.
	await page.getByRole('button', { name: 'Next page' }).click()
	await expect(page.getByLabel('Quest title')).toHaveValue('Repair the old bicycle')
	await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0)
	await page.getByRole('button', { name: 'Previous page' }).click()
	await expect(page.getByLabel('Quest title')).toHaveValue('Find a new flat')

	// Finished, it keeps its spread with a stamp, and is tracked no more.
	await page.getByLabel('Where the quest stands').selectOption('done')
	await expect(page.locator('.lb-quest-stamp')).toContainText('Done')
	await expect(page.getByRole('button', { name: 'Quest: Find a new flat' })).toBeVisible()
	await expect(page.getByRole('button', { name: /^Tracked: / })).toHaveCount(0)
	await page.reload()
	await expect(page.getByLabel('Writing on the page')).toHaveValue(/best so far/)
	await expect(objectives.getByRole('checkbox', { name: 'Work out the budget' })).toBeChecked()

	// The day knows nothing of it.
	await marks.getByRole('button', { name: 'Day' }).click()
	await expect(page.locator('.lb-daily--daily')).toBeVisible()
	await expect(page.locator('.lb-nb__spread')).not.toContainText('flat')
})

test('an errand is ticked into the archive and back out, from the command palette on', async ({ page }) => {
	await openJournal(page)
	await page.keyboard.press('ControlOrMeta+Shift+k')
	await page.keyboard.type('New errand')
	await page.keyboard.press('Enter')
	const line = page.getByRole('textbox', { name: 'New errand' })
	await expect(line).toBeFocused()
	for (const text of ['Renew the passport', 'Buy guitar strings']) {
		await line.fill(text)
		await line.press('Enter')
	}
	const passport = page.getByRole('checkbox', { name: 'Renew the passport' })
	await passport.check()
	// Crossed out until the page is left.
	await expect(passport).toBeChecked()
	await shot(page, 'quests')
	await page.getByRole('button', { name: 'Archive' }).click()
	await expect(page.locator('.lb-daily__when')).toContainText('1 errand done')
	await expect(page.locator('.lb-quest-line')).toContainText(String(new Date().getFullYear()))
	await shot(page, 'archive')
	await page.getByRole('button', { name: 'All quests' }).click()
	await expect(page.getByRole('checkbox', { name: 'Buy guitar strings' })).toBeVisible()
	await expect(passport).toHaveCount(0)
	await page.getByRole('button', { name: 'Archive' }).click()
	await passport.click()
	await expect(page.getByText('An errand comes here once it is ticked')).toBeVisible()
	await page.getByRole('button', { name: 'All quests' }).click()
	await expect(passport).toBeVisible()
})

test('a quest’s spread is laid out with the Library and the Inspector, and a quest is deleted', async ({ page }) => {
	await openJournal(page, '/quests')
	await page.getByRole('button', { name: 'New quest' }).click()
	await page.getByLabel('Quest title').fill('Grow tomatoes')
	await page.getByRole('textbox', { name: 'Reward' }).fill('Tomatoes')
	await page.getByRole('button', { name: 'Edit layout' }).click()
	await shot(page, 'quest-edit')
	const reward = page.locator('.lb-daily-slot[data-type="questReward"]')
	await reward.click()
	const inspector = page.getByRole('complementary', { name: 'Inspector' })
	await inspector.getByRole('button', { name: /from layout$/ }).click()
	await inspector.getByRole('button', { name: 'Remove', exact: true }).click()
	await expect(reward).toHaveCount(0)
	await page.getByRole('complementary', { name: 'Library' }).getByRole('button', { name: 'Add Reward' }).click()
	await expect(reward).toHaveCount(1)
	await page.getByRole('button', { name: 'Done', exact: true }).first().click()
	// What was written in it was kept while it was gone.
	await expect(page.getByRole('textbox', { name: 'Reward' })).toHaveValue('Tomatoes')

	await page.getByRole('button', { name: 'Delete quest' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Delete quest' }).click()
	await expect(page).toHaveURL(/#\/journal\/quests$/)
	await expect(page.getByRole('button', { name: /Grow tomatoes/ })).toHaveCount(0)
})

test('the fasting timer is added from the Library, and a fast started on it is still running after a reload', async ({ page }) => {
	await openJournal(page)
	await page.getByRole('button', { name: 'Edit layout' }).click()
	await page.getByRole('complementary', { name: 'Library' }).getByRole('button', { name: 'Add Fasting' }).click()
	const fasting = page.locator('.lb-fast')
	await expect(fasting).toHaveCount(1)
	await shot(page, 'fasting-edit')
	await page.getByRole('complementary', { name: 'Inspector' }).getByRole('button', { name: '18h' }).click()
	await page.getByRole('button', { name: 'Save…' }).first().click()
	await page.getByRole('dialog').getByRole('button', { name: /future/ }).click()
	await expect(fasting).toContainText('18h goal')
	await fasting.getByRole('button', { name: 'Start fast' }).click()
	await expect(fasting).toContainText('Fasting · 18h')
	await page.reload()
	await expect(fasting).toContainText('Fasting · 18h')
	await expect(fasting.getByRole('button', { name: 'End fast' })).toBeVisible()
	await shot(page, 'fasting')
})
