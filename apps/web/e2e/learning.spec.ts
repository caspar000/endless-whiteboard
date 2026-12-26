import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, showSidebar, skipFirstRunDemo } from './helpers'

/**
 * Learning beside a board (`Extension.panels`, app/BoardSidePanel.tsx): Practice, the Library and Flashcards
 * for the trees on that board alone, taking turns with the agent; and their pages under one row of the
 * sidebar.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const CARDS = `goal: cards
name: Cards
tracks:
  - id: basics
    name: Cards
    items:
      - { id: grip, title: "The grip (Card College 1, ch. 1, p. 4)", medium: book, tags: [grip] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: grip, name: Mechanic's Grip, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: size, name: Card Size, kind: theory, requires: [ { node: [root] }, { manual: Explain why poker size } ] }
`
const DRAWING = `goal: drawing
name: Drawing
tracks:
  - id: basics
    name: Drawing
    items:
      - { id: line, title: "Straight lines (Fun with a Pencil, p. 12)", medium: book, tags: [line] }
tree:
  id: drawing
  name: Drawing
  nodes:
    - { id: root, name: Drawing, kind: root }
    - { id: line, name: Straight Line, requires: [ { node: [root] }, { manual: Ten clean } ] }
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

const shot = async (page: Page, name: string) => {
	if (!process.env.LB_SHOTS) return
	await page.waitForTimeout(400)
	await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}

/** A board with one tree on it, made from its syllabus; gives its address. */
async function boardWith(page: Page, name: string, yaml: string): Promise<string> {
	await createBoard(page, `${name} board`)
	await openBoard(page, `${name} board`)
	await page.evaluate((text) => navigator.clipboard.writeText(text), yaml)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', name)
	await command(page, 'Show a skill tree on this board', name)
	await expect(page.getByRole('button', { name: 'Open Learning panel' })).toBeVisible()
	return page.url()
}

test('a board’s Learning panel has that board’s skills, sources and cards, and the pages have everyone’s', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	const cards = await boardWith(page, 'Cards', CARDS)
	await page.goto('/#/')
	const drawing = await boardWith(page, 'Drawing', DRAWING)

	// Opened from its button, on a tree nobody practises yet: only this board's is offered.
	const panel = page.getByRole('complementary', { name: 'Learning' })
	const open = page.getByRole('button', { name: 'Open Learning panel' })
	await open.click()
	await expect(panel.locator('.lb-prac-choose__tree')).toHaveCount(1)
	await panel.locator('.lb-prac-choose__tree').filter({ hasText: 'Drawing' }).click()
	await panel.getByRole('combobox', { name: 'Add a skill to work on' }).fill('line')
	await page.keyboard.press('Enter')
	await expect(panel.locator('.lb-prac-today')).toContainText('Straight Line')
	await panel.getByRole('combobox', { name: 'Add a skill to the queue' }).fill('grip')
	await expect(panel).toContainText('No skill by that name')
	await panel.getByRole('combobox', { name: 'Add a skill to the queue' }).fill('')

	// It stays open on the next board, with that board's.
	await page.goto(cards)
	await expect(panel.locator('.lb-prac-choose__tree')).toHaveCount(1)
	await panel.locator('.lb-prac-choose__tree').filter({ hasText: 'Cards' }).click()
	await expect(panel.locator('.lb-prac-today')).not.toContainText('Straight Line')
	await shot(page, 'learning-practice')

	// A session is made of this board's skills, until it is asked for more.
	await panel.getByRole('button', { name: 'Practise', exact: true }).click()
	const session = page.getByRole('dialog', { name: 'Practise' })
	await expect(session.locator('.lb-prac-steps')).toContainText("Mechanic's Grip")
	await expect(session.locator('.lb-prac-steps')).not.toContainText('Straight Line')
	await expect(session.getByRole('combobox', { name: 'Which skills' })).toContainText('Only Cards board')
	await shot(page, 'learning-session')
	await session.getByRole('combobox', { name: 'Which skills' }).selectOption('Drawing')
	await expect(session.locator('.lb-prac-steps')).toContainText('Straight Line')
	await page.keyboard.press('Escape')

	// The Library: what is cited for these skills, and what is added here belongs here.
	await panel.getByRole('button', { name: 'Library' }).click()
	await expect(panel).toContainText('Card College 1')
	await expect(panel).not.toContainText('Fun with a Pencil')
	await shot(page, 'learning-library')
	await panel.getByRole('button', { name: 'Paper book' }).click()
	await panel.getByRole('textbox', { name: 'Title of the book' }).fill('Expert Card Technique')
	await page.keyboard.press('Enter')
	await expect(panel).toContainText('Teaches 0 skills on this board')
	await expect(panel.getByRole('button', { name: 'Take it off this board' })).toBeVisible()
	await shot(page, 'learning-source')
	await panel.getByRole('button', { name: 'All sources' }).click()
	await expect(panel.locator('.lb-lib-source')).toHaveCount(1)

	// Flashcards, for these skills.
	await panel.getByRole('button', { name: 'Flashcards' }).click()
	await expect(panel).toContainText('No flashcards for this board’s skills yet')
	await panel.getByRole('button', { name: 'Write a card' }).click()
	await panel.getByRole('combobox', { name: 'Cards for another skill' }).fill('size')
	await page.keyboard.press('Enter')
	await panel.getByLabel('Question').fill('Why poker size over bridge size?')
	await panel.getByLabel('Ideas a good answer covers, one on each line').fill('More surface to press against')
	await panel.getByRole('button', { name: 'Save card' }).click()
	await shot(page, 'learning-deck')
	await panel.getByRole('button', { name: 'Go through them' }).click()
	await expect(panel.getByRole('heading', { name: 'Why poker size' })).toBeVisible()
	await shot(page, 'learning-cards')

	// The agent opens over it, and closing that shows it again, on the same card.
	await page.getByRole('button', { name: 'Open agent panel' }).click()
	await expect(panel).toBeHidden()
	await page.getByRole('button', { name: 'Close agent panel' }).click()
	await expect(panel.getByRole('heading', { name: 'Why poker size' })).toBeVisible()

	// The other board has none of it, and can have the book too.
	await page.goto(drawing)
	await expect(panel).toContainText('No flashcards for this board’s skills yet')
	await panel.getByRole('button', { name: 'Library' }).click()
	await expect(panel.locator('.lb-lib-source')).toHaveCount(0)
	await panel.getByRole('combobox', { name: 'Put a source from your Library on this board' }).selectOption('Expert Card Technique')
	await expect(panel.locator('.lb-lib-source')).toHaveCount(1)
	await page.reload()
	await expect(panel.locator('.lb-lib-source')).toHaveCount(1)

	// Closed, its button has the focus. A board without a tree has no such button.
	await panel.getByRole('button', { name: 'Close Learning panel' }).click()
	await expect(panel).toBeHidden()
	await expect(open).toBeFocused()
	await shot(page, 'learning-closed')
	await page.keyboard.press('ControlOrMeta+Shift+l')
	await expect(panel).toBeVisible()
	await page.emulateMedia({ colorScheme: 'dark' })
	await shot(page, 'learning-dark')
	await page.emulateMedia({ colorScheme: 'light' })
	await page.keyboard.press('ControlOrMeta+Shift+l')
	await expect(panel).toBeHidden()

	// The pages of everything are one row in the sidebar, and one tab.
	const sidebar = page.getByRole('complementary', { name: 'Boards sidebar' })
	await showSidebar(page)
	await expect(sidebar.getByRole('button', { name: 'Flashcards' })).toHaveCount(0)
	await sidebar.getByRole('button', { name: 'Learning' }).click()
	const pages = page.getByRole('navigation', { name: 'Learning' })
	await shot(page, 'learning-page-practice')
	await pages.getByRole('button', { name: 'Library' }).click()
	await expect(page).toHaveURL(/#\/library$/)
	await page.locator('.lb-lib-source').filter({ hasText: 'Expert Card Technique' }).click()
	await expect(page.locator('.lb-lib-detail')).toContainText('Cards board')
	await expect(page.locator('.lb-lib-detail')).toContainText('Drawing board')
	await shot(page, 'learning-page-library')
	await pages.getByRole('button', { name: 'Flashcards' }).click()
	await expect(page.getByRole('heading', { name: 'Why poker size' })).toBeVisible()
	await shot(page, 'learning-page-cards')
	await expect(page.locator('.lb-tabs__label').filter({ hasText: /Practice|Library|Flashcards/ })).toHaveCount(1)
	await sidebar.getByRole('button', { name: 'All Boards' }).first().click()
	await sidebar.getByRole('button', { name: 'Learning' }).click()
	await expect(page).toHaveURL(/#\/flashcards$/)

	await page.goto('/#/')
	await createBoard(page, 'Plain board')
	await openBoard(page, 'Plain board')
	await expect(page.getByRole('button', { name: 'Open agent panel' })).toBeVisible()
	await expect(open).toHaveCount(0)
})

test('on a phone the panel is a card over the board, and a review opens over it', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await boardWith(page, 'Cards', CARDS)
	await page.setViewportSize({ width: 390, height: 844 })
	await shot(page, 'learning-phone-closed')
	await page.getByRole('button', { name: 'Open Learning panel' }).click()
	const panel = page.getByRole('complementary', { name: 'Learning' })
	await panel.locator('.lb-prac-choose__tree').click()
	await shot(page, 'learning-phone')
	await panel.getByRole('button', { name: 'Review' }).click()
	const review = page.getByRole('dialog', { name: 'Review' })
	await expect(review).toContainText('Skills come here once they are unlocked.')
	await review.getByRole('button', { name: 'Close' }).click()
	await expect(panel).toBeVisible()
	await page.getByRole('button', { name: 'Close Learning panel' }).click()
	await expect(panel).toBeHidden()
	await page.goto('/#/library')
	await shot(page, 'learning-phone-page')
})
