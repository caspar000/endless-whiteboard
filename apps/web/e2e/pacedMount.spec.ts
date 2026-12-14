import { expect, test, type Page } from '@playwright/test'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo } from './helpers'

/**
 * A board's shapes come onto the page in turns (README, *A board's shapes come onto the page in turns*):
 * what is on screen with the board, the rest behind the user, and a board hidden behind another tab lets
 * go of what is off screen. Mounted all at once, opening a board of 400 shapes was a third of a second
 * of a busy page.
 */

type W = {
	editor: {
		createShapes(s: unknown[]): void
		getCurrentPageShapeIds(): Set<string>
		toImage(ids: string[], o: unknown): Promise<{ blob: Blob }>
	}
}

const COUNT = 600
const COLS = 30

/** A grid far wider and taller than the screen: a few dozen of its shapes are on screen at 100%. */
async function wideBoard(page: Page, name: string) {
	await createBoard(page, name)
	await openBoard(page, name)
	await page.evaluate(
		({ COUNT, COLS }) => {
			const rich = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
			;(window as unknown as W).editor.createShapes(
				Array.from({ length: COUNT }, (_, i) => ({
					id: `shape:paced-${i}`,
					type: 'geo',
					x: (i % COLS) * 300,
					y: Math.floor(i / COLS) * 260,
					props: { w: 180, h: 110, richText: rich(`shape ${i}`) },
				}))
			)
		},
		{ COUNT, COLS }
	)
}

const geo = '.tl-shape[data-shape-type="geo"]:not(.tl-shape-background)'
/** How many of the board on screen's shapes have an element in the page. */
const mounted = (page: Page) => page.evaluate((geo) => document.querySelectorAll(`.lb-board-host:not([data-hidden]) ${geo}`).length, geo)
/** And of the boards hidden behind it. */
const mountedHidden = (page: Page) => page.evaluate((geo) => document.querySelectorAll(`.lb-board-host[data-hidden] ${geo}`).length, geo)

const editorReady = (page: Page) =>
	page.waitForFunction(() => {
		const editor = (window as unknown as { editor?: { getContainer(): HTMLElement; getCurrentPageShapeIds(): Set<string> } }).editor
		return Boolean(editor?.getContainer().closest('.lb-board-host:not([data-hidden])')) && editor!.getCurrentPageShapeIds().size > 0
	})

/** The pointer kept moving: shapes off screen wait for the user to stop. */
async function busyFor(page: Page, ms: number) {
	const until = Date.now() + ms
	for (let i = 0; Date.now() < until; i++) {
		await page.mouse.move(700 + (i % 2) * 6, 500)
		await page.waitForTimeout(40)
	}
}

test('a board opens with what is on screen; the rest follows once the user is still, and can be asked for sooner', async ({ page }) => {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await wideBoard(page, 'Paced')
	await expect.poll(() => mounted(page)).toBe(COUNT)

	// Opened again, as a new session opens it.
	await page.reload()
	await editorReady(page)
	await page.mouse.move(700, 500)
	await busyFor(page, 1200)
	const first = await mounted(page)
	// What the screen shows is there; most of the board isn't yet.
	expect(first).toBeGreaterThan(0)
	expect(first).toBeLessThan(COUNT / 2)

	// One far off screen, asked for by an export, is mounted for it.
	await busyFor(page, 100)
	const size = await page.evaluate(async (id) => {
		const { blob } = await (window as unknown as W).editor.toImage([id], { format: 'png', scale: 1 })
		return blob.size
	}, `shape:paced-${COUNT - 1}`)
	expect(size).toBeGreaterThan(500)

	// The user still: every shape comes onto the page.
	await expect.poll(() => mounted(page), { timeout: 20_000 }).toBe(COUNT)
})

test('a board hidden behind another tab lets go of its shapes off screen, and has them back when shown', async ({ page }) => {
	test.setTimeout(120_000)
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await wideBoard(page, 'Behind')
	await expect.poll(() => mounted(page)).toBe(COUNT)
	// Another board in front of it. Its own tab stays open, so its editor stays mounted.
	await page.locator('.lb-tabs__tab--home').click()
	await expect(page.locator('.lb-home__header')).toBeVisible()
	await createBoard(page, 'In front')
	await openBoard(page, 'In front')
	expect(await mountedHidden(page)).toBe(COUNT)

	// A few at a time: once it has been hidden twenty seconds, or sooner, when its preview is about to
	// be drawn in the other theme (it changed, so one is).
	await expect.poll(() => mountedHidden(page), { timeout: 60_000, intervals: [2000] }).toBeLessThan(COUNT / 2)
	const has = (id: string) => page.evaluate((sel) => document.querySelectorAll(sel).length, `.lb-board-host[data-hidden] .tl-shape[data-shape-id="${id}"]`)
	// What was on screen is kept, so the board draws at once when it is shown again; what is far off isn't.
	expect(await has('shape:paced-0')).toBeGreaterThan(0)
	await expect.poll(() => has(`shape:paced-${COUNT - 1}`), { timeout: 30_000 }).toBe(0)

	await page.locator('.lb-tabs__tab:not(.lb-tabs__tab--home) .lb-tabs__label', { hasText: 'Behind' }).click()
	await editorReady(page)
	await expect(page.locator(`.lb-board-host:not([data-hidden]) .tl-shape[data-shape-id="shape:paced-0"]`).first()).toBeVisible()
	await expect.poll(() => mounted(page), { timeout: 20_000 }).toBe(COUNT)
})
