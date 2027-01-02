import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo } from './helpers'

/**
 * Flashcards (packages/recall): a theory skill read, quizzed on a later day and known on its tree, then its
 * cards on the page and in a review.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const CARDS = `goal: cards
name: Cards
tracks:
  - { id: basics, name: Cards, items: [ { id: size, title: "Card size (Card College 1, p. 10)", tags: [size] } ] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: size, name: Card Size, kind: theory, requires: [ { node: [root] }, { manual: Explain why poker size } ] }
    - { id: cut, name: Swing Cut, requires: [ { node: [size] }, { manual: Ten clean } ] }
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
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}

/** The same page on another day, without waiting for it. */
async function goToDay(page: Page, day: string): Promise<void> {
	await page.clock.setFixedTime(new Date(`${day}T10:00:00`))
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

async function writeCard(page: Page, q: string, ideas: string[]): Promise<void> {
	const form = page.getByRole('dialog', { name: 'New flashcard' })
	await form.getByLabel('Question').fill(q)
	await form.getByLabel('Ideas a good answer covers, one on each line').fill(ideas.join('\n'))
	await form.getByRole('button', { name: 'Save card' }).click()
	await expect(form).toBeHidden()
}

test('theory is read, quizzed a day later, known on its tree and kept with its cards', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-03-02T10:00:00'))
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Cards board')
	await openBoard(page, 'Cards board')
	await page.evaluate((text) => navigator.clipboard.writeText(text), CARDS)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Cards')
	await command(page, 'Show a skill tree on this board', 'Cards')
	const board = page.url()
	const caption = (name: string) => page.locator('.lb-skillnode').filter({ hasText: name }).locator('.lb-skillnode__caption')

	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()
	await command(page, 'Open a skill to practise', 'Card Size')
	const skill = page.getByRole('dialog', { name: 'Card Size' })
	await expect(skill).toContainText('Read what teaches it')
	await expect(skill.getByRole('button', { name: 'Card College 1, p. 10' }).first()).toBeVisible()

	// Its cards are the quiz, so there is none before the first card.
	await skill.getByRole('button', { name: 'Write one' }).click()
	await writeCard(page, 'Why poker size over bridge size?', ['More surface to press against', 'Larger faces, so they show better'])
	await skill.getByRole('button', { name: 'Add a card' }).click()
	await writeCard(page, 'Who prefers bridge size?', ['Players with small hands'])
	await expect(skill.getByText('Card College 1, p. 10–13').first()).toBeVisible()

	await skill.getByRole('button', { name: 'I have read it' }).click()
	await expect(skill).toContainText('It counts from tomorrow.')
	await shot(page, 'recall-steps')
	await goToDay(page, '2026-03-03')
	await expect(skill).toContainText('Read yesterday.')
	await skill.getByRole('button', { name: 'Take the quiz' }).click()

	const quiz = page.getByRole('dialog', { name: 'Quiz on Card Size' })
	await quiz.getByLabel('Your answer to: Why poker size').fill('A bigger surface to press on')
	await quiz.getByLabel('Your answer to: Who prefers').fill('Children')
	await quiz.getByRole('button', { name: 'Check answers' }).click()
	await expect(quiz).toContainText('Not a pass yet.')
	await shot(page, 'recall-quiz')
	// Children have small hands: the words don't match and the meaning does.
	await quiz.locator('li').filter({ hasText: 'Players with small hands' }).getByRole('button', { name: 'Missed' }).last().click()
	await expect(quiz).toContainText('This is a pass.')
	await quiz.getByRole('button', { name: 'Finish' }).click()
	await expect(quiz).toContainText('Card Size is known')
	await expect(quiz).toContainText('Swing Cut')
	await shot(page, 'recall-known')
	await quiz.getByRole('button', { name: 'Open the skill' }).click()
	await expect(skill).toContainText('Today: 2 of 2, passed.')
	await page.keyboard.press('Escape')

	await page.goto(board)
	await expect(caption('Card Size')).toHaveText('Known')
	await expect(caption('Swing Cut')).not.toHaveText('Locked')

	// On the page: written, checked, and graded with the keys.
	await command(page, 'Open Flashcards')
	await page.getByLabel('Your answer to').fill('More surface')
	await page.keyboard.press('ControlOrMeta+Enter')
	await expect(page.getByRole('group', { name: 'Your grade' })).toBeVisible()
	await shot(page, 'recall-card')
	await page.keyboard.press('3')
	await expect(page.getByRole('button', { name: 'Take back the last grade' })).toBeVisible()
	await page.getByRole('button', { name: 'Check' }).click()
	await page.keyboard.press('4')
	await expect(page.getByRole('heading', { name: 'That was the last card' })).toBeVisible()
	await page.getByRole('button', { name: 'All cards' }).click()
	await expect(page.locator('.lb-recall__cards > li')).toHaveCount(2)
	await shot(page, 'recall-all')
	await page.getByRole('button', { name: 'Delete card' }).first().click()
	await expect(page.locator('.lb-recall__cards > li')).toHaveCount(1)
	await page.getByRole('button', { name: 'Put it back' }).click()
	await expect(page.locator('.lb-recall__cards > li')).toHaveCount(2)

	// A review of it asks its cards.
	await command(page, 'Review what you left longest')
	await page.getByRole('dialog', { name: 'Review' }).getByRole('button', { name: 'Start', exact: true }).click()
	const session = page.getByRole('dialog', { name: 'Practising' })
	await session.getByRole('button', { name: 'Check' }).click()
	await shot(page, 'recall-review')
	await page.keyboard.press('3')
	await session.getByRole('button', { name: 'Check' }).click()
	await page.keyboard.press('3')
	await expect(session).toContainText('Known.')
	await session.getByRole('button', { name: 'Finish' }).click()

	await page.goto('/#/practice/log')
	await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
	await expect(page.locator('.lb-prac-log')).toContainText('quiz, 2 of 2, passed')
	await expect(page.locator('.lb-prac-log')).toContainText('from memory')
	await shot(page, 'recall-log')
})

test('a file of cards is counted, kept, and changed by the same file later', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Cards board')
	await openBoard(page, 'Cards board')
	await page.evaluate((text) => navigator.clipboard.writeText(text), CARDS)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Cards')

	const size = { skill: 'size', q: 'Why poker size over bridge size?', ideas: ['More surface to press against'], from: 'Card College 1, p. 10' }
	const file = (cards: object[]) => ({ name: 'cards.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ tree: 'cards', by: 'claude', cards })) })
	const choose = async (cards: object[], by: () => Promise<void>) => {
		const chooser = page.waitForEvent('filechooser')
		await by()
		await (await chooser).setFiles(file(cards))
	}
	const window = page.getByRole('dialog', { name: 'Import Flashcards' })

	await choose([size, { skill: 'cut', q: 'Which hand takes the cut?', ideas: ['The right'] }, { skill: 'palm', q: 'Why?', ideas: ['x'] }], () => command(page, 'Import flashcards from a file'))
	await expect(window).toContainText('2 cards to add, for 2 skills.')
	await expect(window).toContainText('Card 3: there is no skill “palm”.')
	await shot(page, 'recall-import')
	await window.getByRole('button', { name: 'Keep 2 cards' }).click()
	await expect(window).toBeHidden()
	await expect(page.locator('.lb-recall__cards > li')).toHaveCount(1)

	await choose([{ ...size, ideas: ['More surface to press against', 'Larger faces'] }, { skill: 'cut', q: 'Which hand takes the cut?', ideas: ['The right'] }], () => command(page, 'Import flashcards from a file'))
	await expect(window).toContainText('1 card you have will change to match the file.')
	await expect(window).toContainText('1 card is here already')
	await window.getByRole('button', { name: 'Keep 1 card' }).click()
	await expect(page.locator('.lb-recall__cards > li').filter({ hasText: 'Larger faces' })).toHaveCount(1)
})
