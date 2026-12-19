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
