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
	getSvg(ids: string[]): Promise<SVGSVGElement | undefined>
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

	test('⌘K embeds a board picked by name, Change swaps it, Open opens it', async ({ page }) => {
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

		// Change shows the picker again, the board it shows first.
		await page.locator(`${EMBED} .lb-embed__open`, { hasText: 'Change' }).click()
		await expect(picker.locator('.lb-embed__option').first()).toHaveText('Music')
		await page.keyboard.press('Escape')
		await expect(picker).toHaveCount(0)

		await page.locator(`${EMBED} .lb-embed__open`, { hasText: 'Open' }).click()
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

	test("a picture of a board shows its embeds' pictures, not their live boards", async ({ page }) => {
		await openBoard(page, 'Music')
		await boardOnScreen(page)
		await page.evaluate(() => {
			const rich = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Only live' }] }] }
			;(window as unknown as { editor: CameraEditor }).editor.createShapes([{ type: 'geo', x: 0, y: 0, props: { w: 300, h: 200, richText: rich } }])
		})
		await backToList(page)
		await openBoard(page, 'Meta')
		await embed(page, 'Music')
		await expect(page.locator(LIVE)).toContainText('Only live')

		// What the board's preview is made with: the embed copied from the page, its live board left out.
		const exported = await page.evaluate(async () => {
			const editor = (window as unknown as { editor: CameraEditor }).editor
			const embed = editor.getCurrentPageShapes().find((s) => s.type === 'node.boardEmbed')!
			return (await editor.getSvg([embed.id]))?.outerHTML ?? ''
		})
		expect(exported).toContain('foreignObject')
		expect(exported).not.toContain('Only live')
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

	test('double-click enters an embed: the dock, undo and new shapes are its board\'s; Esc leaves', async ({ page }) => {
		await openBoard(page, 'Music')
		await drawBoxes(page)
		await backToList(page)
		await openBoard(page, 'Meta')
		await embed(page, 'Music')
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)

		const box = (await page.locator(`${EMBED} .lb-embed__window`).first().boundingBox())!
		const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
		// See the first test: the palette leaves ⌘ and Shift held until the pointer has moved twice.
		for (const dx of [0, 2]) {
			await page.mouse.move(middle.x + dx, middle.y)
			await page.waitForTimeout(250)
		}
		await page.mouse.dblclick(middle.x, middle.y)
		const entered = page.locator('.lb-embed[data-entered]')
		await expect(entered).toHaveCount(1)
		await expect(entered.locator('.lb-embed__label')).toContainText('Editing Music')

		// The dock is the embed's: a sticky drawn with it lands on Music, not on Meta.
		await page.locator('.lb-board-host:not([data-hidden]) [data-testid="tools.note"]').click()
		await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.8)
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(3)
		expect(await countShapes(page, 'note')).toBe(0)

		// Undo is Music's too.
		await page.keyboard.press('Escape')
		await page.keyboard.press('ControlOrMeta+z')
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)
		await page.keyboard.press('ControlOrMeta+Shift+z')
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(3)

		// Esc lets go of the selection, then of the embed.
		for (let i = 0; i < 4 && (await entered.count()); i++) await page.keyboard.press('Escape')
		await expect(entered).toHaveCount(0)
		expect(await countShapes(page, 'note')).toBe(0)

		// The sticky is on Music itself.
		await page.locator('.lb-tabs__tab', { hasText: 'Music' }).click()
		await boardOnScreen(page)
		await expect.poll(() => countShapes(page, 'note')).toBe(1)
	})

	test('the wheel moves an entered embed\'s window, a click outside leaves, and Change picks another board', async ({ page }) => {
		await openBoard(page, 'Music')
		await drawBoxes(page)
		await backToList(page)
		await openBoard(page, 'Meta')
		await embed(page, 'Music')
		await expect(page.locator(`${LIVE} .tl-shape`)).toHaveCount(2)

		const box = (await page.locator(`${EMBED} .lb-embed__window`).first().boundingBox())!
		const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
		for (const dx of [0, 2]) {
			await page.mouse.move(middle.x + dx, middle.y)
			await page.waitForTimeout(250)
		}
		await page.mouse.dblclick(middle.x, middle.y)
		await expect(page.locator('.lb-embed[data-entered]')).toHaveCount(1)
		// Inside, the wheel moves Music's window, which the embed keeps.
		await page.mouse.wheel(0, 200)
		await expect
			.poll(() =>
				page.evaluate(() => {
					const editor = (window as unknown as { editor: CameraEditor }).editor
					const embed = editor.getCurrentPageShapes().find((s) => s.type === 'node.boardEmbed')!
					return (embed.props.camera as { y: number } | null)?.y
				})
			)
			.toBeLessThan(0)

		await page.mouse.click(box.x - 40, box.y + 20)
		await expect(page.locator('.lb-embed[data-entered]')).toHaveCount(0)

		await page.mouse.click(middle.x, middle.y)
		await page.locator(`${EMBED} .lb-embed__open`, { hasText: 'Change' }).first().click()
		await expect(page.locator(`${EMBED} .lb-embed__picker`)).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.locator(`${EMBED} .lb-embed__picker`)).toHaveCount(0)
	})
})

async function centre(locator: import('@playwright/test').Locator): Promise<[number, number]> {
	const box = (await locator.boundingBox())!
	return [box.x + box.width / 2, box.y + box.height / 2]
}

test.describe('board embeds on a phone', () => {
	test("an embed's name opens its board; there is nothing to enter", async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Music')
		await createBoard(page, 'Meta')
		await openBoard(page, 'Meta')
		await embed(page, 'Music')
		// Made on a computer, looked at on a phone (the layout follows the width, docs/mobile-plan.md).
		await page.setViewportSize({ width: 390, height: 844 })
		// The editor measures its element on a timer; measure it now, then bring the embed into view.
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: { updateViewportScreenBounds(): void; zoomToFit(): void } }).editor
			editor.updateViewportScreenBounds()
			editor.zoomToFit()
		})

		const name = page.locator(`${EMBED} .lb-embed__name--link`)
		await expect(name).toHaveText('Music')
		// The name is the way in, so no Open button beside it; Change stays.
		await expect(page.locator(`${EMBED} .lb-embed__open`, { hasText: 'Open' })).toHaveCount(0)
		await page.mouse.dblclick(...(await centre(page.locator(`${EMBED} .lb-embed__window`).first())))
		await expect(page.locator('.lb-embed[data-entered]')).toHaveCount(0)
		await name.click()
		await expect(page.locator('.lb-pill__current')).toContainText('Music')
	})
})
