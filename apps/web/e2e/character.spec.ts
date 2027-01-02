import { expect, test, type Page } from '@playwright/test'
import { gotoFresh, openBoard, createBoard, pick, skipFirstRunDemo } from './helpers'

/**
 * Character (packages/character): results compared with their tables, a tree connected as an estimate, one
 * result corrected, and the groups rearranged.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const GYM = `goal: gym
name: Gym
tracks:
  - { id: basics, name: Gym, items: [ { id: start, title: Start here, tags: [pull] } ] }
tree:
  id: gym
  name: Gym
  nodes:
    - { id: root, name: Gym, kind: root }
    - { id: pull, name: Weighted Pull-Up, requires: [ { node: [root] }, { manual: Five clean } ] }
    - { id: juggle, name: Juggling, requires: [ { node: [root] }, { manual: Three balls for a minute } ] }
    - { id: four, name: Four Balls, requires: [ { node: [juggle] }, { manual: Four balls for a minute } ] }
exercises:
  - { id: pulls, name: Weighted pull-up, skill: pull, do: Chin over the bar., minutes: 1, count: 5 reps, values: [weight kg], measure: pull-up }
`

const shot = async (page: Page, name: string) => {
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}

async function command(page: Page, title: string, ...answers: string[]): Promise<void> {
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator('.lb-palette__input').fill(`>${title}`)
	await expect(page.locator('.lb-palette__row--on')).toContainText(title)
	await page.keyboard.press('Enter')
	for (const answer of answers) {
		await page.locator('.lb-palette__input').fill(answer)
		await expect(page.locator('.lb-palette__row').filter({ hasText: answer }).first()).toBeVisible()
		await page.keyboard.press('Enter')
	}
	await expect(page.locator('.lb-palette__panel')).toBeHidden()
}

test('results and a tree make the character, and its groups can be changed', async ({ page }) => {
	test.slow()
	const crashes: string[] = []
	// `gotoFresh` clears the storage of every page it meets, and an empty one has none.
	page.on('pageerror', (e) => !e.message.includes('localStorage') && crashes.push(e.message))
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Gym board')
	await openBoard(page, 'Gym board')
	await page.evaluate((text) => navigator.clipboard.writeText(text), GYM)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Gym')
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()

	// Nothing counts until something is added or connected.
	await command(page, 'Open Character')
	const body = page.locator('.lb-char')
	await expect(body).toContainText('Nothing counts yet')
	await expect(body.locator('.lb-char-card', { hasText: 'Practical' })).toContainText('Empty, yours to fill in')
	await shot(page, 'character-empty')

	// A lift waits for what it is compared by, then says so before it is saved.
	const form = page.getByRole('dialog', { name: 'Add a Result' })
	await body.getByRole('button', { name: 'Add a result' }).click()
	await pick(form.getByRole('combobox', { name: 'What it is a result of' }), 'Bench Press')
	await form.getByRole('textbox', { name: 'Weight, kg' }).fill('98')
	await form.getByRole('button', { name: 'Male', exact: true }).click()
	await form.getByRole('textbox', { name: 'Body weight' }).fill('80')
	await form.getByRole('textbox', { name: 'Body weight' }).press('Enter')
	await expect(form.getByRole('status')).toContainText('Better than 50% of people who log their lifts')
	await shot(page, 'character-form')
	await form.getByRole('button', { name: 'Save' }).click()
	await expect(form).toBeHidden()

	const add = async (of: string, value: string, day?: string) => {
		await body.getByRole('button', { name: 'Add a result' }).click()
		await pick(form.getByRole('combobox', { name: 'What it is a result of' }), of)
		await form.getByRole('textbox', { name: /^Result/ }).fill(value)
		if (day) await form.getByLabel('Day').fill(day)
		await form.getByRole('button', { name: 'Save' }).click()
		await expect(form).toBeHidden()
	}
	await add('5 km Run', '24:10')
	await add('Vertical Jump', '48')
	await add('Push-Ups in One Go', '42')
	await add('Reaction Time', '205')
	await add('Chess, Percentile from the Site', '61')
	await body.getByRole('button', { name: 'Add a result' }).click()
	await pick(form.getByRole('combobox', { name: 'What it is a result of' }), 'From your scale: weight, fat and muscle')
	await form.getByRole('textbox', { name: 'Body fat, %' }).fill('18')
	await form.getByRole('textbox', { name: 'Muscle mass, kg' }).fill('62')
	await form.getByRole('button', { name: 'Save' }).click()

	// Muscle is compared by height, which the page asks for.
	const needs = body.getByRole('region', { name: 'Needed to compare your results' })
	await needs.getByRole('textbox', { name: 'Height' }).fill('180')
	await needs.getByRole('textbox', { name: 'Height' }).press('Enter')
	await expect(needs).toBeHidden()
	await expect(body.getByRole('link', { name: /^Cardio, D/ })).toBeVisible()
	await shot(page, 'character-page')

	// A skill connected to an attribute is an estimate, and only once it is practised.
	await body.getByRole('link', { name: /^Coordination/ }).click()
	await body.getByRole('combobox', { name: 'Connect a tree, an area or a skill' }).fill('juggling')
	await page.keyboard.press('Enter')
	await expect(body.getByRole('region', { name: 'What Feeds It' })).toContainText('Not begun')
	await command(page, 'Set what you already know')
	const closed = page.locator('.lb-prac-area__head[aria-expanded="false"]')
	await expect(closed.first()).toBeVisible()
	while (await closed.count()) await closed.first().click()
	await pick(page.getByRole('combobox', { name: 'Juggling, learnt before' }), 'Gold')
	await page.goto(page.url().replace(/#.*/, '#/character/a/coordination'))
	await body.getByRole('combobox', { name: 'Connect a tree, an area or a skill' }).fill('gym')
	await page.keyboard.press('Enter')
	await body.getByRole('group', { name: 'How much Gym counts' }).getByRole('button', { name: 'A little' }).click()
	await expect(body.locator('.lb-char-title')).toContainText('D28 of 100, estimate')
	await shot(page, 'character-connected')

	// One attribute: the curve, its results, and the table it is compared with.
	await page.goto(page.url().replace(/#.*/, '#/character/a/cardio'))
	await expect(body.getByRole('region', { name: 'Where you stand' })).toContainText('of runners of 30')
	await expect(body.getByRole('link', { name: 'Running Level' })).toBeVisible()
	await body.getByRole('button', { name: /^Correct 24:10/ }).click()
	const correct = page.getByRole('dialog', { name: 'Correct a Result' })
	await expect(correct.getByRole('textbox', { name: /^Result/ })).toHaveValue('24:10')
	await correct.getByRole('textbox', { name: /^Result/ }).fill('23:05')
	await correct.getByRole('button', { name: 'Save' }).click()
	await expect(body).toContainText('23:05')
	await add('Mile Run', '6:40')
	await add('5 km Run', '25:40', '2026-01-15')
	await add('5 km Run', '26:55', '2025-11-02')
	await expect(body.getByRole('group', { name: '5 km Run over time' })).toBeVisible()
	await shot(page, 'character-attribute')
	await body.getByRole('region', { name: 'Results' }).scrollIntoViewIfNeeded()

	await page.goto(page.url().replace(/#.*/, '#/character/a/strength'))
	await expect(body.getByRole('region', { name: 'Made Of' })).toContainText('Chest')
	await shot(page, 'character-strength')

	// The groups: a new attribute in Practical, and one moved.
	await page.goto(page.url().replace(/#.*/, '#/character/edit'))
	await body.getByRole('textbox', { name: 'New attribute in Practical' }).fill('Cooking')
	await body.getByRole('textbox', { name: 'New attribute in Practical' }).press('Enter')
	const practical = body.getByRole('region', { name: 'Practical', exact: true })
	await expect(practical).toContainText('Cooking')
	await pick(body.getByRole('combobox', { name: 'Where Creativity goes' }), 'Practical')
	await expect(practical).toContainText('Creativity')
	await shot(page, 'character-edit')
	await body.getByRole('button', { name: 'Character' }).click()
	await expect(body.getByRole('link', { name: /^Cooking/ })).toBeVisible()

	// Another view of the same attributes, and it all outlives a reload.
	await pick(body.getByRole('combobox', { name: 'View' }), 'D&D')
	await body.getByRole('button', { name: 'Groups', exact: true }).click()
	await expect(body.getByRole('link', { name: /^Constitution/ })).toBeVisible()
	await shot(page, 'character-dnd')
	await page.reload()
	await expect(body.locator('.lb-char-card', { hasText: 'Dexterity' })).toBeVisible()
	await body.locator('.lb-char-card', { hasText: 'Constitution' }).click()
	await expect(body.locator('.lb-char-row')).toHaveCount(2)
	await shot(page, 'character-group')

	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
	await page.goto(page.url().replace(/#.*/, '#/character/a/cardio'))
	await shot(page, 'character-dark')
	await body.getByRole('region', { name: 'Results' }).scrollIntoViewIfNeeded()
	await shot(page, 'character-results-dark')
	await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
	await page.setViewportSize({ width: 390, height: 844 })
	await page.goto(page.url().replace(/#.*/, '#/character'))
	await pick(body.getByRole('combobox', { name: 'View' }), 'My Pillars')
	await shot(page, 'character-phone')
	await page.goto(page.url().replace(/#.*/, '#/character/a/cardio'))
	await shot(page, 'character-attribute-phone')
	await page.goto(page.url().replace(/#.*/, '#/settings/extensions/lifeboard.character'))
	await expect(page.getByRole('textbox', { name: 'Height' })).toHaveValue('180')
	await page.getByRole('textbox', { name: 'Height' }).scrollIntoViewIfNeeded()
	await shot(page, 'character-settings-phone')
	expect(crashes).toEqual([])
})

test('Character is an extension: switched off, its page, its place in the sidebar and its commands go', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await page.evaluate(() => localStorage.setItem('lifeboard:sidebar:collapsed', 'false'))
	await page.goto('/#/character/edit')
	await page.reload()
	await page.getByRole('textbox', { name: 'New attribute in Practical' }).fill('home cooking')
	await page.getByRole('textbox', { name: 'New attribute in Practical' }).press('Enter')

	const inSidebar = page.locator('.lb-sidebar').getByText('Character', { exact: true })
	await expect(inSidebar).toBeVisible()
	await page.goto('/#/settings/extensions')
	await page.getByLabel('Enable Character').uncheck()
	await expect(inSidebar).toHaveCount(0)
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator('.lb-palette__input').fill('>Open Character')
	await expect(page.locator('.lb-palette__row').filter({ hasText: 'Open Character' })).toHaveCount(0)
	await page.keyboard.press('Escape')

	// It stays off, says so at its address, and nothing was deleted.
	await page.goto('/#/character')
	await page.reload()
	await expect(page.getByText('Character is switched off.')).toBeVisible()
	await page.getByRole('link', { name: 'Switch it on in Settings' }).click()
	await page.getByLabel('Enable Character').check()
	await page.goto('/#/character/edit')
	await expect(page.getByRole('region', { name: 'Practical', exact: true })).toContainText('Home Cooking')
})
