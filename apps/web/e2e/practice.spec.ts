import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo, pick } from './helpers'

/**
 * Practice (packages/practice): a tree chosen, a guided session with a cold test, what it does to the log
 * and to the tree on a board, testing out of a locked skill, and a session that outlives its page.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const CARDS = `goal: cards
name: Cards
tracks:
  - { id: basics, name: Cards, items: [ { id: grip, title: The grip, tags: [grip] } ] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: grip, name: Mechanic's Grip, requires: [ { node: [root] }, { manual: "In front of a mirror, ten tries with no flash" } ] }
    - { id: break, name: Little-Finger Break, requires: [ { node: [grip] }, { manual: "Ten tries, the front edge closed" } ] }
    - { id: show, name: First Show, requires: [ { node: [grip] }, { manual: "Perform it for 3 people" } ] }
`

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

/** A board with the Cards tree on it, made from its syllabus. */
async function boardWithCards(page: Page, yaml = CARDS): Promise<void> {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Cards board')
	await openBoard(page, 'Cards board')
	await page.evaluate((text) => navigator.clipboard.writeText(text), yaml)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Cards')
	await command(page, 'Show a skill tree on this board', 'Cards')
}

const TIERED = `goal: cards
name: Cards
tracks:
  - { id: basics, name: Cards, items: [ { id: grip, title: The grip, tags: [a] } ] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: a, name: Overhand Shuffle, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: b, name: Swing Cut, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: c, name: Charlier Cut, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: facts, name: Card History, kind: theory, requires: [ { node: [root] }, { manual: Know where the suits come from } ] }
    - { id: tier, name: First Tier, kind: keystone, requires: [ { node: [root] }, { needs: [a, b, c, facts] }, { manual: Perform a set for friends } ] }
    - { id: next, name: Top Change, requires: [ { node: [tier] }, { manual: Ten clean } ] }
`

const shot = async (page: Page, name: string) => {
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}
const captionOf = (page: Page, name: string) => page.locator('.lb-skillnode').filter({ hasText: name }).locator('.lb-skillnode__caption')
const boardUrl = (page: Page) => page.url()

test('a cold test passes a skill, the log keeps it, and the tree on the board shows it', async ({ page }) => {
	await boardWithCards(page)
	const board = boardUrl(page)

	await command(page, 'Open Practice')
	await expect(page.getByRole('heading', { name: 'Choose a tree to practise' })).toBeVisible()
	await page.locator('.lb-prac-choose__tree').click()
	await page.getByRole('combobox', { name: 'Add a skill to work on' }).fill('grip')
	await page.keyboard.press('Enter')
	await expect(page.locator('.lb-prac-today')).toContainText('Mechanic’s Grip'.replace('’', "'"))
	await shot(page, 'practice-today')

	// The plan starts with the cold test, and can be changed before it is started.
	await page.getByRole('button', { name: 'Practise', exact: true }).click()
	const session = page.getByRole('dialog', { name: 'Practise' })
	await expect(session.locator('.lb-prac-steps li').first()).toContainText('Cold test')
	await expect(session.getByText('20 min in all')).toBeVisible()
	await shot(page, 'practice-plan')
	await session.getByRole('button', { name: 'Save as routine' }).click()
	await session.getByRole('textbox', { name: 'Name of the routine' }).fill('Evening')
	await page.keyboard.press('Enter')
	await expect(session.getByRole('button', { name: /^Evening/ })).toHaveAttribute('aria-pressed', 'true')
	await session.getByRole('button', { name: 'Start', exact: true }).click()

	const running = page.locator('.lb-window')
	await expect(running).toContainText('In front of a mirror, ten tries with no flash')
	for (const key of ['c', 'c', 'c', 'x', 'c', 'c', 'c', 'c', 'c', 'c']) await page.keyboard.press(key)
	await expect(running).toContainText('9 of 10, a pass. That makes 1 pass.')
	await shot(page, 'practice-cold')
	await page.keyboard.press('ArrowRight')
	await expect(running.getByRole('timer')).toBeVisible()
	await shot(page, 'practice-drill')

	// Minimised, it stays while you go elsewhere, and a reload leaves it waiting on its bar.
	await running.getByRole('button', { name: 'Minimise' }).click()
	await expect(page.locator('.lb-window-bar')).toContainText('Practising')
	await page.goto(board)
	await expect(captionOf(page, "Mechanic's Grip")).toHaveText('1 of 3')
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('Locked')
	await shot(page, 'practice-board')
	await page.reload()
	await page.locator('.lb-window-bar__open').click()
	await expect(running.getByRole('button', { name: 'Go on' })).toBeVisible()
	await running.getByRole('button', { name: 'End session' }).click()
	await expect(running).toContainText('What changed')
	await shot(page, 'practice-summary')
	await running.getByRole('button', { name: 'Done' }).click()
	await expect(page.locator('.lb-window')).toHaveCount(0)

	// Corrected in the log, the skill follows.
	await command(page, 'Open the practice log')
	await expect(page.locator('.lb-prac-entry')).toContainText('9 of 10, a pass')
	await shot(page, 'practice-log')
	await page.getByRole('button', { name: 'Edit this entry' }).click()
	await page.getByRole('spinbutton', { name: 'Clean tries' }).fill('6')
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(page.locator('.lb-prac-entry')).toContainText('6 of 10, shaky')
	await page.goto(board)
	await expect(captionOf(page, "Mechanic's Grip")).toHaveText('0 of 3')
})

test('a locked skill can be tested out of, and its window keeps its notes', async ({ page }) => {
	await boardWithCards(page)
	const node = page.locator('.lb-skillnode').filter({ hasText: 'Little-Finger Break' })
	await expect(node).toBeVisible()
	// The canvas takes the pointer over a node, so by where it is.
	await page.waitForTimeout(800)
	const box = (await node.boundingBox())!
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
	await expect(page.getByRole('menuitem', { name: 'Open skill' })).toBeVisible()
	await page.keyboard.press('Escape')
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
	await shot(page, 'node-bar')
	await page.locator('.lb-seltb').getByRole('button', { name: 'Open skill' }).click()
	const skill = page.getByRole('dialog', { name: 'Little-Finger Break' })
	await skill.getByRole('button', { name: 'Practise Cards' }).click()
	await expect(skill).toContainText('One skill comes first')
	await skill.getByRole('textbox', { name: 'New note' }).fill('Too much pressure shows at the front')
	await skill.getByRole('button', { name: 'Add note' }).click()
	await expect(skill.locator('.lb-prac-journal')).toContainText('Too much pressure')
	await shot(page, 'practice-skill-locked')

	await skill.getByRole('button', { name: 'Test out' }).click()
	const session = page.locator('.lb-window--wide')
	await pick(session.getByRole('combobox', { name: 'Or count them yourself' }), '10')
	await expect(session).toContainText('10 of 10, tested out')
	await session.getByRole('button', { name: 'Finish' }).click()
	await session.getByRole('button', { name: 'Done' }).click()
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('1 of 3')
	await expect(skill).toContainText('The next pass can count tomorrow')
	await shot(page, 'practice-skill')

	// It is all still there after a reload, saved on this device.
	await page.reload()
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('1 of 3')
	await command(page, 'Open a skill to practise', 'First Show')
	const show = page.getByRole('dialog', { name: 'First Show' })
	// Asks for people, so it is ticked by hand and never by passes.
	await expect(show).toContainText('Something to show people')
})

test('free practice is logged with a note alone', async ({ page }) => {
	await boardWithCards(page)
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()
	await page.getByRole('button', { name: 'Free practice' }).click()
	const free = page.getByRole('dialog', { name: 'Free practice' })
	await free.getByRole('button', { name: 'Stop and log' }).click()
	await expect(free.getByRole('alert')).toContainText('Add a skill, or write')
	await free.getByRole('textbox', { name: 'Note' }).fill('Just shuffled for a while')
	await shot(page, 'practice-free')
	await free.getByRole('button', { name: 'Stop and log' }).click()
	await expect(free).toHaveCount(0)
	await expect(page.locator('.lb-prac-entry')).toContainText('Just shuffled for a while')
})

test('a tier test opens the next tier, and a review is put together when asked for', async ({ page }) => {
	await boardWithCards(page, TIERED)
	const board = boardUrl(page)
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()

	// Nothing is unlocked, so there is nothing to review yet, and nothing says there should be.
	await page.getByRole('button', { name: 'Review', exact: true }).click()
	const review = page.getByRole('dialog', { name: 'Review' })
	await expect(review).toContainText('Skills come here once they are unlocked')
	await review.getByRole('button', { name: 'Close' }).click()

	await command(page, 'Open a skill to practise', 'First Tier')
	const tier = page.getByRole('dialog', { name: 'First Tier' })
	await expect(tier).toContainText('Its 3 skills, each cold with 9 of 10 clean')
	await expect(tier).toContainText('4 skills still to unlock')
	await shot(page, 'practice-tier')
	await tier.getByRole('button', { name: 'Test out' }).click()
	const session = page.locator('.lb-window--wide')
	await expect(session).toContainText('Tier test for First Tier')
	for (let i = 0; i < 3; i++) {
		await pick(session.getByRole('combobox', { name: 'Or count them yourself' }), '10')
		await session.getByRole('button', { name: i < 2 ? 'Next' : 'Finish' }).click()
	}
	await expect(session).toContainText('3 of 3 skills held, passed')
	await shot(page, 'practice-tier-passed')
	await session.getByRole('button', { name: 'Done' }).click()
	await expect(tier).toContainText('Tier test passed')
	await page.goto(board)
	await expect(captionOf(page, 'First Tier')).toHaveText('Passed')
	await expect(captionOf(page, 'Top Change')).toHaveText('0 of 3')

	// One known and one done, by hand: both can be reviewed.
	for (const [name, button] of [['Card History', 'Mark it known without the quiz']] as const) {
		await command(page, 'Open a skill to practise', name)
		await page.getByRole('dialog', { name }).getByRole('button', { name: button }).click()
	}
	await command(page, 'Review what has faded')
	await expect(review).toContainText('Card History')
	await shot(page, 'practice-review')
	await review.getByRole('button', { name: 'Start' }).click()
	await expect(session).toContainText('From memory')
	await page.keyboard.press('c')
	await expect(session).toContainText('Known.')
	await session.getByRole('button', { name: 'Finish' }).click()
	await session.getByRole('button', { name: 'Done' }).click()
	await command(page, 'Open the practice log')
	await expect(page.locator('.lb-prac-entries')).toContainText('from memory')
	await expect(page.locator('.lb-prac-entries')).toContainText('tier test, 3 of 3 skills held, passed')

	// A holiday, from the command menu and back from the page.
	await command(page, 'Start a holiday from practice')
	await command(page, 'Open Practice')
	await expect(page.locator('.lb-prac-paused')).toContainText('Nothing fades')
	await shot(page, 'practice-holiday')
	await page.getByRole('button', { name: 'I’m back' }).click()
	await expect(page.locator('.lb-prac-paused')).toHaveCount(0)
	await command(page, 'Change how passes count')
	await expect(page.getByRole('group', { name: 'Holidays' })).toBeVisible()
	await shot(page, 'practice-settings')
})

/** Double-clicks a node of the tree by where it is, as the canvas takes the pointer over it. */
async function openByDoubleClick(page: Page, name: string | RegExp): Promise<void> {
	const node = page.locator('.lb-skillnode').filter({ hasText: name })
	await expect(node).toBeVisible()
	await page.waitForTimeout(800)
	const box = (await node.boundingBox())!
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
	// As a hand would: the canvas learns from a move that the ⌘ of ⌘K is up again.
	await page.mouse.move(x, y)
	await page.waitForTimeout(300)
	await page.mouse.dblclick(x, y)
}

test('a double-click opens a skill beside the board, and what a branch holds', async ({ page }) => {
	await boardWithCards(page)
	await openByDoubleClick(page, "Mechanic's Grip")
	const skill = page.getByRole('dialog', { name: "Mechanic's Grip" })
	await expect(skill).toContainText('In front of a mirror, ten tries with no flash')
	await expect(page.locator('.lb-skill-editor')).toHaveCount(0)
	await skill.getByRole('button', { name: 'Describe it' }).click()
	await skill.getByRole('textbox', { name: 'What it is' }).fill('How the deck sits in the left hand.')
	await skill.getByRole('button', { name: 'Save' }).click()
	await expect(skill).toContainText('How the deck sits in the left hand.')
	await shot(page, 'practice-opened')

	// The middle has nothing to tick by hand: it says what grows from it instead.
	await page.keyboard.press('Escape')
	await openByDoubleClick(page, 'First Show')
	await expect(page.getByRole('dialog', { name: 'First Show' })).toBeVisible()
	await openByDoubleClick(page, /^Cards/)
	const middle = page.getByRole('dialog', { name: 'Cards', exact: true })
	await expect(middle).toContainText('0 of 3 skills unlocked')
	await expect(middle.locator('.lb-prac-branch')).toContainText("Mechanic's Grip")
	await expect(middle).not.toContainText('What counts as clean')
	await expect(page.locator('.lb-window')).toHaveCount(1)
	await shot(page, 'practice-branch')
	await middle.getByRole('button', { name: 'Practise Cards' }).click()
	await expect(middle.getByRole('button', { name: 'Practise Cards' })).toHaveCount(0)
})

test('a node keeps its shape while it is edited', async ({ page }) => {
	await boardWithCards(page)
	const node = page.locator('.lb-skillnode').filter({ hasText: "Mechanic's Grip" })
	await expect(node).toBeVisible()
	await page.waitForTimeout(800)
	const before = (await node.boundingBox())!
	await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2, { button: 'right' })
	await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
	await expect(page.locator('.lb-skill-editor')).toBeVisible()
	await shot(page, 'node-editing')
	const after = (await node.boundingBox())!
	expect(after.height).toBeCloseTo(before.height, 0)
	expect(after.width).toBeCloseTo(before.width, 0)

	// With Practice off there is no window to open, so a double-click edits.
	const board = boardUrl(page)
	await page.goto('/#/settings/extensions/lifeboard.practice')
	await page.getByLabel('Enable Practice').uncheck()
	await page.goto(board)
	await openByDoubleClick(page, "Mechanic's Grip")
	await expect(page.locator('.lb-skill-editor')).toBeVisible()
	await expect(page.locator('.lb-window')).toHaveCount(0)
})

test('a tree can start in the middle, with what was learnt before set and taken back', async ({ page }) => {
	await boardWithCards(page, TIERED)
	const board = boardUrl(page)
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()

	await command(page, 'Set what you already know')
	const closed = page.locator('.lb-prac-area__head[aria-expanded="false"]')
	await expect(closed.first()).toBeVisible()
	while (await closed.count()) await closed.first().click()
	await pick(page.getByRole('combobox', { name: 'Swing Cut, learnt before' }), 'Solid')
	await pick(page.getByRole('combobox', { name: 'Charlier Cut, learnt before' }), '2 passes')
	await pick(page.getByRole('combobox', { name: 'Card History, learnt before' }), 'Known')
	const row = (name: string) => page.locator('.lb-prac-row').filter({ hasText: name })
	await expect(row('Swing Cut')).toContainText('Solid')
	await expect(row('Charlier Cut')).toContainText('2 of 3')
	await shot(page, 'before-list')

	// A tier test it names as passed opens what comes after. One click more unlocks the rest of the tier.
	await command(page, 'Open a skill to practise', 'First Tier')
	const tier = page.getByRole('dialog', { name: 'First Tier' })
	await pick(tier.getByRole('combobox', { name: 'First Tier, learnt before' }), 'Passed')
	await expect(tier.getByRole('heading', { name: 'Tier test passed' })).toBeVisible()
	await tier.getByRole('button', { name: 'Unlock the 2 skills it builds on' }).click()
	await shot(page, 'before-tier')
	await tier.getByRole('button', { name: 'Close' }).click()

	await page.goto(board)
	await expect(captionOf(page, 'Swing Cut')).toHaveText('Solid')
	await expect(captionOf(page, 'Overhand Shuffle')).toHaveText('Unlocked')
	await expect(captionOf(page, 'First Tier')).toHaveText('Passed')
	await expect(captionOf(page, 'Top Change')).toHaveText('0 of 3')
	await shot(page, 'before-board')

	// It is one entry of the log, and goes with it.
	await command(page, 'Open the practice log')
	const entry = page.locator('.lb-prac-entry')
	await expect(entry).toHaveCount(1)
	await expect(entry).toContainText('Learnt before')
	await expect(entry).toContainText('Swing Cut solid')
	await shot(page, 'before-log')
	await entry.getByRole('button', { name: 'Edit this entry' }).click()
	await shot(page, 'before-edit')
	await page.getByRole('button', { name: 'Delete entry' }).click()
	await page.goto(board)
	await expect(captionOf(page, 'Swing Cut')).toHaveText('0 of 3')
})
