import { expect, test, type Page } from '@playwright/test'
import { backToList, countShapes, createBoard, gotoFresh, openBoard, skipFirstRunDemo } from './helpers'

/** Boards embedded in boards (docs/metaboard-plan.md): the picker and the ways in, then the live board. */

const EMBED = '.lb-board-host:not([data-hidden]) .lb-embed'
const LIVE = `${EMBED} .lb-embed__live`

interface CameraEditor {
	getCamera(): { x: number; y: number; z: number }
	getContainer(): HTMLElement
	createShapes(shapes: unknown[]): void
	getCurrentPageShapes(): { id: string; type: string; props: Record<string, unknown> }[]
	resizeShape(id: string, scale: { x: number; y: number }): void
	setCamera(point: { x: number; y: number; z: number }): void
}

/** The editor of the board on screen, once it is that board's. */
async function boardOnScreen(page: Page): Promise<void> {
	await page.waitForFunction(() => {
		const editor = (window as unknown as { editor?: CameraEditor }).editor
		return Boolean(editor?.getContainer().closest('.lb-board-host:not([data-hidden])'))
	})
}

/** Two boxes on the board on screen. */
async function drawBoxes(page: Page): Promise<void> {
	await boardOnScreen(page)
	await page.evaluate(() => {
		;(window as unknown as { editor: CameraEditor }).editor.createShapes([
			{ type: 'geo', x: 0, y: 0, props: { w: 300, h: 200 } },
			{ type: 'geo', x: 400, y: 100, props: { w: 200, h: 200 } },
		])
	})
}

/** Embeds `name` in the board on screen through ⌘K, the embed filling most of the screen. */
async function embed(page: Page, name: string): Promise<void> {
	await page.keyboard.press('ControlOrMeta+Shift+k')
	await page.keyboard.type('Embed board')
	await page.keyboard.press('Enter')
	await page.keyboard.type(name)
	await page.keyboard.press('Enter')
	// The first label is the embed's own; a live board's embeds have theirs inside it.
	await expect(page.locator(`${EMBED} .lb-embed__label`).first()).toContainText(name)
	await page.evaluate(() => {
		const editor = (window as unknown as { editor: CameraEditor }).editor
		const embed = editor.getCurrentPageShapes().find((s) => s.type === 'node.boardEmbed')!
		editor.resizeShape(embed.id, { x: 1.5, y: 1.5 })
	})
}

test.describe('board embeds', () => {
	test.beforeEach(async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Music')
		await createBoard(page, 'Meta')
	})

	test('⌘K embeds a board picked by name, double-click swaps it, Open opens it', async ({ page }) => {
		await openBoard(page, 'Meta')
		await page.keyboard.press('ControlOrMeta+Shift+k')
		await page.keyboard.type('Embed board')
		await page.keyboard.press('Enter')

		const picker = page.locator(`${EMBED} .lb-embed__picker`)
		await expect(picker).toBeVisible()
		// The board it is on is not offered.
		await expect(picker.locator('.lb-embed__option', { hasText: 'Music' })).toHaveCount(1)
		await expect(picker.locator('.lb-embed__option', { hasText: 'Meta' })).toHaveCount(0)
		await page.keyboard.type('mus')
		await page.keyboard.press('Enter')

		await expect(page.locator(`${EMBED} .lb-embed__label`)).toContainText('Music')
		expect(await countShapes(page, 'node.boardEmbed')).toBe(1)

		const box = (await page.locator(`${EMBED} .lb-embed__window`).boundingBox())!
		// The editor lets go of the ⌘ and Shift of ⌘⇧K 150 ms after a pointer move without them, and letting
		// go of Shift puts ⌘ back until the next move; a double-click before then edits nothing. A hand on
		// a mouse is always moving, so only a test meets this.
		for (const dx of [0, 2]) {
			await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2)
			await page.waitForTimeout(250)
		}
		await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
		// The board it shows comes first.
		await expect(picker.locator('.lb-embed__option').first()).toHaveText('Music')
		await page.keyboard.press('Escape')
		await expect(picker).toHaveCount(0)

		await page.locator(`${EMBED} .lb-embed__open`).click()
		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Music')
	})

	test('a tab dragged down onto a board becomes an embed of its board', async ({ page }) => {
		await openBoard(page, 'Music')
		await backToList(page)
		await openBoard(page, 'Meta')

		const tab = page.locator('.lb-tabs__tab', { hasText: 'Music' })
		const from = (await tab.boundingBox())!
		const viewport = page.viewportSize()!
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
		await page.mouse.down()
		await page.mouse.move(viewport.width / 2, viewport.height / 2, { steps: 12 })
		await page.mouse.up()

		await expect(page.locator(`${EMBED} .lb-embed__label`)).toContainText('Music')
		// Still on Meta: the drop embeds, it doesn't switch tabs.
		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Meta')
	})

	test('an embed draws its board live, from its tab or loaded itself, and never moves its camera', async ({ page }) => {
		await openBoard(page, 'Music')
		await drawBoxes(page)
		const camera = await page.evaluate(() => (window as unknown as { editor: CameraEditor }).editor.getCamera())
		await backToList(page)
		await openBoard(page, 'Meta')
		await embed(page, 'Music')

		// Music is open in a tab: the embed copies its store.
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)
		// Resized, it keeps the zoom it had fitting the boxes rather than fitting them again.
		const fitted = await page.evaluate(() => {
			const editor = (window as unknown as { editor: CameraEditor }).editor
			return editor.getCurrentPageShapes().find((s) => s.type === 'node.boardEmbed')!.props.camera as { z: number } | null
		})
		expect(fitted?.z).toBeGreaterThan(0)

		// Zooming the board out until the embed is small gives it its picture back.
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: CameraEditor }).editor
			editor.setCamera({ ...editor.getCamera(), z: 0.1 })
		})
		await expect(page.locator(LIVE)).toHaveCount(0, { timeout: 5000 })
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: CameraEditor }).editor
			editor.setCamera({ ...editor.getCamera(), z: 1 })
		})
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)

		// With Music's tab closed, the embed loads the board from this device.
		await page.getByRole('button', { name: 'Close Music' }).click()
		await expect(page.locator('.lb-tabs__tab', { hasText: 'Music' })).toHaveCount(0)
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)

		// Music opens where it was left, not where the embed looked at it.
		await backToList(page)
		await openBoard(page, 'Music')
		await boardOnScreen(page)
		expect(await page.evaluate(() => (window as unknown as { editor: CameraEditor }).editor.getCamera())).toEqual(camera)
	})

	test("an embedded board's own embeds are its pictures", async ({ page }) => {
		await openBoard(page, 'Meta')
		await drawBoxes(page)
		await backToList(page)
		await openBoard(page, 'Music')
		await embed(page, 'Meta')
		await backToList(page)
		await openBoard(page, 'Meta')
		await embed(page, 'Music')

		await expect(page.locator(`${LIVE} .tl-shape`).first()).toBeVisible()
		// Music, live in Meta, shows its embed of Meta as a picture.
		await expect(page.locator(`${LIVE} .lb-embed`)).toHaveCount(1)
		await expect(page.locator(`${LIVE} .lb-embed__live`)).toHaveCount(0)
	})
})
