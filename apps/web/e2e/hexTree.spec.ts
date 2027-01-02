import { expect, test, type Page } from '@playwright/test'
import { countShapes, createBoard, gotoFresh, pick, skipFirstRunDemo } from './helpers'

/**
 * Skill trees as a map of hexagons (Settings › Skill trees › How trees look): only the look changes,
 * and every node still opens, deletes and comes back as it does as a bubble.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

const BRANCHES = 5
const PER_BRANCH = 9
const NODES = 1 + BRANCHES * (PER_BRANCH + 1)

const TREE = [
	'goal: map',
	'name: Map',
	'tracks:',
	`  - { id: t, name: Map, items: [ ${Array.from({ length: 20 }, (_, i) => `{ id: i${i}, title: Item ${i}, tags: [b${i % BRANCHES}n${i % 7}] }`).join(', ')} ] }`,
	'tree:',
	'  id: map',
	'  name: Map',
	'  nodes:',
	'    - { id: root, name: Map, kind: root }',
	...Array.from({ length: BRANCHES }, (_, b) => [
		`    - { id: b${b}, name: Branch ${b}, requires: [ { node: [root] } ] }`,
		...Array.from({ length: PER_BRANCH }, (_, n) => `    - { id: b${b}n${n}, name: Node ${b} ${n}, requires: [ { node: [${n < 2 ? `b${b}` : `b${b}n${n - 2}`}] } ] }`),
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
const entries = (page: Page) => countShapes(page, 'node.skillEntry')

async function showTree(page: Page): Promise<void> {
	await gotoFresh(page)
	await skipFirstRunDemo(page)
	await createBoard(page)
	await page.evaluate((text) => navigator.clipboard.writeText(text), TREE)
	await command(page, 'Import syllabus YAML from the clipboard')
	await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
	await command(page, 'Make a skill tree', 'Map')
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await command(page, 'Show a skill tree on this board', 'Map')
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)
}

/** Every line of the tree with a step longer than its corridor's: from one hexagon to the next. */
const linesOffTheirWay = (page: Page) =>
	page.evaluate(() => {
		type Point = { x: number; y: number }
		type Shape = { id: string; type: string; props: { kind?: string }; meta: Record<string, Point[] | null | undefined> }
		type E = {
			getCurrentPageShapes(): Shape[]
			getShape(id: string): Shape
			getBindingsFromShape(id: string, type: string): { toId: string; props: { terminal: string } }[]
			getShapePageBounds(id: string): { center: Point }
			getShapePageTransform(id: string): { applyToPoint(p: Point): Point }
		}
		const { editor } = window as unknown as { editor: E }
		return editor
			.getCurrentPageShapes()
			.filter((s) => s.type === 'arrow')
			.filter((arrow) => {
				const ends = editor.getBindingsFromShape(arrow.id, 'arrow')
				const [from, to] = ['start', 'end'].map((t) => ends.find((b) => b.props.terminal === t)!.toId)
				const page = editor.getShapePageTransform(arrow.id)
				const path = [editor.getShapePageBounds(from!).center, ...(arrow.meta['lifeboard:waypoints'] ?? []).map((p) => page.applyToPoint(p)), editor.getShapePageBounds(to!).center]
				const first = editor.getShape(from!).props.kind === 'root' ? 1 : 0
				return path.slice(1).some((p, i) => i >= first && Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y) > 235)
			}).length
	})

/** The share of the map's canvas with something drawn on it. */
const drawn = (page: Page) =>
	page.evaluate(() => {
		const canvas = document.querySelector<HTMLCanvasElement>('.lb-hexmap')
		if (!canvas) return 0
		const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
		let on = 0
		for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) on++
		return on / (data.length / 4)
	})

/** How many colours a PNG of the whole board has. */
const coloursExported = (page: Page) =>
	page.evaluate(async () => {
		type E = { getCurrentPageShapeIds(): Set<string>; toImage(ids: string[], opts: object): Promise<{ blob: Blob }> }
		const { editor } = window as unknown as { editor: E }
		const { blob } = await editor.toImage([...editor.getCurrentPageShapeIds()], { format: 'png', scale: 0.2, background: true, pixelRatio: 1 })
		const picture = await createImageBitmap(blob)
		const canvas = new OffscreenCanvas(picture.width, picture.height)
		const g = canvas.getContext('2d')!
		g.drawImage(picture, 0, 0)
		return new Set(new Uint32Array(g.getImageData(0, 0, picture.width, picture.height).data.buffer)).size
	})

const places = (page: Page) =>
	page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; x: number; y: number; meta: unknown }[] }
		return JSON.stringify((window as unknown as { editor: E }).editor.getCurrentPageShapes().map(({ id, x, y, meta }) => [id, x, y, meta]))
	})

test('a tree turns into hexagons and back without a shape moving, and its nodes work as before', async ({ page }) => {
	test.setTimeout(120_000)
	await showTree(page)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.waitForTimeout(800)
	const before = await places(page)
	expect(await drawn(page)).toBe(0)

	await command(page, 'Show skill trees as hexagons or bubbles')
	await expect.poll(() => drawn(page)).toBeGreaterThan(0.05)
	await expect(page.locator('.lb-hexnode').first()).toBeAttached()
	expect(await places(page)).toBe(before)

	// A picture of the board has the ground in it, under the shapes, and none of the lines the map stands for.
	const picture = () =>
		page.evaluate(async () => {
			type E = { getCurrentPageShapeIds(): Set<string>; getSvg(ids: string[]): Promise<SVGSVGElement> }
			const { editor } = window as unknown as { editor: E }
			const svg = await editor.getSvg([...editor.getCurrentPageShapeIds()])
			return [...svg.children].filter((el) => el.tagName !== 'defs').map((el) => el.tagName)
		})
	const inPicture = await picture()
	expect(inPicture[0]).toBe('image')
	expect(await coloursExported(page)).toBeGreaterThan(200)

	// Close up: a click opens the skill, as on a bubble.
	await page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; props: { name?: string } }[]; select(id: string): void; selectNone(): void; zoomToSelection(): void }
		const { editor } = window as unknown as { editor: E }
		editor.select(editor.getCurrentPageShapes().find((s) => s.props.name === 'Node 0 0')!.id)
		editor.zoomToSelection()
		editor.selectNone()
	})
	await page.waitForTimeout(500)
	const node = page.locator('.lb-hexnode').filter({ hasText: 'Node 0 0' }).first()
	await expect(node).toBeVisible()
	const box = (await node.boundingBox())!
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
	// As a hand would: the canvas learns from a move that the ⌘ of ⌘K is up again.
	await page.mouse.move(x, y)
	await page.waitForTimeout(300)
	await page.mouse.click(x, y)
	await expect(page.getByRole('dialog', { name: 'Node 0 0' })).toBeVisible()
	// Selected, it has its hexagon around it and no square.
	await expect(page.locator('.tl-selection__fg__outline')).toHaveCount(0)
	await page.getByRole('dialog', { name: 'Node 0 0' }).getByRole('button', { name: /^Close/ }).click()

	// Off the board with Delete, back with one undo, still a map.
	await page.evaluate(() => {
		type E = { getCurrentPageShapes(): { id: string; type: string }[]; select(...ids: string[]): void }
		const { editor } = window as unknown as { editor: E }
		editor.select(...editor.getCurrentPageShapes().filter((s) => s.type === 'node.skill').map((s) => s.id))
	})
	await page.keyboard.press('Delete')
	await expect.poll(() => skills(page)).toBe(0)
	await expect.poll(() => drawn(page)).toBe(0)
	await page.keyboard.press('ControlOrMeta+z')
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)
	await expect.poll(() => drawn(page)).toBeGreaterThan(0.05)

	// Back from Settings, where the choice is whole and says which it is.
	const board = page.url()
	await command(page, 'Open settings')
	await page.getByText('Extensions', { exact: true }).first().click()
	await page.getByText('Skill Trees', { exact: true }).last().click()
	const look = page.getByLabel('How trees look')
	await expect(look).toHaveText('Hexagons')
	expect(await look.locator('.lb-select__label').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
	await pick(look, { label: 'Bubbles' })
	await page.goto(board)
	await expect.poll(() => skills(page), { timeout: 20_000 }).toBe(NODES)
	await expect(page.locator('.lb-hexmap')).toHaveCount(0)
	await expect(page.locator('.lb-hexnode')).toHaveCount(0)
	const asBubbles = await picture()
	expect(asBubbles).not.toContain('image')
	expect(asBubbles.length).toBeGreaterThan(inPicture.length)
	expect(errors).toEqual([])
})

test('going back to a view puts its lines back on their corridors', async ({ page }) => {
	test.setTimeout(120_000)
	await showTree(page)
	const all = await entries(page)
	expect(all).toBeGreaterThan(0)
	await expect.poll(() => linesOffTheirWay(page)).toBe(0)
	for (const shown of [0, all, 0, all]) {
		await command(page, 'Show all nodes or only skill nodes')
		await expect.poll(() => entries(page), { timeout: 20_000 }).toBe(shown)
		await expect.poll(() => linesOffTheirWay(page)).toBe(0)
	}
})
