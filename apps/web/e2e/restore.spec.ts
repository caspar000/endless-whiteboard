import { expect, test } from '@playwright/test'
import { gotoFresh } from './helpers'

type CameraWindow = { editor: { setCamera(c: { x: number; y: number; z: number }): void; getCamera(): { x: number; y: number; z: number } } }

/**
 * Closing the app and opening it again. A new page in the same browser context is a new visit: it
 * shares `localStorage` with the closed one and starts with an empty `sessionStorage`, as a window
 * opened again does.
 */
test('the app opens again as it was closed: its tabs, the page on screen and where the board was looked at', async ({ page, context }) => {
	await gotoFresh(page)
	// First run opens the demo board in a tab. The journal gets one beside it.
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
	await page.goto('/#/journal')
	await expect(page.locator('.lb-daily--daily')).toBeVisible()
	await expect(page.locator('.lb-tabs__close')).toHaveCount(2)

	await page.locator('.lb-tabs__tab', { hasText: 'Home office shopping' }).click()
	await expect(page.locator('.tl-canvas:visible')).toBeVisible()
	await page.waitForFunction(() => Boolean((window as unknown as { editor?: unknown }).editor))
	await page.evaluate(() => void (window as unknown as CameraWindow).editor.setCamera({ x: 120, y: -40, z: 0.75 }))
	// The board saves its camera behind a short throttle.
	await page.waitForTimeout(1000)
	await page.close()

	const again = await context.newPage()
	await again.goto('/')
	await expect(again).toHaveURL(/#\/board\//)
	await expect(again.locator('.lb-tabs__close')).toHaveCount(2)
	await expect(again.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Home office shopping')
	await again.waitForFunction(() => Boolean((window as unknown as { editor?: unknown }).editor))
	const camera = await again.evaluate(() => (window as unknown as CameraWindow).editor.getCamera())
	expect(camera).toMatchObject({ x: 120, y: -40, z: 0.75 })

	// A reload is not a new visit: on All Boards, it stays there.
	await again.goto('/#/')
	await expect(again.locator('.lb-home__header')).toBeVisible()
	await again.reload()
	await expect(again.locator('.lb-home__header')).toBeVisible()
	await expect(again.locator('.lb-tabs__close')).toHaveCount(2)
})
