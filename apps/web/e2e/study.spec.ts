import { expect, test, type Page } from '@playwright/test'
import { gotoFresh, skipFirstRunDemo } from './helpers'

/** Slides and mind maps (packages/study-boards) made by hand. Claude making them is in agent.spec.ts. */

const shot = async (page: Page, name: string) => {
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}
async function command(page: Page, title: string): Promise<void> {
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator('.lb-palette__input').fill(`>${title}`)
	await page.locator('.lb-palette__row', { hasText: title }).first().click()
}

test('slides are started, added to, and presented from the one selected', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await command(page, 'New slides')
	const bar = page.getByRole('toolbar', { name: 'Slides' })
	await bar.getByRole('button', { name: 'Add a slide' }).click()
	await page.waitForTimeout(600)
	await shot(page, 'study-slides')
	// The one just added is selected, so it is the one shown.
	await bar.getByRole('button', { name: 'Present' }).click()
	const show = page.getByRole('region', { name: 'Presentation' })
	await expect(show.getByRole('status')).toHaveText('3 of 3')
	await page.keyboard.press('Home')
	await expect(show.getByRole('status')).toHaveText('1 of 3')
	await show.getByRole('button', { name: 'Stop presenting' }).click()
	await expect(show).toHaveCount(0)

	// Any board with frames can be presented, and one without can't.
	await command(page, 'New mind map')
	await expect(page.locator('.lb-topic:visible')).toHaveCount(1)
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator('.lb-palette__input').fill('Present the frames')
	await expect(page.locator('.lb-palette__row', { hasText: 'Present the frames' })).toHaveCount(0)
})

test('a mind map is written by hand, and a dragged branch takes its topics along', async ({ page }) => {
	await gotoFresh(page)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await skipFirstRunDemo(page)
	await command(page, 'New mind map')
	const topics = page.locator('.lb-topic:visible')
	const topic = (text: string) => topics.filter({ hasText: text })
	const add = async (to: string, text: string, key = 'Enter') => {
		await page.getByRole('button', { name: `Add a topic to ${to}` }).click()
		await page.keyboard.type(text)
		await page.keyboard.press(key)
	}
	await add('New Mind Map', 'Line', 'Tab')
	await page.keyboard.type('Straight')
	await page.keyboard.press('Enter')
	await topic('New Mind Map').click({ force: true })
	await add('New Mind Map', 'Form')
	await expect(topics).toHaveCount(4)
	await page.waitForTimeout(400)
	const at = async (text: string) => (await topic(text).boundingBox())!
	const middle = await at('New Mind Map')
	const [line, straight, form] = [await at('Line'), await at('Straight'), await at('Form')]
	// One branch each side.
	expect(Math.sign(line.x - middle.x)).toBe(-Math.sign(form.x - middle.x))
	await shot(page, 'study-map')

	await page.keyboard.press('Escape')
	await page.mouse.move(line.x + line.width / 2, line.y + 6)
	await page.mouse.down()
	await page.mouse.move(line.x + line.width / 2 + 30, line.y + 60, { steps: 6 })
	await page.mouse.move(line.x + line.width / 2 + 40, line.y + 106, { steps: 6 })
	await page.mouse.up()
	const [lineAfter, straightAfter] = [await at('Line'), await at('Straight')]
	expect(lineAfter.y - line.y).toBeCloseTo(100, -1)
	expect(straightAfter.y - straight.y).toBeCloseTo(lineAfter.y - line.y, 0)
	await command(page, 'Tidy up the mind map')
	await expect.poll(async () => Math.round((await at('Line')).y)).toBe(Math.round(line.y))

	// It is all there again after a reload, folded as it was left.
	await page.getByRole('button', { name: 'Fold Line' }).click()
	await expect(topics).toHaveCount(3)
	await page.waitForTimeout(700)
	await page.reload()
	await expect(topics).toHaveCount(3)
	await page.getByRole('button', { name: 'Unfold Line' }).click()
	await expect(topics).toHaveCount(4)
	expect(errors).toEqual([])
})
