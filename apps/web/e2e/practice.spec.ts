import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo, pick } from './helpers'

/**
 * Practice (packages/practice): a tree chosen, a routine from its syllabus practised until a skill ranks up,
 * what that does to the log and to the tree on a board, a locked skill practised open, an assessment, and a
 * session that outlives its page.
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
exercises:
  - id: mirror
    name: Mirror check
    skill: grip
    do: Hold the deck in front of a mirror and turn it over ten times.
    show: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", from: "0:10", to: "0:25", title: The grip }
    results: { missed: A card falls, got: No card falls, clean: No finger shows, effortless: The same while you talk }
modules:
  - { id: first, title: First Grips, about: How the deck sits in the hand., skills: [grip, break], routine: [ { revise: 2, minutes: 3 }, { exercise: mirror, sets: 5, minutes: 8 } ] }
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

test('a routine is practised until a skill ranks up, the log keeps it, and the tree on the board shows it', async ({ page }) => {
	await boardWithCards(page)
	const board = boardUrl(page)

	await command(page, 'Open Practice')
	await expect(page.getByRole('heading', { name: 'Choose a Tree to Practise' })).toBeVisible()
	await page.locator('.lb-prac-choose__tree').click()
	await page.getByRole('combobox', { name: 'Add a skill to work on' }).fill('grip')
	await page.keyboard.press('Enter')
	await expect(page.locator('.lb-prac-today')).toContainText("Mechanic's Grip")
	await shot(page, 'practice-today')

	// The syllabus's own routine is suggested. It can be changed, and saved as yours.
	await page.getByRole('button', { name: 'Practise', exact: true }).click()
	const plan = page.getByRole('dialog', { name: 'Practise' })
	await plan.getByRole('button', { name: /^First Grips/ }).click()
	await expect(plan.locator('.lb-prac-steps li').first()).toContainText('Nothing to revise yet')
	await expect(plan.locator('.lb-prac-steps li').last()).toContainText('Mirror check')
	await shot(page, 'practice-plan')
	await plan.getByRole('button', { name: 'Save to your routines' }).click()
	await plan.getByRole('textbox', { name: 'Name of the routine' }).fill('Evening')
	await page.keyboard.press('Enter')
	await expect(plan.getByRole('button', { name: /^Evening/ })).toHaveAttribute('aria-pressed', 'true')
	await plan.getByRole('button', { name: 'Start', exact: true }).click()

	const running = page.locator('.lb-window')
	await expect(running).toContainText('Hold the deck in front of a mirror')
	await expect(running.getByRole('button', { name: /^Clean/ })).toContainText('No finger shows')
	await running.getByRole('button', { name: /^Clean/ }).click()
	await expect(running.locator('.lb-prac-dock__xp')).toHaveText('10 XP')
	await expect(running.locator('.lb-prac-dock')).toContainText('40 XP to Bronze')
	await shot(page, 'practice-set')
	for (const xp of [20, 30, 40]) {
		await page.keyboard.press('3')
		await expect(running.locator('.lb-prac-dock__xp')).toHaveText(`${xp} XP`)
	}
	// Taken back, it is as if it never was.
	await page.keyboard.press('Backspace')
	await expect(running.locator('.lb-prac-dock__xp')).toHaveText('30 XP')
	await page.keyboard.press('3')
	await expect(running.locator('.lb-prac-dock__xp')).toHaveText('40 XP')
	await page.keyboard.press('3')
	const up = running.getByRole('dialog', { name: "Mechanic's Grip is Bronze" })
	await expect(up).toBeVisible()
	await page.waitForTimeout(700)
	await shot(page, 'practice-rank-up')
	await up.getByRole('button', { name: 'Go on' }).click()
	await expect(running).toContainText('5 of 5 sets')
	await shot(page, 'practice-bronze')

	// Minimised, it stays while you go elsewhere, and a reload leaves it waiting on its bar.
	await running.getByRole('button', { name: 'Minimise' }).click()
	await expect(page.locator('.lb-window-bar')).toContainText('Practising')
	await page.goto(board)
	await expect(captionOf(page, "Mechanic's Grip")).toHaveText('Bronze')
	await expect(captionOf(page, 'Little-Finger Break')).not.toHaveText('Locked')
	await shot(page, 'practice-board')
	await page.reload()
	await page.locator('.lb-window-bar__open').click()
	await expect(running.getByRole('button', { name: 'Go on' })).toBeVisible()
	await running.getByRole('button', { name: 'Finish' }).click()
	await expect(running).toContainText('+50 XP')
	await expect(running).toContainText('Now in Reach')
	await expect(running.locator('.lb-prac-areabar')).toContainText('Novice')
	await page.waitForTimeout(700)
	await shot(page, 'practice-summary')
	await running.getByRole('button', { name: 'Done' }).click()
	await expect(page.locator('.lb-window')).toHaveCount(0)

	// Corrected in the log, the skill follows.
	await command(page, 'Open the practice log')
	await expect(page.locator('.lb-prac-entry')).toContainText('Clean × 5, +50 XP')
	await shot(page, 'practice-log')
	await page.getByRole('button', { name: 'Edit this entry' }).click()
	await pick(page.getByRole('combobox', { name: 'How it went' }).first(), 'Got it')
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(page.locator('.lb-prac-entry')).toContainText('Clean × 4, Got it, +46 XP')
	await page.goto(board)
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('Locked')
})

test('a locked skill can be practised open, and its window keeps its notes', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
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

	await skill.getByRole('button', { name: 'Start practice' }).click()
	const session = page.locator('.lb-window--wide')
	await expect(session).toContainText('0 of 3 sets')
	// The keys are the window's and not the board's behind it, where Backspace would delete the skill.
	await page.keyboard.press('4')
	await expect(session).toContainText('1 of 3 sets')
	await page.keyboard.press('Backspace')
	await expect(session).toContainText('0 of 3 sets')
	for (let i = 0; i < 4; i++) await page.keyboard.press('4')
	await session.getByRole('button', { name: 'Go on' }).click()
	await session.getByRole('button', { name: 'Finish' }).click()
	await session.getByRole('button', { name: 'Done' }).click()
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('Bronze')
	await expect(skill).toContainText('94 XP to Silver')
	await expect(skill).toContainText('Effortless 14')
	await shot(page, 'practice-skill')

	// It is all still there after a reload, saved on this device.
	await page.reload()
	await expect(captionOf(page, 'Little-Finger Break')).toHaveText('Bronze')
	await command(page, 'Open a skill to practise', 'First Show')
	const show = page.getByRole('dialog', { name: 'First Show' })
	// Asks for people, so it is ticked by hand and earns no XP.
	await expect(show).toContainText('Something to Show People')
})

test('free practice is logged with the skills used, or a note alone', async ({ page }) => {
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

test('a review is put together when asked for, and an area is assessed after a long time away', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await page.clock.install({ time: new Date('2026-03-01T10:00') })
	await boardWithCards(page, TIERED)
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()

	// Nothing is Bronze yet, so there is nothing to review, and nothing says there should be.
	await page.getByRole('button', { name: 'Review', exact: true }).click()
	const review = page.getByRole('dialog', { name: 'Review' })
	await expect(review).toContainText('Skills come here from Bronze on')
	await review.getByRole('button', { name: 'Close' }).click()

	await command(page, 'Set what you already know')
	const closed = page.locator('.lb-prac-area__head[aria-expanded="false"]')
	await expect(closed.first()).toBeVisible()
	while (await closed.count()) await closed.first().click()
	await pick(page.getByRole('combobox', { name: 'Swing Cut, learnt before' }), 'Diamond')
	await command(page, 'Open a skill to practise', 'Card History')
	const facts = page.getByRole('dialog', { name: 'Card History' })
	await facts.getByRole('button', { name: 'Mark it known without the quiz' }).click()
	await facts.getByRole('button', { name: 'Close' }).click()

	await command(page, 'Review what you left longest')
	await expect(review).toContainText('Card History')
	await shot(page, 'practice-review')
	await review.getByRole('button', { name: 'Close' }).click()

	// Three months later its area is offered, and the assessment suggests. Accepted, the skill moves.
	await page.clock.setFixedTime(new Date('2026-06-01T10:00'))
	await page.goto('/#/practice')
	await page.reload()
	const offer = page.locator('.lb-prac-offer')
	await expect(offer).toContainText('Find Out What Is Left')
	await shot(page, 'practice-offer')
	await offer.getByRole('button', { name: 'Assess' }).click()
	const session = page.locator('.lb-window--wide')
	await expect(session).toContainText('One set, no warm-up')
	await page.keyboard.press('1')
	await session.getByRole('button', { name: 'See the result' }).click()
	await expect(session).toContainText('You still hold Bronze here')
	await session.getByRole('button', { name: 'Go to Bronze' }).click()
	await shot(page, 'practice-assessed')
	await session.getByRole('button', { name: 'Done' }).click()
	await command(page, 'Open a skill to practise', 'Swing Cut')
	await expect(page.getByRole('dialog', { name: 'Swing Cut' })).toContainText('3 times the XP')
	await page.getByRole('dialog', { name: 'Swing Cut' }).getByRole('button', { name: 'Close' }).click()
	await command(page, 'Open the practice log')
	await expect(page.locator('.lb-prac-entries')).toContainText('moved to Bronze')

	// A holiday, from the command menu and back from the page.
	await command(page, 'Start a holiday from practice')
	await command(page, 'Open Practice')
	await expect(page.locator('.lb-prac-paused')).toContainText('Nothing fades')
	await shot(page, 'practice-holiday')
	await page.getByRole('button', { name: 'I’m back' }).click()
	await expect(page.locator('.lb-prac-paused')).toHaveCount(0)

	// A number changed scores the log again, and says what that would move before it is saved.
	await command(page, 'Change how XP counts')
	await expect(page.getByRole('group', { name: 'Holidays' })).toBeVisible()
	const advanced = page.getByRole('group', { name: 'Advanced' })
	await advanced.getByText('Ranks', { exact: true }).click()
	await advanced.getByRole('spinbutton', { name: 'Silver' }).fill('51')
	await advanced.getByRole('spinbutton', { name: 'Bronze' }).fill('20')
	await page.keyboard.press('Enter')
	await expect(advanced).toContainText('No skill changes rank')
	await shot(page, 'practice-settings')
	await advanced.getByRole('button', { name: 'Save the numbers' }).click()
	await expect(advanced.getByRole('button', { name: 'Use the usual numbers' })).toBeVisible()
})

/** Clicks a node of the tree by where it is, as the canvas takes the pointer over it. */
async function clickNode(page: Page, name: string | RegExp, clicks: 1 | 2 = 1): Promise<void> {
	const node = page.locator('.lb-skillnode').filter({ hasText: name })
	await expect(node).toBeVisible()
	await page.waitForTimeout(800)
	const box = (await node.boundingBox())!
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
	// As a hand would: the canvas learns from a move that the ⌘ of ⌘K is up again.
	await page.mouse.move(x, y)
	await page.waitForTimeout(300)
	await page.mouse.click(x, y)
	if (clicks === 1) return
	// Slow enough for what the first click opened to be there.
	await page.waitForTimeout(200)
	await page.mouse.down({ clickCount: 2 })
	await page.mouse.up({ clickCount: 2 })
}

test('a click opens a skill beside the board, and what a branch holds', async ({ page }) => {
	await boardWithCards(page)
	await clickNode(page, "Mechanic's Grip")
	const skill = page.getByRole('dialog', { name: "Mechanic's Grip" })
	await expect(skill).toContainText('In front of a mirror, ten tries with no flash')
	await expect(page.locator('.lb-skill-editor')).toHaveCount(0)
	// The cursor says it opens, and selected it shows its own outline: no square around it, nothing to pull at.
	const cursor = () => page.evaluate(() => (window as unknown as { editor: { getInstanceState(): { cursor: { type: string } } } }).editor.getInstanceState().cursor.type)
	expect(await cursor()).toBe('pointer')
	await expect(page.locator('.tl-selection__fg__outline')).toHaveCount(0)
	await expect(page.locator('.tl-corner-handle:visible')).toHaveCount(0)
	await page.mouse.move(300, 650)
	await expect.poll(cursor).toBe('default')
	await skill.getByRole('button', { name: 'Describe it' }).click()
	await skill.getByRole('textbox', { name: 'What it is' }).fill('How the deck sits in the left hand.')
	await skill.getByRole('button', { name: 'Save' }).click()
	await expect(skill).toContainText('How the deck sits in the left hand.')
	await shot(page, 'practice-opened')
	// A panel as tall as the agent's, with the corner buttons moved beside it and not under it.
	const panel = page.locator('.lb-window--side')
	const button = page.getByRole('button', { name: 'Open agent panel' })
	await expect.poll(async () => (await button.boundingBox())!.x + (await button.boundingBox())!.width).toBeLessThanOrEqual((await panel.boundingBox())!.x)
	expect((await panel.boundingBox())!.y).toBe((await button.boundingBox())!.y)
	await button.click()
	const agent = page.locator('.lb-agent-panel')
	await expect.poll(async () => (await panel.boundingBox())!.x + (await panel.boundingBox())!.width).toBeLessThanOrEqual((await agent.boundingBox())!.x)
	await page.waitForTimeout(400)
	await shot(page, 'practice-beside-agent')
	await page.getByRole('button', { name: 'Close agent panel' }).click()

	// Closed and clicked again while the node is still selected, it opens again.
	await skill.getByRole('button', { name: /^Close/ }).click()
	await expect(skill).toBeHidden()
	await clickNode(page, "Mechanic's Grip")
	await expect(skill).toBeVisible()

	// With Shift held a click is about the selection.
	await page.keyboard.press('Escape')
	await page.keyboard.down('Shift')
	await clickNode(page, 'First Show')
	await page.keyboard.up('Shift')
	await expect(page.locator('.lb-window')).toHaveCount(0)

	// A double-click opens the menu a right-click does, for the node under it. Its first click opened the skill.
	await clickNode(page, 'Little-Finger Break', 2)
	const menu = page.getByRole('menu')
	// By its class: an open menu hides everything else from roles.
	const beside = page.locator('.lb-window')
	const moveBoard = (by: number) =>
		page.evaluate((by) => {
			type E = { getCamera(): { x: number; y: number; z: number }; setCamera(c: object): void; getZoomLevel(): number }
			const { editor } = window as unknown as { editor: E }
			const camera = editor.getCamera()
			editor.setCamera({ ...camera, x: camera.x + by / editor.getZoomLevel() })
		}, by)
	await expect(menu.getByRole('menuitem', { name: 'Open skill' })).toBeVisible()
	await expect(beside).toContainText('Little-Finger Break')
	await page.waitForTimeout(600)
	await expect(menu).toBeVisible()
	await expect(page.locator('.lb-skill-editor')).toHaveCount(0)
	await shot(page, 'practice-node-menu')
	await page.keyboard.press('Escape')
	await expect(menu).toBeHidden()

	// On a node the panel opens over, the second click still reaches the node, and the menu opens clear of the panel.
	await page.keyboard.press('Escape')
	await expect(beside).toHaveCount(0)
	await moveBoard(440)
	await clickNode(page, "Mechanic's Grip", 2)
	await expect(menu).toBeVisible()
	await expect(beside).toContainText("Mechanic's Grip")
	await shot(page, 'practice-node-menu-beside')
	const [menuBox, skillBox] = [(await menu.boundingBox())!, (await beside.boundingBox())!]
	expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(skillBox.x)
	// Edit takes the keys, not the window.
	await menu.getByRole('menuitem', { name: 'Edit', exact: true }).click()
	const editor = page.locator('.lb-skill-editor')
	await expect(editor).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(editor).toHaveCount(0)
	await expect(skill).toBeVisible()

	await moveBoard(-440)
	// The middle has nothing to tick by hand: it says what grows from it instead.
	await clickNode(page, 'First Show')
	await expect(page.getByRole('dialog', { name: 'First Show' })).toBeVisible()
	await clickNode(page, /^Cards/)
	const middle = page.getByRole('dialog', { name: 'Cards', exact: true })
	await expect(middle).toContainText('0 of 3 skills unlocked')
	await expect(middle.locator('.lb-prac-branch')).toContainText("Mechanic's Grip")
	await expect(middle).not.toContainText('What It Asks For')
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

	// With Practice off there is no window to open, and the menu is still there.
	const board = boardUrl(page)
	await page.goto('/#/settings/extensions/lifeboard.practice')
	await page.getByLabel('Enable Practice').uncheck()
	await page.goto(board)
	await clickNode(page, "Mechanic's Grip", 2)
	await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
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
	await pick(page.getByRole('combobox', { name: 'Swing Cut, learnt before' }), 'Gold')
	await pick(page.getByRole('combobox', { name: 'Charlier Cut, learnt before' }), 'Bronze')
	await pick(page.getByRole('combobox', { name: 'Card History, learnt before' }), 'Known')
	const row = (name: string) => page.locator('.lb-prac-row').filter({ hasText: name })
	await expect(row('Swing Cut')).toContainText('Gold, 400 XP')
	await expect(row('Charlier Cut')).toContainText('Bronze')
	await shot(page, 'before-list')

	// A keystone is a skill like any other, and one click more opens the rest it builds on.
	await command(page, 'Open a skill to practise', 'First Tier')
	const tier = page.getByRole('dialog', { name: 'First Tier' })
	await pick(tier.getByRole('combobox', { name: 'First Tier, learnt before' }), 'Done')
	await tier.getByRole('button', { name: 'Unlock the skill it builds on' }).click()
	await shot(page, 'before-tier')
	await tier.getByRole('button', { name: 'Close' }).click()

	await page.goto(board)
	await expect(captionOf(page, 'Swing Cut')).toHaveText('Gold')
	await expect(captionOf(page, 'Overhand Shuffle')).toHaveText('Bronze')
	await expect(captionOf(page, 'First Tier')).toHaveText('Done')
	await expect(captionOf(page, 'Top Change')).not.toHaveText('Locked')
	await shot(page, 'before-board')

	// It is one entry of the log, and goes with it.
	await command(page, 'Open the practice log')
	const entry = page.locator('.lb-prac-entry')
	await expect(entry).toHaveCount(1)
	await expect(entry).toContainText('Learnt before')
	await expect(entry).toContainText('Swing Cut gold')
	await shot(page, 'before-log')
	await entry.getByRole('button', { name: 'Edit this entry' }).click()
	await shot(page, 'before-edit')
	await page.getByRole('button', { name: 'Delete entry' }).click()
	await page.goto(board)
	await expect(captionOf(page, 'Swing Cut')).toHaveText('')
})

const COUNTED = `goal: gym
name: Gym
tracks:
  - { id: basics, name: Gym, items: [ { id: hang, title: The hang, tags: [pull] } ] }
tree:
  id: gym
  name: Gym
  nodes:
    - { id: root, name: Gym, kind: root }
    - { id: pull, name: Weighted Pull-up, requires: [ { node: [root] }, { manual: "Six with no swing" } ] }
    - { id: dip, name: Ring Dip, requires: [ { node: [root] }, { manual: "Ten below the elbow" } ] }
exercises:
  - { id: pull-up, name: Heavy pull-up, skill: pull, do: "From a dead hang to the chin over the bar.", count: 6 reps, values: [weight kg] }
  - { id: ring-dip, name: Ring dip, skill: dip, do: "Down until the shoulder is below the elbow.", count: 10 reps }
modules:
  - { id: day, title: Pull Day, skills: [pull, dip], routine: [ { exercise: pull-up, minutes: 15, plan: ["warmup 6", "6 weight=10 + 10", "max weight=5 + 10"], with: [ring-dip], rest: 90 }, { exercise: ring-dip, sets: 2, minutes: 6 } ] }
`

test('sets are planned, counted one by one, rep by rep or in a list, and free practice counts too', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Gym board')
	await openBoard(page, 'Gym board')
	await page.evaluate((text) => navigator.clipboard.writeText(text), COUNTED)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Gym')
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()
	await page.getByRole('combobox', { name: 'Add a skill to work on' }).fill('pull')
	await page.keyboard.press('Enter')

	// The routine the syllabus plans, with every set of it open to change.
	await page.getByRole('button', { name: 'Practise', exact: true }).click()
	const plan = page.getByRole('dialog', { name: 'Practise' })
	await plan.getByRole('button', { name: /^Pull Day/ }).click()
	const first = plan.locator('.lb-prac-steps li').first()
	await expect(first).toContainText('Weighted Pull-Up and Ring Dip')
	await expect(first).toContainText('3 rounds')
	await first.getByRole('button', { name: 'Edit sets' }).click()
	await expect(first.locator('tbody tr')).toHaveCount(3)
	await expect(first.getByRole('textbox', { name: 'reps of set 2' }).first()).toHaveValue('6')
	await shot(page, 'practice-editor')
	await first.getByRole('button', { name: 'Leave out set 1' }).click()
	await expect(first).toContainText('2 rounds')
	await pick(first.getByRole('combobox', { name: 'Kind of set 2' }), 'Normal')
	await first.getByRole('button', { name: 'Close' }).click()
	await plan.getByRole('button', { name: 'Start', exact: true }).click()

	// Round by round: the pull-up with its weight, then the dips.
	const running = page.locator('.lb-window')
	const now = running.getByRole('region', { name: 'The set you are on' })
	await expect(now.getByRole('textbox', { name: 'weight' })).toHaveValue('10')
	await shot(page, 'practice-circuit')
	await now.getByRole('button', { name: 'Log set' }).click()
	await expect(running.locator('.lb-prac-circuit')).toContainText('6 at 10 kg')
	await expect(now).toContainText('Ring dip')
	await now.getByRole('textbox', { name: 'good reps' }).fill('8')
	await now.getByRole('button', { name: 'Log set' }).click()
	await expect(running.getByRole('timer', { name: 'Rest' })).toBeVisible()
	await expect(running.locator('.lb-prac-circuit')).toContainText('8 of 10')
	await shot(page, 'practice-rest')
	await running.getByRole('button', { name: 'Skip' }).click()

	// The dips alone, each rep as it happens.
	await running.getByRole('button', { name: 'Next exercise' }).click()
	await now.getByRole('radio', { name: 'Each rep' }).or(now.getByRole('button', { name: 'Each rep' })).click()
	const rep = now.getByRole('group', { name: 'How did that rep go?' })
	await expect(rep.getByRole('button')).toHaveText([/^Missed/, /^Got it/, /^Clean/, /^Effortless/])
	for (const went of [/^Clean/, /^Got it/, /^Missed/]) await rep.getByRole('button', { name: went }).click()
	await page.keyboard.press('4')
	await expect(now.getByRole('img', { name: '1 missed, 1 got it, 1 clean, 1 effortless' })).toBeVisible()
	await shot(page, 'practice-reps')
	await page.setViewportSize({ width: 390, height: 844 })
	await shot(page, 'practice-reps-phone')
	await page.setViewportSize({ width: 1280, height: 720 })
	await now.getByRole('button', { name: 'Undo rep' }).click()
	await expect(now.getByRole('img', { name: '1 missed, 1 got it, 1 clean', exact: true })).toBeVisible()
	await now.getByRole('button', { name: 'End set here' }).click()
	// Corrected by how many went each way.
	await running.getByRole('button', { name: /2 of 3/ }).click()
	await now.getByRole('button', { name: 'More Clean reps' }).click()
	await shot(page, 'practice-reps-correct')
	await now.getByRole('button', { name: 'Save' }).click()
	await expect(running.getByRole('button', { name: /3 of 4/ })).toBeVisible()

	// All of it at once.
	await running.getByRole('radio', { name: 'Whole list' }).or(running.getByRole('button', { name: 'Whole list' })).click()
	await expect(running.locator('.lb-prac-list section')).toHaveCount(2)
	await running.locator('.lb-prac-list section').last().getByRole('button', { name: 'Set 2 done' }).click()
	await shot(page, 'practice-list')
	await page.setViewportSize({ width: 390, height: 844 })
	await shot(page, 'practice-list-phone')
	await running.getByRole('radio', { name: 'One at a time' }).or(running.getByRole('button', { name: 'One at a time' })).click()
	await shot(page, 'practice-one-phone')
	await page.setViewportSize({ width: 1280, height: 720 })
	await running.getByRole('button', { name: 'End session' }).or(running.getByRole('button', { name: 'Finish' })).first().click()
	await expect(running).toContainText('60 kg lifted in all')
	await shot(page, 'practice-counted-summary')
	await running.getByRole('button', { name: 'Done' }).click()

	// Free practice counts by the same four answers.
	await page.getByRole('button', { name: 'Free practice' }).click()
	const free = page.getByRole('dialog', { name: 'Free practice' })
	await free.getByRole('combobox', { name: 'Count the reps of a skill' }).fill('ring')
	await page.keyboard.press('Enter')
	const went = free.getByRole('group', { name: 'How did that rep go?' })
	for (const answer of [/^Clean/, /^Got it/, /^Missed/]) await went.getByRole('button', { name: answer }).click()
	await expect(free).toContainText('This set: 1 missed, 1 got it, 1 clean')
	await free.getByRole('button', { name: 'Close the set' }).click()
	await went.getByRole('button', { name: /^Effortless/ }).click()
	await expect(free.locator('.lb-prac-form__count')).toHaveCount(2)
	await shot(page, 'practice-free-count')
	await free.getByRole('button', { name: 'Stop and log' }).click()
	await command(page, 'Open the practice log')
	await expect(page.locator('.lb-prac-entry').first()).toContainText('2 of 3 (1 got it, 1 clean)')
	await shot(page, 'practice-counted-log')
	const session = page.locator('.lb-prac-entry').last()
	await expect(session).toContainText('6 reps at 10 kg')
	await session.getByRole('button', { name: 'Edit' }).first().click()
	await expect(page.getByRole('textbox', { name: 'weight' })).toHaveValue('10')
	await shot(page, 'practice-counted-edit')
	await page.getByRole('textbox', { name: 'weight' }).fill('12.5')
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(session).toContainText('6 reps at 12.5 kg')
})
