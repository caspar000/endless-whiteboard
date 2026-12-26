import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo, pick } from './helpers'

/**
 * The Library (packages/library): a book opened at the pages a syllabus cites, a book on paper, a link to a
 * video, a place linked by hand, and the skills a source teaches shown on a board.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const CARDS = `goal: cards
name: Cards
tracks:
  - id: basics
    name: Cards
    items:
      - { id: break, title: "The little-finger break (Card College 1, ch. 1, p. 4)", medium: book, tags: [break] }
      - { id: control, title: "Controls (Card College 1, ch. 1, p. 6-7)", medium: book, tags: [control] }
      - { id: throw, title: "The throw (Cards as Weapons, p. 35)", medium: book, tags: [throw] }
      - { id: charlier, title: "Charlier Cut, taught slowly", medium: video, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90", tags: [charlier] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: break, name: Little-Finger Break, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: control, name: Pass, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: throw, name: Card Throw, requires: [ { node: [root] }, { manual: Ten clean } ] }
    - { id: charlier, name: Charlier Cut, requires: [ { node: [root] }, { manual: Ten clean } ] }
`

/** A PDF whose pages say which they are: `Leaf 1`, `Leaf 2`. */
function pdf(pages: number): Buffer {
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		`<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
	]
	for (let i = 0; i < pages; i++) {
		const text = `BT /F1 32 Tf 60 500 Td (Leaf ${i + 1}) Tj ET`
		objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
	}
	let out = '%PDF-1.4\n'
	const at = objects.map((body, i) => {
		const start = out.length
		out += `${i + 1} 0 obj\n${body}\nendobj\n`
		return start
	})
	const xref = out.length
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
	return Buffer.from(out, 'latin1')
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

const shot = async (page: Page, name: string) => {
	if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
}

test('a source opens where a skill is taught, by what the syllabus cites and by links of your own', async ({ page }) => {
	// Nothing here reaches YouTube.
	await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }))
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

	// The Library knows which books the syllabus cites before it has any.
	await command(page, 'Open the Library')
	await expect(page.locator('.lb-lib-missing').first()).toContainText('Card College 1')
	await expect(page.locator('.lb-lib-missing').first()).toContainText('2 places')
	await shot(page, 'library-empty')
	await pick(page.getByRole('combobox', { name: 'What Cards as Weapons is' }), 'paper')
	await expect(page.getByRole('heading', { name: 'Teaches 1 skill' })).toBeVisible()

	// A file goes in, is told its name in the syllabus, and how its pages are numbered.
	await page.getByLabel('Book or video files').setInputFiles({ name: 'college one.pdf', mimeType: 'application/pdf', buffer: pdf(12) })
	await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(/college one/i)
	await pick(page.getByRole('combobox', { name: 'What Card College 1 is' }), { label: await page.getByRole('textbox', { name: 'Title' }).inputValue() })
	await expect(page.getByRole('heading', { name: 'Teaches 2 skills' })).toBeVisible()
	await page.getByRole('textbox', { name: 'Page of the file' }).fill('3')
	await shot(page, 'library-source')

	// Its citation opens those pages and no others: printed page 4 is the file's sixth.
	await page.locator('.lb-lib-place').filter({ hasText: 'Little-Finger Break' }).click()
	const reader = page.locator('.lb-window--wide')
	await expect(reader).toContainText('ch. 1, p. 4–6')
	await expect(reader.locator('.lb-reader__body')).toContainText('Leaf 6', { timeout: 20_000 })
	await shot(page, 'library-pages')
	await expect(reader.locator('.lb-reader__body')).not.toContainText('Leaf 9')

	// The whole book, and a place in it linked to another skill.
	await reader.getByRole('button', { name: 'Whole book' }).click()
	await expect(reader.locator('.lb-reader__body')).toContainText('Leaf 6')
	await reader.getByRole('combobox', { name: 'Link this place to a skill' }).fill('throw')
	await page.keyboard.press('Enter')
	await expect(reader.getByRole('status')).toContainText('Linked to Card Throw')
	await shot(page, 'library-whole')
	await reader.getByRole('button', { name: 'Close' }).click()
	await expect(page.getByRole('heading', { name: 'Teaches 3 skills' })).toBeVisible()

	// On the board, its skills stand out until they are put back.
	await page.getByRole('button', { name: 'Show its skills on the tree' }).click()
	await expect(page).toHaveURL(board)
	await expect(page.locator('.lb-lit')).toBeVisible()
	await expect(page.locator('.lb-skillnode--aside').filter({ hasText: 'Charlier Cut' })).toBeVisible()
	await expect(page.locator('.lb-skillnode--aside').filter({ hasText: 'Pass' })).toHaveCount(0)
	await page.waitForTimeout(800)
	await shot(page, 'library-lit')
	await page.locator('.lb-lit').getByRole('button').click()
	await expect(page.locator('.lb-skillnode--aside')).toHaveCount(0)

	// A skill's window lists where it is taught: the book on paper and the page linked just now.
	await command(page, 'Open Practice')
	await page.locator('.lb-prac-choose__tree').click()
	await command(page, 'Open a skill to practise', 'Card Throw')
	const skill = page.getByRole('dialog', { name: 'Card Throw' })
	await expect(skill.locator('.lb-lib-place')).toHaveCount(2)
	await shot(page, 'library-skill')
	await skill.locator('.lb-lib-place').filter({ hasText: 'Cards as Weapons' }).click()
	await expect(page.locator('.lb-lib-paper__where')).toHaveText('p. 35–38')
	await page.locator('.lb-window--wide').getByRole('button', { name: 'Close' }).click()

	// A video starts at its time, and it is all kept.
	await page.reload()
	await command(page, 'Open a skill to practise', 'Charlier Cut')
	await page.getByRole('dialog', { name: 'Charlier Cut' }).locator('.lb-lib-place').click()
	await expect(page.locator('.lb-lib-video iframe')).toHaveAttribute('src', /start=90/)
	await command(page, 'Open the Library')
	await expect(page.locator('.lb-lib-source')).toHaveCount(2)
})

test('a book on a board goes in the Library without its file being uploaded again', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Shelf')
	await openBoard(page, 'Shelf')
	const drop = (name: string, pages: number, x: number) =>
		page.evaluate(
			async ({ bytes, name, x }) => {
				const { editor } = window as unknown as { editor: { putExternalContent(input: unknown): Promise<void> } }
				await editor.putExternalContent({ type: 'files', files: [new File([Uint8Array.from(bytes)], name, { type: 'application/pdf' })], point: { x, y: 300 } })
			},
			{ bytes: [...pdf(pages)], name, x }
		)
	await drop('first book.pdf', 3, 300)
	await drop('second book.pdf', 4, 700)
	const cards = page.locator('.lb-book')
	await expect(cards).toHaveCount(2)
	await expect(cards.locator('img')).toHaveCount(2, { timeout: 20_000 })

	// From the book itself: the one dropped last is selected.
	await page.getByRole('button', { name: 'Add to the Library' }).click()
	const panel = page.getByRole('complementary', { name: 'Learning' })
	await expect(panel.getByRole('textbox', { name: 'Title' })).toHaveValue(/second book/i)
	await shot(page, 'library-from-board')

	// From the Library beside the board, which lists the other.
	await panel.getByRole('button', { name: 'All sources' }).click()
	await expect(panel.getByRole('heading', { name: 'Books on this board' })).toBeVisible()
	await shot(page, 'library-board-books')
	await panel.getByRole('button', { name: /^Add first book/i }).click()
	await expect(panel.getByRole('textbox', { name: 'Title' })).toHaveValue(/first book/i)
	await panel.getByRole('button', { name: 'All sources' }).click()
	await expect(panel.locator('.lb-lib-source')).toHaveCount(2)
	await expect(panel.getByRole('heading', { name: 'Books on this board' })).toHaveCount(0)
	await panel.getByRole('button', { name: /first book/i }).click()
	await panel.getByRole('button', { name: 'Open', exact: true }).click()
	await expect(page.locator('.lb-window--wide .lb-reader__body')).toContainText('Leaf 1', { timeout: 20_000 })
})
