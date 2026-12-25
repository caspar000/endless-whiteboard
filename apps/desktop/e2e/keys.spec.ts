import { expect, test } from '@playwright/test'
import { launch, logIn, newProfile } from './app.ts'

interface EditorHandle {
	createShapes(shapes: unknown[]): void
	select(...ids: string[]): void
	getCurrentPageShapeIds(): Set<string>
	getSelectedShapeIds(): string[]
	getZoomLevel(): number
}

test('the app’s keys work in the window and on the board', async () => {
	const { app, page } = await launch(newProfile())
	await logIn(page)
	const tabs = page.locator('.lb-tabs__tab')

	// The keys a browser keeps for itself.
	await page.keyboard.press('Meta+t')
	await page.keyboard.press('Meta+t')
	await expect(tabs).toHaveCount(3)
	// One at a time: two within one render close the same tab.
	await page.keyboard.press('Meta+w')
	await expect(tabs).toHaveCount(2)
	await page.keyboard.press('Meta+w')
	await expect(tabs).toHaveCount(1)
	await page.keyboard.press('Meta+n')
	await page.waitForURL(/#\/board\//)
	await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()

	const board = <T>(read: (editor: EditorHandle) => T) =>
		page.evaluate(`(${read.toString()})(window.editor)`) as Promise<T>
	await board((editor) => {
		editor.createShapes([{ id: 'shape:a', type: 'geo', x: 200, y: 200, props: { w: 100, h: 100 } }])
		editor.select('shape:a')
	})
	const count = () => board((editor) => editor.getCurrentPageShapeIds().size)
	await page.keyboard.press('Meta+d')
	await expect.poll(count).toBe(2)
	await page.keyboard.press('Meta+z')
	await expect.poll(count).toBe(1)
	await page.keyboard.press('Meta+Shift+z')
	await expect.poll(count).toBe(2)
	await page.keyboard.press('Meta+a')
	expect(await board((editor) => editor.getSelectedShapeIds().length)).toBe(2)

	// ⌘+ and ⌘− zoom the board, and leave the page's own size alone.
	const ratio = await page.evaluate(() => devicePixelRatio)
	const before = await board((editor) => editor.getZoomLevel())
	await page.keyboard.press('Meta+Equal')
	await expect.poll(() => board((editor) => editor.getZoomLevel())).toBeGreaterThan(before)
	expect(await page.evaluate(() => devicePixelRatio)).toBe(ratio)

	await page.keyboard.press('Meta+k')
	await expect(page.locator('.lb-palette')).toBeVisible()
	await app.close()
})
