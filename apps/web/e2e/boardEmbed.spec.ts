import { expect, test } from '@playwright/test'
import { backToList, countShapes, createBoard, gotoFresh, openBoard, skipFirstRunDemo } from './helpers'

/** Boards embedded in boards, phase 1: the picture, the picker and the ways in (docs/metaboard-plan.md). */

const EMBED = '.lb-board-host:not([data-hidden]) .lb-embed'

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
})
