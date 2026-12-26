import { expect, test, type Page } from '@playwright/test'
import { countShapes, createBoard, gotoFresh, skipFirstRunDemo } from './helpers'

/**
 * A skill tree put on a board comes off in one ⌘Z, and hundreds of nodes delete without holding the
 * page up. Taking a tree off a board never deletes it from the vault.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const BRANCHES = 8
const PER_BRANCH = 36
const NODES = 1 + BRANCHES * (PER_BRANCH + 1)

/** A tree the size of a real one: eight branches, each node needing the one three before it. */
const BIG = [
	'goal: big',
	'name: Big',
	'tracks:',
	'  - { id: t, name: Big, items: [ { id: one, title: One, tags: [b0] } ] }',
	'tree:',
	'  id: big',
	'  name: Big',
	'  nodes:',
	'    - { id: root, name: Big, kind: root }',
	...Array.from({ length: BRANCHES }, (_, b) => [
		`    - { id: b${b}, name: Branch ${b}, requires: [ { node: [root] } ] }`,
		...Array.from({ length: PER_BRANCH }, (_, n) => `    - { id: b${b}n${n}, name: Node ${b} ${n}, requires: [ { node: [${n < 3 ? `b${b}` : `b${b}n${n - 3}`}] } ] }`),
	]).flat(),
	'',
].join('\n')

const INPUT = '.lb-palette__input'

async function command(page: Page, title: string, ...answers: string[]): Promise<void> {
	await page.keyboard.press('ControlOrMeta+k')
	await page.locator(INPUT).fill(`>${title}`)
	await expect(page.locator('.lb-palette__row--on')).toContainText(title)
	await page.keyboard.press('Enter')
	for (const answer of answers) {
		await page.locator(INPUT).fill(answer)
		await expect(page.locator('.lb-palette__row').filter({ hasText: answer }).first()).toBeVisible()
		await page.keyboard.press('Enter')
	}
	await expect(page.locator('.lb-palette__panel')).toBeHidden()
}

const skills = (page: Page) => countShapes(page, 'node.skill')
const headers = (page: Page) => countShapes(page, 'node.skillTree')
const arrows = (page: Page) => countShapes(page, 'arrow')

async function showBigTree(page: Page): Promise<void> {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	await page.evaluate((text) => navigator.clipboard.writeText(text), BIG)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Big')
	// The imported list is still being edited, and would take the keys.
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await command(page, 'Show a skill tree on this board', 'Big')
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)
}

/** Shows the tree again, which is refused when the vault's copy has lost its nodes. */
async function expectTreeKept(page: Page): Promise<void> {
	await command(page, 'Show a skill tree on this board', 'Big')
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)
}

const expectNoTree = async (page: Page) => {
	await expect.poll(async () => [await headers(page), await skills(page), await arrows(page)]).toEqual([0, 0, 0])
	// Nothing draws it back a moment later.
	await page.waitForTimeout(300)
	expect([await headers(page), await skills(page), await arrows(page)]).toEqual([0, 0, 0])
}

/** Selects the tree's nodes (the first `count`), the header left out, as a drag round them does: it is hidden. */
const selectNodes = (page: Page, count = NODES) =>
	page.evaluate((count) => {
		type E = { getCurrentPageShapes(): { id: string; type: string }[]; select(...ids: string[]): void }
		const editor = (window as unknown as { editor: E }).editor
		editor.select(...editor.getCurrentPageShapes().filter((s) => s.type === 'node.skill').slice(0, count).map((s) => s.id))
	}, count)

/** How many of the tree's lines are not attached at both ends. */
const looseLines = (page: Page) =>
	page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; type: string }[]; getBindingsFromShape(id: string, type: string): unknown[] }
		const { editor } = window as unknown as { editor: E }
		return editor.getCurrentPageShapes().filter((s) => s.type === 'arrow' && editor.getBindingsFromShape(s.id, 'arrow').length !== 2).length
	})

const expectBoardFine = (page: Page) => expect(page.getByRole('heading', { name: 'Something\'s gone wrong.' })).toHaveCount(0)

/** Presses a key and returns how long the page was held up by it, in ms. */
async function heldUpBy(page: Page, key: string): Promise<number> {
	const started = Date.now()
	await page.keyboard.press(key)
	await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)))
	return Date.now() - started
}

test('one undo takes a tree that was just shown off the board, and redo puts it back', async ({ page }) => {
	test.setTimeout(120_000)
	await showBigTree(page)
	await page.keyboard.press('ControlOrMeta+z')
	await expectNoTree(page)

	await page.keyboard.press('ControlOrMeta+Shift+z')
	await expect.poll(() => headers(page)).toBe(1)
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)

	await page.keyboard.press('ControlOrMeta+z')
	await expectNoTree(page)
	await expectTreeKept(page)
})

test('deleting every node of a tree takes it off the board at once, and one undo brings it back', async ({ page }) => {
	test.setTimeout(120_000)
	await showBigTree(page)
	await selectNodes(page)
	expect(await heldUpBy(page, 'Delete')).toBeLessThan(2500)
	await expectNoTree(page)

	await page.keyboard.press('ControlOrMeta+z')
	await expect.poll(() => headers(page)).toBe(1)
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)

	await selectNodes(page)
	await page.keyboard.press('Delete')
	await expectNoTree(page)
	await expectTreeKept(page)
})

test('nodes left on a board without their tree delete without touching the tree', async ({ page }) => {
	test.setTimeout(120_000)
	await showBigTree(page)
	// A board from before undo took the nodes with the header has the nodes alone.
	await page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; type: string }[]; store: { mergeRemoteChanges(fn: () => void): void; remove(ids: string[]): void; put(records: unknown[]): void } }
		const { editor } = window as unknown as { editor: E }
		const { store } = editor
		const nodes = editor.getCurrentPageShapes().filter((s) => s.type === 'node.skill')
		const header = editor.getCurrentPageShapes().find((s) => s.type === 'node.skillTree')!
		store.mergeRemoteChanges(() => store.remove([header.id, ...nodes.map((n) => n.id)]))
		setTimeout(() => store.mergeRemoteChanges(() => store.put(nodes)), 100)
	})
	await expect.poll(async () => [await headers(page), await skills(page)]).toEqual([0, NODES])
	await selectNodes(page)
	await page.keyboard.press('Delete')
	await expectNoTree(page)
	await expectTreeKept(page)
})

test('nodes deleted and undone come back with their lines whole, and Re-calculate lays them out', async ({ page }) => {
	test.setTimeout(120_000)
	await showBigTree(page)
	const lines = await arrows(page)
	await selectNodes(page, 12)
	await page.keyboard.press('Delete')
	await expect.poll(() => skills(page)).toBeLessThan(NODES)
	await page.keyboard.press('ControlOrMeta+z')
	await expect.poll(() => skills(page)).toBe(NODES)
	await expect.poll(() => arrows(page)).toBe(lines)
	expect(await looseLines(page)).toBe(0)
	await command(page, 'Re-calculate the tree layout')
	await page.waitForTimeout(500)
	await expectBoardFine(page)
})

test('Re-calculate lays a tree out when one of its lines has a loose end', async ({ page }) => {
	test.setTimeout(120_000)
	await showBigTree(page)
	await page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; type: string }[]; getBindingsFromShape(id: string, type: string): { id: string }[]; deleteBinding(id: string): void }
		const { editor } = window as unknown as { editor: E }
		const arrow = editor.getCurrentPageShapes().find((s) => s.type === 'arrow')!
		editor.deleteBinding(editor.getBindingsFromShape(arrow.id, 'arrow')[0]!.id)
	})
	expect(await looseLines(page)).toBe(1)
	await command(page, 'Re-calculate the tree layout')
	await page.waitForTimeout(500)
	await expectBoardFine(page)
	await expect.poll(() => skills(page)).toBe(NODES)
})
