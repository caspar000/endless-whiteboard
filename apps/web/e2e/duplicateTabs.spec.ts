import { expect, test, type Page } from '@playwright/test'
import { makeRarArchive, PIXEL_GIF } from '@lifeboard/book-reader/rar-fixture'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo, waitForPersistedShapes } from './helpers'

/**
 * A board open in two tabs (app/tabsModel.ts's `homeTabs`): the second tab's editor works on a copy of
 * the first one's store, with a camera of its own, and what is done in either is the board's.
 */

interface EditorLike {
	createShape(shape: object): void
	getCurrentPageShapes(): { id: string; type: string }[]
	getCamera(): { x: number; y: number; z: number }
	setCamera(camera: { x: number; y: number; z: number }, opts?: object): void
	getShapePageBounds(id: string): { x: number; y: number; w: number; h: number }
	pageToScreen(p: { x: number; y: number }): { x: number; y: number }
	putExternalContent(input: unknown): Promise<void>
}

const shapeCount = (page: Page) =>
	page.evaluate(() => (window as unknown as { editor: EditorLike }).editor.getCurrentPageShapes().length)

const panes = (page: Page) => page.locator('.lb-board-host.lb-pane:not([data-hidden])')

/** Makes the pane the focused one, by a press near its bottom-right corner, clear of shapes and the dock. */
async function focusPane(page: Page, index: number): Promise<void> {
	const box = (await panes(page).nth(index).boundingBox())!
	await page.mouse.click(box.x + box.width - 40, box.y + box.height / 2)
}

async function duplicateBeside(page: Page, name: string): Promise<void> {
	const strip = page.getByRole('tablist', { name: 'Open tabs' })
	await strip.locator('.lb-tabs__tab', { hasText: name }).click({ button: 'right' })
	await page.getByRole('menu', { name: 'Tab' }).getByRole('menuitem', { name: 'Duplicate beside' }).click()
	await expect(strip.getByRole('group', { name: `Split: ${name} and ${name}` })).toBeVisible()
	await expect(panes(page)).toHaveCount(2)
	await expect(panes(page).locator('.tl-canvas')).toHaveCount(2)
}

test('a board duplicated beside itself shows in both panes, each with its own view, and keeps what either does', async ({
	page,
}) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Twice')
	await openBoard(page, 'Twice')
	await page.evaluate(() => {
		(window as unknown as { editor: EditorLike }).editor.createShape({ type: 'geo', x: 100, y: 100, props: { w: 120, h: 80 } })
	})

	await duplicateBeside(page, 'Twice')
	await expect(panes(page).nth(1)).toHaveClass(/lb-pane--focused/)
	// The copy, focused, has the board's shape.
	await expect.poll(() => shapeCount(page)).toBe(1)

	// A shape made in the copy is the board's: it shows in the first tab, and is saved.
	await page.evaluate(() => {
		const editor = (window as unknown as { editor: EditorLike }).editor
		editor.createShape({ type: 'geo', x: 400, y: 100, props: { w: 120, h: 80 } })
		editor.setCamera({ x: -300, y: -200, z: 0.5 }, { immediate: true })
	})
	await focusPane(page, 0)
	await expect(panes(page).nth(0)).toHaveClass(/lb-pane--focused/)
	await expect.poll(() => shapeCount(page)).toBe(2)
	await waitForPersistedShapes(page, 2)

	// Panning the copy left the first tab's view where it was.
	const camera = await page.evaluate(() => (window as unknown as { editor: EditorLike }).editor.getCamera())
	expect(camera).not.toEqual({ x: -300, y: -200, z: 0.5 })

	// Closing the first tab leaves the board in the other, with both shapes.
	await page.getByRole('tablist', { name: 'Open tabs' }).getByRole('button', { name: 'Close Twice' }).first().click()
	await expect(page.locator('.lb-pane')).toHaveCount(0)
	await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()
	await expect.poll(() => shapeCount(page)).toBe(2)

	// And two tabs of one board come back after a reload.
	await page.getByRole('tablist', { name: 'Open tabs' }).locator('.lb-tabs__tab', { hasText: 'Twice' }).click({ button: 'right' })
	await page.getByRole('menu', { name: 'Tab' }).getByRole('menuitem', { name: 'Duplicate tab' }).click()
	const labels = page.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
	await expect(labels).toHaveText(['Twice', 'Twice'])
	await page.reload()
	await expect(labels).toHaveText(['Twice', 'Twice'])
	await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()
	await expect.poll(() => shapeCount(page)).toBe(2)
})

test('a New tab opens a board that is open in another tab', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Once')
	const strip = page.getByRole('tablist', { name: 'Open tabs' })
	await strip.getByRole('button', { name: 'New tab' }).click()
	await page.getByRole('button', { name: 'Open Once' }).click()
	await expect(page.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')).toHaveText(['Once', 'Once'])
	await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()
})

/** A one-page comic, enough for the reader to open on. */
function comicBytes(): number[] {
	return [...makeRarArchive([{ name: 'page1.jpg', data: PIXEL_GIF }])]
}

test('a book read in one pane stays open while the board is worked on in the other', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page, 'Reading')
	await openBoard(page, 'Reading')
	await page.evaluate(async (bytes) => {
		const file = new File([Uint8Array.from(bytes)], 'Comic.cbr')
		await (window as unknown as { editor: EditorLike }).editor.putExternalContent({
			type: 'files',
			files: [file],
			point: { x: 250, y: 200 },
		})
	}, comicBytes())
	await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-book__cover')).toBeVisible()

	await duplicateBeside(page, 'Reading')
	await expect(panes(page).locator('.lb-book__cover')).toHaveCount(2)

	// Open the book in the left pane.
	await focusPane(page, 0)
	const point = await page.evaluate(() => {
		const editor = (window as unknown as { editor: EditorLike }).editor
		const book = editor.getCurrentPageShapes().find((s) => s.type === 'node.book')!
		const bounds = editor.getShapePageBounds(book.id)
		return editor.pageToScreen({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 })
	})
	await page.mouse.click(point.x, point.y)
	await page.mouse.dblclick(point.x, point.y)
	const reader = panes(page).nth(0).locator('.lb-reader')
	await expect(reader).toBeVisible()

	// Working in the right pane leaves it open.
	await focusPane(page, 1)
	await expect(panes(page).nth(1)).toHaveClass(/lb-pane--focused/)
	await page.evaluate(() => {
		(window as unknown as { editor: EditorLike }).editor.createShape({ type: 'geo', x: 600, y: 100, props: { w: 120, h: 80 } })
	})
	await expect(reader).toBeVisible()
	await expect.poll(() => shapeCount(page)).toBe(2)
})
