import { expect, test, type Page } from '@playwright/test'
import { gotoFresh, skipFirstRunDemo, pick } from './helpers'

/** New Field (packages/fields): a tree written by hand in its stops, then practised and shown on a board. Drafting it with Claude is in agent.spec.ts. */

const shot = async (page: Page, name: string) => {
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}

test('a field is written in stops, and grows an area at a time', async ({ page }) => {
	await gotoFresh(page)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await skipFirstRunDemo(page)
	await page.goto('/#/new-field')

	await page.getByLabel('Name', { exact: true }).fill('Drawing')
	await expect(page).toHaveURL(/new-field\/.+/)
	await page.getByLabel('A link, or the title of a paper book').fill('Fun with a Pencil')
	await page.getByRole('button', { name: 'Add', exact: true }).click()
	await expect(page.getByRole('list', { name: 'Sources of this field' })).toContainText('Fun with a Pencil')
	await shot(page, 'field-sources')
	await page.getByRole('button', { name: 'Write it yourself' }).click()

	const add = async (what: string, name: string, nth = -1) => {
		const button = page.getByRole('button', { name: `Add ${what}` })
		await (nth < 0 ? button.last() : button.nth(nth)).click()
		// Its name is selected, to be typed over.
		await page.keyboard.type(name)
	}
	await expect(page.getByRole('button', { name: 'Approve areas' })).toBeDisabled()
	await add('an area', 'Line')
	await page.getByLabel('What Line holds').fill('Marks that land where you meant them. Solids are in Form.')
	await add('an area', 'Form')
	const areas = page.getByLabel('Area', { exact: true })
	await page.getByRole('button', { name: 'Move Form up' }).click()
	await expect(areas.first()).toHaveValue('Form')
	await page.getByRole('button', { name: 'Move Form down' }).click()
	await page.getByRole('button', { name: 'Delete Form' }).click()
	await expect(areas).toHaveCount(1)
	await page.getByRole('button', { name: 'Put it back' }).click()
	await expect(areas).toHaveCount(2)
	await shot(page, 'field-areas')
	await page.getByRole('button', { name: 'Approve areas' }).click()

	await add('a skill', 'Pressure Steps', 0)
	await add('a skill', 'Dot to Dot', 0)
	await add('a skill', 'Long Lines', 1)
	await page.getByLabel('What Dot to Dot is').fill('A straight line that starts and stops where you meant it to.')
	for (const name of ['Pressure Steps', 'Dot to Dot', 'Long Lines']) await page.getByLabel(`Test of ${name}`).fill(`Ten of ${name}`)
	await page.getByLabel('Drill for Dot to Dot').fill('Slow, over the dots in the air first\nTen at your own pace')
	await pick(page.locator('.lb-field-skill').nth(2).getByLabel('Comes after'), { label: 'Dot to Dot' })
	await shot(page, 'field-skills')

	// It is all kept, wherever you go in between.
	await page.reload()
	await page.getByRole('button', { name: 'Approve and add' }).click()
	await expect(page.getByRole('heading', { name: 'Line is in the tree' })).toBeVisible()
	await shot(page, 'field-done')

	await page.getByRole('link', { name: 'Practise' }).click()
	await page.getByRole('button', { name: 'Skills', exact: true }).click()
	await expect(page.locator('.lb-prac')).toContainText('0 of 3 unlocked')
	await shot(page, 'field-practice')

	// A skill's window starts a mind map about it (packages/study-boards), and lists it from then on.
	await page.getByRole('button', { name: /Pressure Steps/ }).first().click()
	await page.getByRole('dialog', { name: 'Pressure Steps' }).getByRole('button', { name: 'Start a mind map' }).click()
	await expect(page.locator('.lb-topic:visible')).toHaveText('Pressure Steps')
	const listed = page.getByRole('dialog', { name: 'Pressure Steps' }).getByRole('button', { name: /Pressure Steps\s*Mind map/ })
	await listed.scrollIntoViewIfNeeded()
	await page.waitForTimeout(400)
	await shot(page, 'field-skill-boards')
	await expect(listed).toBeVisible()

	// The next area, from the draft that stayed.
	await page.getByRole('dialog', { name: 'Pressure Steps' }).getByRole('button', { name: /^Close/ }).click()
	await page.goto('/#/new-field')
	await pick(page.getByLabel('Fields being drafted'), { label: 'Drawing' })
	await expect(page.getByLabel('Area to add next')).toHaveAttribute('data-value', /.+/)
	await add('a skill', 'Cube', 0)
	await page.getByLabel('Test of Cube').fill('Ten cubes')
	await page.getByRole('button', { name: 'Approve and add' }).click()
	await expect(page.getByRole('heading', { name: 'Drawing is whole' })).toBeVisible()
	await page.getByRole('button', { name: 'Show it on a new board' }).click()
	await expect(page.locator('.lb-skillnode')).toHaveCount(7)
	await expect(page.locator('.lb-skillnode').filter({ hasText: 'Cube' })).toBeVisible()
	await page.waitForTimeout(600)
	await shot(page, 'field-board')

	// The same nodes as hexagons.
	await page.evaluate(() => localStorage.setItem('lifeboard:skill-tree-prefs', JSON.stringify({ nodeShape: 'hexagon' })))
	await page.reload()
	await expect(page.locator('.lb-hexnode')).toHaveCount(7)
	await page.waitForTimeout(600)
	await shot(page, 'field-board-hexagons')
	expect(errors).toEqual([])
})
