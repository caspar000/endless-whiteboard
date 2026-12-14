import { test, type Page } from '@playwright/test'
import { insertSynthetic } from './fixtures/synthetic'
import { createBoard, gotoFresh, openBoard, skipFirstRunDemo } from './helpers'

/**
 * The pauses a person feels (docs/performance-plan.md, phase 7): the longest stretch the page was held
 * while boards are opened, switched between, panned, zoomed, typed into and edited, with several open
 * in tabs. Opt-in, because the numbers depend on the machine:
 *
 *   LB_LAG=1 pnpm exec playwright test e2e/lag.spec.ts
 *
 * It prints one `LAG` line per phase: the long tasks (over 50 ms, as the browser reports them), the
 * longest, and the longest gap between two frames. `bench.spec.ts` measures how much work a gesture is;
 * this measures whether anything else got in its way, which is what was wrong when the app felt as if
 * it stuck: a preview drawn a second and a half after the last input, the GPU layer linking its shaders
 * under the first wheel event of a pan. Each phase waits between its bursts of input for that reason.
 */
test.skip(!process.env.LB_LAG, 'Set LB_LAG=1 to measure pauses.')

/** On the graphics card unless `LB_LAG_GPU=0`: headless Chromium otherwise draws in software, and the GPU layer's own costs don't show. */
const GPU_FLAGS = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-gl=angle', '--use-angle=gl-egl']
test.use({
	launchOptions: { args: process.env.LB_LAG_GPU === '0' ? [] : [...GPU_FLAGS, '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--enable-gpu'] },
	viewport: { width: 1600, height: 1000 },
})

const BOARDS = Number(process.env.LB_LAG_BOARDS ?? 4)
const NODES = Number(process.env.LB_LAG_NODES ?? 400)
/** Between bursts of input: longer than every wait background work has for the user to be still. */
const PAUSE_MS = 3200

interface Seen {
	long: { at: number; dur: number }[]
	gaps: { at: number; gap: number }[]
}

async function watch(page: Page) {
	await page.addInitScript(() => {
		const seen: Seen = { long: [], gaps: [] }
		;(window as unknown as { __lag: Seen }).__lag = seen
		new PerformanceObserver((list) => {
			for (const e of list.getEntries()) seen.long.push({ at: e.startTime, dur: e.duration })
		}).observe({ type: 'longtask', buffered: true })
		let last = performance.now()
		const frame = (t: number) => {
			if (t - last > 34) seen.gaps.push({ at: t, gap: t - last })
			last = t
			requestAnimationFrame(frame)
		}
		requestAnimationFrame(frame)
	})
}

const tabs = (page: Page) => page.locator('.lb-tabs__tab:not(.lb-tabs__tab--home) .lb-tabs__label')
const now = (page: Page) => page.evaluate(() => performance.now())
const onScreen = (page: Page) =>
	page.waitForFunction(() => {
		const editor = (window as unknown as { editor?: { getContainer(): HTMLElement } }).editor
		return Boolean(editor?.getContainer().closest('.lb-board-host:not([data-hidden])'))
	})

test(`pauses with ${BOARDS} boards of ${NODES} shapes open`, async ({ page }) => {
	test.setTimeout(15 * 60_000)
	await watch(page)
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	for (let i = 0; i < BOARDS; i++) {
		if (i > 0) await page.locator('.lb-tabs__tab--home').click()
		await createBoard(page, `Lag ${i + 1}`)
		await openBoard(page, `Lag ${i + 1}`)
		await insertSynthetic(page, NODES, i + 1)
	}
	// Saved, and every preview drawn, before anything is measured.
	await page.waitForTimeout(20_000)
	await page.reload()
	await onScreen(page)
	await page.waitForTimeout(4000)

	const phases: { name: string; from: number; to: number }[] = []
	const phase = async (name: string, run: () => Promise<void>) => {
		const from = await now(page)
		await run()
		phases.push({ name, from, to: await now(page) })
	}

	// Each board for the first time in the session, which mounts it.
	await phase('open', async () => {
		for (let i = 0; i < BOARDS; i++) {
			await tabs(page).nth(i).click()
			await onScreen(page)
			await page.waitForTimeout(2500)
		}
	})
	await phase('switch', async () => {
		for (let round = 0; round < 3; round++)
			for (let i = 0; i < BOARDS; i++) {
				await tabs(page).nth(i).click()
				await page.waitForTimeout(round === 1 ? PAUSE_MS : 700)
			}
	})
	await phase('pan', async () => {
		await page.mouse.move(800, 520)
		for (let burst = 0; burst < 4; burst++) {
			for (let i = 0; i < 90; i++) {
				await page.mouse.wheel(burst % 2 ? -40 : 40, burst % 2 ? -25 : 25)
				await page.waitForTimeout(12)
			}
			await page.waitForTimeout(PAUSE_MS)
		}
	})
	await phase('zoom', async () => {
		for (let burst = 0; burst < 4; burst++) {
			await page.keyboard.down('Control')
			for (let i = 0; i < 40; i++) {
				await page.mouse.wheel(0, burst % 2 ? -30 : 30)
				await page.waitForTimeout(14)
			}
			await page.keyboard.up('Control')
			await page.waitForTimeout(PAUSE_MS)
		}
	})
	await phase('type', async () => {
		// A sticky put in the middle of the screen at 100%, opened, and typed into in bursts.
		const at = await page.evaluate(() => {
			interface E {
				getCurrentPageShapes(): { id: string; type: string }[]
				getShapePageBounds(id: string): { midX: number; midY: number }
				setCamera(c: unknown, o: unknown): void
				pageToViewport(p: { x: number; y: number }): { x: number; y: number }
			}
			const e = (window as unknown as { editor: E }).editor
			const note = e.getCurrentPageShapes().find((s) => s.type === 'note')!
			const b = e.getShapePageBounds(note.id)
			e.setCamera({ x: innerWidth / 2 - b.midX, y: innerHeight / 2 - b.midY, z: 1 }, { immediate: true })
			return e.pageToViewport({ x: b.midX, y: b.midY })
		})
		await page.waitForTimeout(1500)
		await page.mouse.dblclick(at.x, at.y)
		await page.waitForTimeout(600)
		for (let burst = 0; burst < 4; burst++) {
			for (const letter of 'the quick brown fox jumps over the lazy ') {
				await page.keyboard.type(letter)
				await page.waitForTimeout(55)
			}
			await page.waitForTimeout(PAUSE_MS)
		}
		await page.keyboard.press('Escape')
	})
	// The board just typed into goes behind another: its preview is drawn, in both themes.
	await phase('after-an-edit', async () => {
		await tabs(page).nth(0).click()
		await page.waitForTimeout(15_000)
	})

	const seen = await page.evaluate(() => (window as unknown as { __lag: Seen }).__lag)
	for (const { name, from, to } of phases) {
		const long = seen.long.filter((e) => e.at >= from && e.at < to)
		const gaps = seen.gaps.filter((e) => e.at >= from && e.at < to)
		const line = {
			phase: name,
			seconds: Math.round((to - from) / 100) / 10,
			longTasks: long.length,
			over100: long.filter((e) => e.dur >= 100).length,
			longestTaskMs: Math.round(Math.max(0, ...long.map((e) => e.dur))),
			longestFrameGapMs: Math.round(Math.max(0, ...gaps.map((e) => e.gap))),
		}
		console.log('LAG', JSON.stringify(line))
	}
})
