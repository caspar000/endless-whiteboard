import { expect, test } from '@playwright/test'
import {
	NOTE_EDITOR,
	backToList,
	createBoard,
	createNote,
	dblclickNode,
	gotoFresh,
	noteMarkdown,
	keepBoard,
	openBoard,
	openNodeMenu,
	openSettings,
	showSidebar,
	openBoardFromSidebar,
	skipFirstRunDemo,
	thumbnailSize,
	waitForStableHeight,
} from './helpers'

test.describe('canvas chrome', () => {
	test('several boards are selected and deleted in one go', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['Keep me', 'Bin one', 'Bin two']) {
			await createBoard(page, name)
			await backToList(page)
		}
		const card = (name: string) => page.locator('.lb-list__board', { hasText: name })

		await page.getByRole('button', { name: 'Select', exact: true }).click()
		// Clicking a card picks it rather than opening it.
		await card('Bin one').getByRole('button', { name: 'Select Bin one' }).click()
		await card('Bin two').locator('.lb-card__title').click()
		await expect(page.locator('.lb-home__header')).toBeVisible()
		await expect(page.getByRole('toolbar', { name: 'Selected boards' })).toContainText('2 boards selected')

		await page.getByRole('button', { name: 'Delete', exact: true }).click()
		await page.getByRole('button', { name: 'Delete 2 for good' }).click()
		await expect(card('Bin one')).toHaveCount(0)
		await expect(card('Bin two')).toHaveCount(0)
		await expect(card('Keep me')).toHaveCount(1)
		// Done: the cards open again.
		await expect(page.getByRole('toolbar', { name: 'Selected boards' })).toHaveCount(0)
	})

	test('the board list is searched by name', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['Trip planning', 'Café menu', 'Gym log']) {
			await createBoard(page, name)
			await backToList(page)
		}
		const cards = page.locator('.lb-list__board .lb-list__title')
		const search = page.getByRole('searchbox', { name: 'Search boards' })
		// Counted rather than assumed: the first run can leave a board of its own.
		await expect(cards.filter({ hasText: 'Gym log' })).toHaveCount(1)
		const all = await cards.count()

		// "/" goes to the search from anywhere on the page.
		await page.locator('.lb-home__header h1').click()
		await page.keyboard.press('/')
		await expect(search).toBeFocused()
		await page.keyboard.type('plan TRIP')
		await expect(cards).toHaveText(['Trip planning'])

		await search.fill('cafe')
		await expect(cards).toHaveText(['Café menu'])

		// Select all picks only the boards the search shows.
		await page.getByRole('button', { name: 'Select', exact: true }).click()
		await page.getByRole('button', { name: 'Select all shown' }).click()
		await expect(page.getByRole('toolbar', { name: 'Selected boards' })).toContainText('1 board selected')
		await page.getByRole('button', { name: 'Cancel' }).click()

		await search.fill('nothing like it')
		await expect(page.getByRole('status')).toContainText('No boards match “nothing like it”')
		await page.getByRole('button', { name: 'Clear search', exact: true }).first().click()
		await expect(cards).toHaveCount(all)

		await search.fill('gym')
		await expect(cards).toHaveText(['Gym log'])
		await search.press('Escape')
		await expect(search).toHaveValue('')
		await expect(cards).toHaveCount(all)
	})

	test('a middle click closes a board’s tab, as in a browser', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'First')
		await createBoard(page, 'Second')
		await openBoard(page, 'First')
		await backToList(page)
		await openBoard(page, 'Second')
		const tabs = page.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
		await expect(tabs).toHaveText(['First', 'Second'])

		await page.locator('.lb-tabs__tab', { hasText: 'First' }).click({ button: 'middle' })
		await expect(tabs).toHaveText(['Second'])
		// Closing a tab isn't deleting the board.
		await backToList(page)
		await expect(page.locator('.lb-list__board', { hasText: 'First' })).toHaveCount(1)
	})

	test('the tabs show on every page, All Boards first', async ({ page }) => {
		await gotoFresh(page)
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		const home = strip.getByRole('tab', { name: 'All Boards' })
		const board = strip.getByRole('tab', { name: /Home office shopping/ })
		await expect(board).toHaveAttribute('aria-selected', 'true')
		await expect(home).toHaveAttribute('aria-selected', 'false')

		await home.click()
		await expect(page.locator('.lb-home__header')).toBeVisible()
		await expect(home).toHaveAttribute('aria-selected', 'true')

		// Settings and Help keep the strip, with nothing in front, and a board is a click away.
		await openSettings(page)
		await expect(strip.getByRole('tab', { selected: true })).toHaveCount(0)
		await board.click()
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()
		await expect(board).toHaveAttribute('aria-selected', 'true')
	})

	test('“+” opens a New tab on the home screen, and the board picked there takes it', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'First')
		await createBoard(page, 'Second')
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		const labels = strip.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
		const front = strip.locator('.lb-tabs__tab--active .lb-tabs__label')
		await expect(labels).toHaveText(['First', 'Second'])

		await strip.getByRole('button', { name: 'New tab' }).click()
		await expect(page.locator('.lb-home__header')).toBeVisible()
		await expect(labels).toHaveText(['First', 'Second', 'New tab'])
		await expect(front).toHaveText('New tab')

		// A board made there opens in the New tab.
		await createBoard(page, 'Third')
		await expect(labels).toHaveText(['First', 'Second', 'Third'])

		// A board already open in another tab opens in the New tab too: a second tab on it.
		await strip.getByRole('button', { name: 'New tab' }).click()
		await page.locator('.lb-list__board', { hasText: 'First' }).getByText('First').click()
		await expect(front).toHaveText('First')
		await expect(labels).toHaveText(['First', 'Second', 'Third', 'First'])
	})

	test('a tab dragged along the row moves there, and keeps its place through a reload', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['First', 'Second', 'Third']) await createBoard(page, name)
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		const labels = strip.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
		await expect(labels).toHaveText(['First', 'Second', 'Third'])

		// Hovered first: that waits for the strip to stop sliding aside for the sidebar.
		await strip.locator('.lb-tabs__tab', { hasText: 'First' }).locator('.lb-tabs__label').hover()
		const to = (await strip.locator('.lb-tabs__tab', { hasText: 'Third' }).boundingBox())!
		await page.mouse.down()
		await page.mouse.move(to.x + to.width - 20, to.y + to.height / 2, { steps: 12 })
		await page.mouse.up()
		await expect(labels).toHaveText(['Second', 'Third', 'First'])
		// The drag ended on the label, and that was no click: the home screen is still in front.
		await expect(page.locator('.lb-home__header')).toBeVisible()

		await page.reload()
		await expect(labels).toHaveText(['Second', 'Third', 'First'])
	})

	test('a tab’s menu closes the tabs to its right, and the others', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['First', 'Second', 'Third']) await createBoard(page, name)
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		const labels = strip.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
		const menu = page.getByRole('menu', { name: 'Tab' })

		await strip.locator('.lb-tabs__tab', { hasText: 'Second' }).click({ button: 'right' })
		await menu.getByRole('menuitem', { name: 'Close tabs to the right' }).click()
		await expect(labels).toHaveText(['First', 'Second'])
		await expect(menu).toHaveCount(0)

		await strip.locator('.lb-tabs__tab', { hasText: 'Second' }).click({ button: 'right' })
		await menu.getByRole('menuitem', { name: 'Close other tabs' }).click()
		await expect(labels).toHaveText(['Second'])

		// Rename, from the menu of a tab behind, in its label where it is.
		await createBoard(page, 'Fourth')
		await strip.locator('.lb-tabs__tab', { hasText: 'Second' }).click({ button: 'right' })
		await menu.getByRole('menuitem', { name: 'Rename board' }).click()
		const input = strip.getByLabel('Board name')
		await input.fill('Renamed')
		await input.press('Enter')
		await expect(labels).toHaveText(['Renamed', 'Fourth'])
	})

	test('a tab splits with another from its menu, and Exit split ends it', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['First', 'Second']) await createBoard(page, name)
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		const focused = strip.locator('.lb-tabs__pane--focused .lb-tabs__label')
		const panes = page.locator('.lb-board-host.lb-pane:not([data-hidden])')

		await strip.locator('.lb-tabs__tab', { hasText: 'First' }).click({ button: 'right' })
		await page.getByRole('menu', { name: 'Tab' }).getByRole('menuitem', { name: 'Split with…' }).click()
		await page.getByRole('menu', { name: 'Split with' }).getByRole('menuitem', { name: 'Second' }).click()
		await expect(strip.getByRole('group', { name: 'Split: First and Second' })).toBeVisible()
		await expect(panes).toHaveCount(2)
		await expect(focused).toHaveText('First')
		await expect(page.locator('.lb-pane--focused .tl-canvas')).toBeVisible()

		// A press in the other pane focuses it, and its board takes the keys.
		const right = (await panes.nth(1).boundingBox())!
		await page.mouse.click(right.x + right.width / 2, right.y + right.height / 3)
		await expect(focused).toHaveText('Second')
		await expect(page).toHaveURL(/#\/board\//)

		// Both boards stay: moving the focus between panes leaves neither.
		await expect(page.locator('.lb-board-host')).toHaveCount(2)

		await strip.locator('.lb-tabs__pane', { hasText: 'Second' }).click({ button: 'right' })
		await page.getByRole('menu', { name: 'Tab' }).getByRole('menuitem', { name: 'Exit split' }).click()
		await expect(page.locator('.lb-pane')).toHaveCount(0)
		await expect(strip.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Second')
	})

	test('a split’s divider resizes its panes, and the split keeps through a reload', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		for (const name of ['First', 'Second']) await createBoard(page, name)
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		await strip.locator('.lb-tabs__tab', { hasText: 'First' }).click({ button: 'right' })
		await page.getByRole('menu', { name: 'Tab' }).getByRole('menuitem', { name: 'Split with…' }).click()
		await page.getByRole('menu', { name: 'Split with' }).getByRole('menuitem', { name: 'Second' }).click()

		const divider = page.getByRole('separator', { name: 'Resize the split' })
		await expect(divider).toHaveAttribute('aria-valuenow', '50')
		const area = (await page.locator('.lb-shell__content').boundingBox())!
		await divider.hover()
		await page.mouse.down()
		await page.mouse.move(area.x + area.width * 0.3, area.y + area.height / 2, { steps: 8 })
		await page.mouse.up()
		await expect(divider).toHaveAttribute('aria-valuenow', '30')
		const left = (await page.locator('.lb-board-host.lb-pane').first().boundingBox())!
		expect(left.width).toBeLessThan(area.width * 0.32)

		await page.reload()
		await expect(divider).toHaveAttribute('aria-valuenow', '30')
		await expect(page.locator('.lb-board-host.lb-pane:not([data-hidden])')).toHaveCount(2)
	})

	test('⌥-click opens a board beside the tab on screen, and a New tab in a pane takes the board picked in it', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Second')
		const strip = page.getByRole('tablist', { name: 'Open tabs' })
		await strip.getByRole('button', { name: 'New tab' }).click()
		await page.getByRole('button', { name: 'Open Second' }).click({ modifiers: ['Alt'] })
		await expect(strip.getByRole('group', { name: 'Split: New tab and Second' })).toBeVisible()
		await expect(strip.locator('.lb-tabs__pane--focused .lb-tabs__label')).toHaveText('Second')

		// The home screen in the other pane: a board picked there opens in that pane.
		await page.locator('.lb-pane--page').getByRole('button', { name: 'Open Home office shopping' }).click()
		await expect(strip.getByRole('group', { name: 'Split: Home office shopping and Second' })).toBeVisible()
		await expect(strip.locator('.lb-tabs__pane--focused .lb-tabs__label')).toHaveText('Home office shopping')
		await expect(page.locator('.lb-board-host.lb-pane:not([data-hidden])')).toHaveCount(2)
	})

	test('⌘-click on a board opens it in a tab behind the one on screen', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'First')
		const labels = page.locator('.lb-tabs__tab:has(.lb-tabs__close) .lb-tabs__label')
		await page.getByRole('button', { name: 'Open Home office shopping' }).click({ modifiers: ['ControlOrMeta'] })
		await expect(labels).toHaveText(['First', 'Home office shopping'])
		await expect(page.locator('.lb-home__header')).toBeVisible()
		await expect(page.getByRole('tab', { name: 'All Boards' })).toHaveAttribute('aria-selected', 'true')
	})

	test('only the eight boards last shown stay mounted', async ({ page }) => {
		test.setTimeout(180_000)
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		const names = Array.from({ length: 9 }, (_, i) => `Board ${i + 1}`)
		for (const name of names) await createBoard(page, name)
		// Board 1, shown longest ago, unmounts once its drain is done.
		await expect(page.locator('.lb-board-host')).toHaveCount(8, { timeout: 20_000 })
		await expect(page.locator('.lb-tabs__tab:has(.lb-tabs__close)')).toHaveCount(9)

		// Its tab is still there, and shows it again.
		await page.locator('.lb-tabs__tab', { hasText: /^Board 1$/ }).click()
		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Board 1')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .tl-canvas')).toBeVisible()
		await expect(page.locator('.lb-board-host')).toHaveCount(8, { timeout: 20_000 })
	})

	test('double-clicking empty canvas is tldraw\'s again, not a note', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.mouse.dblclick(560, 300)

		/*
		 * The app used to claim this gesture for a markdown note. It reads well in isolation and badly
		 * in practice: double-click means "act on the thing under the pointer", so every near-miss on a
		 * shape and every double-click to deselect left a note behind. Notes come from the dock now.
		 */
		expect(await countByType(page, 'node.markdown')).toBe(0)
		await expect.poll(async () => await countByType(page, 'text')).toBe(1)
	})

	test('markdown renders inline as you leave each line, keeping the source intact', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		await page.keyboard.type('# Chores')
		// Raw while the caret is on the line — that is what makes it *live* preview rather than a
		// deferred render.
		await expect(page.locator(NOTE_EDITOR)).toContainText('# Chores')

		await page.keyboard.press('Enter')
		await page.keyboard.type('first prose line')
		// The heading now renders: its `#` is gone from the text even though the source still has it.
		await expect(page.locator(NOTE_EDITOR)).not.toContainText('# Chores')
		await expect(page.locator(NOTE_EDITOR)).toContainText('Chores')

		await page.keyboard.press('Escape')
		// Asserted on the source, because that is what every other feature reads. The markup was hidden,
		// never removed.
		expect(await noteMarkdown(page)).toBe('# Chores\nfirst prose line')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body h1')).toHaveText('Chores')
	})

	test('list markers auto-continue, and an empty one leaves the list', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		await page.keyboard.type('# Shopping')
		await page.keyboard.press('Enter')
		// Only the first marker is typed; the rest are prefilled.
		await page.keyboard.type('- [ ] standing desk')
		await page.keyboard.press('Enter')
		await page.keyboard.type('desk lamp')
		await page.keyboard.press('Enter')
		await page.keyboard.type('rug')
		await page.keyboard.press('Enter')
		// Enter on the now-empty marker leaves the list.
		await page.keyboard.press('Enter')
		await page.keyboard.type('**Budget:** 3000 GEL')
		await page.keyboard.press('Enter')
		await page.keyboard.type('1. first')
		await page.keyboard.press('Enter')
		await page.keyboard.type('second')
		await page.keyboard.press('Escape')

		const md = await page.evaluate(
			() =>
				(window as unknown as { editor: EditorLike }).editor
					.getCurrentPageShapes()
					.find((s) => s.type === 'node.markdown')!.props.md
		)
		// A blank line after "rug" — leaving a list has to insert one, or the Budget line is a lazy
		// continuation of the last item and renders indented under the bullet.
		expect(md).toBe(
			'# Shopping\n- [ ] standing desk\n- [ ] desk lamp\n- [ ] rug\n\n**Budget:** 3000 GEL\n1. first\n2. second'
		)

		// Three tasks, an ordered list that counted up, and Budget outside the list.
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body input[type=checkbox]')).toHaveCount(3)
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body ol li')).toHaveCount(2)
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body ul strong')).toHaveCount(0)
	})

	test('a task shows only its checkbox, and plain bullets keep their marker', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.createShapes([
				{
					type: 'node.markdown',
					x: 100,
					y: 100,
					props: { w: 300, h: 160, md: '- [ ] task\n- plain', autoHeight: true },
				},
			])
		})

		// A checkbox *is* the item's marker, so a bullet beside it reads as two markers for one item. GFM
		// puts task items and plain bullets in the same <ul>, so this has to be per-item.
		const task = page.locator('.lb-board-host:not([data-hidden]) .lb-md__body li.task-list-item')
		const plain = page.locator('.lb-board-host:not([data-hidden]) .lb-md__body li:not(.task-list-item)')
		await expect(task).toHaveCount(1)
		await expect(plain).toHaveCount(1)
		expect(await task.evaluate((el) => getComputedStyle(el).listStyleType)).toBe('none')
		expect(await plain.evaluate((el) => getComputedStyle(el).listStyleType)).toBe('disc')
	})

	test('a task can be ticked straight from the preview, without entering the editor', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.createShapes([
				{
					type: 'node.markdown',
					x: 100,
					y: 100,
					props: { w: 300, h: 180, md: '# Chores\n- [ ] milk\n- [x] bread', autoHeight: true },
				},
			])
		})

		const readMd = () =>
			page.evaluate(
				() =>
					(window as unknown as { editor: EditorLike }).editor
						.getCurrentPageShapes()
						.find((s) => s.type === 'node.markdown')!.props.md
			)

		const boxes = page.locator('.lb-board-host:not([data-hidden]) .lb-md__task')
		await expect(boxes).toHaveCount(2)

		await boxes.first().click()
		await expect.poll(readMd).toBe('# Chores\n- [x] milk\n- [x] bread')

		// The second box unticks the one it belongs to — the mapping from checkbox to source line is by
		// position, so an off-by-one here would tick the wrong task.
		await boxes.nth(1).click()
		await expect.poll(readMd).toBe('# Chores\n- [x] milk\n- [ ] bread')

		// And ticking is not an edit gesture: the shape must not become selected or enter editing, or
		// every tick would fight the canvas.
		expect(
			await page.evaluate(() => {
				const editor = (window as unknown as { editor: EditorLike }).editor
				return {
					editing: editor.getEditingShapeId(),
					selected: editor.getSelectedShapeIds().length,
				}
			})
		).toEqual({ editing: null, selected: 0 })
	})

	test('the editor has Tab, formatting and list shortcuts', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		await page.keyboard.type('- milk')
		// Tab nests, Shift+Tab un-nests. In a note the canvas has nothing to tab to, and every outliner
		// binds Tab this way.
		await page.keyboard.press('Tab')
		await page.keyboard.press('Tab')
		await page.keyboard.press('Shift+Tab')
		// ⌘B wraps the word under the caret — no selecting first.
		await page.keyboard.press('ControlOrMeta+b')
		await page.keyboard.press('Escape')
		expect(await noteMarkdown(page)).toBe('  - **milk**')
	})

	test('a shortcut turns a whole selection into a checklist', async ({ page }) => {
		// Only possible because the editor is CodeMirror now: a selection can span lines, so a line-level
		// command can apply to all of them. The previous editor put one textarea on the caret's line and
		// could not express this at all.
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('milk')
		await page.keyboard.press('Enter')
		await page.keyboard.type('bread')
		await page.keyboard.press('Enter')
		await page.keyboard.type('rug')

		await page.keyboard.press('ControlOrMeta+a')
		await page.keyboard.press('ControlOrMeta+Shift+9')
		await page.keyboard.press('Escape')
		expect(await noteMarkdown(page)).toBe('- [ ] milk\n- [ ] bread\n- [ ] rug')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__task')).toHaveCount(3)
	})

	test('Tab indents every line of a selection at once', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.createShapes([
				{
					type: 'node.markdown',
					x: 100,
					y: 100,
					props: { w: 320, h: 120, md: '- one\n- two\n- three', autoHeight: true },
				},
			])
		})
		await dblclickNode(page, 'node.markdown')
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		await page.keyboard.press('ControlOrMeta+a')
		await page.keyboard.press('Tab')
		await page.keyboard.press('Escape')
		expect(await noteMarkdown(page)).toBe('  - one\n  - two\n  - three')
	})

	test('leaving a list inserts the blank line markdown needs', async ({ page }) => {
		// Without it the next paragraph is a *lazy continuation* of the last item and renders inside its
		// bullet. This is the behaviour that ruled out the editor library tried before CodeMirror: it binds
		// Enter at the highest precedence and registers first, so its version could not be overridden.
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('- [ ] rug')
		await page.keyboard.press('Enter')
		await page.keyboard.press('Enter')
		await page.keyboard.type('**Budget:** 3000 GEL')
		await page.keyboard.press('Escape')

		expect(await noteMarkdown(page)).toBe('- [ ] rug\n\n**Budget:** 3000 GEL')
		// And the paragraph really is outside the list.
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body ul strong')).toHaveCount(0)
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body > p strong')).toHaveText('Budget:')
	})

	test('one undo reverts a whole editing session', async ({ page }) => {
		// Escape has to be claimed *before* CodeMirror and tldraw both see it. tldraw otherwise treats the
		// same Escape as "clear selection", which marks a history stopping point — an empty entry that sat on
		// top of the undo stack, so the first ⌘Z after writing a note did nothing at all.
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('# Chores')
		await page.keyboard.press('Escape')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body h1')).toHaveText('Chores')

		/*
		 * Nothing between exiting and undoing: the point is that the *first* press does the work.
		 *
		 * The note itself survives, because drawing it and typing into it are now separate acts — it is
		 * the whole typing session that collapses to one entry, which is what this is about.
		 */
		await page.keyboard.press('ControlOrMeta+z')
		await expect.poll(async () => noteMarkdown(page)).toBe('')
		expect(await countByType(page, 'node.markdown')).toBe(1)
	})

	test('the caret starts at the end of an existing note, not the beginning', async ({ page }) => {
		// CodeMirror defaults the selection to offset 0, which made double-clicking a note and typing insert
		// the text *before* the content — `!# Existing note`.
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.createShapes([
				{
					type: 'node.markdown',
					x: 100,
					y: 100,
					props: { w: 320, h: 100, md: '# Existing note', autoHeight: true },
				},
			])
		})
		await dblclickNode(page, 'node.markdown')
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('!')
		await page.keyboard.press('Escape')
		expect(await noteMarkdown(page)).toBe('# Existing note!')
	})

	test('typing { opens a helper that builds the whole expression by mouse', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.updateDocumentSettings({
				meta: {
					...editor.getDocumentSettings().meta,
					'lifeboard:properties': [
						{ id: 'price', name: 'Price', type: 'financial', unit: 'GEL' },
						{ id: 'quality', name: 'Quality', type: 'rating' },
					],
				},
			})
		})

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('Total: ')
		await page.keyboard.type('{')

		/*
		 * The brace is the only key you have to know. It writes its own closer, opens the menu, and
		 * every step after it is clickable — which is what lets an expression be built with the mouse
		 * and typed straight through by anyone who has learnt it.
		 */
		// The same selectors the sticky's test uses, because it is now literally the same menu.
		const menu = page.locator('.lb-suggest')
		await expect(menu).toBeVisible()
		const labels = () => menu.locator('.lb-suggest__label').allTextContents()

		// First step: the verbs, then this shape's own properties.
		// Declaration order, not alphabetical: `sum` above `avg`, and `in` above `either` below.
		expect(await labels()).toEqual(['sum', 'count', 'avg', 'min', 'max', 'median', 'Price', 'Quality'])

		await menu.locator('.lb-suggest__row', { hasText: 'sum' }).first().click()
		// Second step: the property it acts on, ahead of the places to look.
		await expect.poll(labels).toEqual(['Price', 'Quality', 'in', 'out', 'either', 'frame', 'page'])

		await menu.locator('.lb-suggest__row', { hasText: 'Price' }).first().click()
		// Third step: only the places are left.
		await expect.poll(labels).toEqual(['in', 'out', 'either', 'frame', 'page'])

		await menu.locator('.lb-suggest__row', { hasText: 'either' }).first().click()
		await expect
			.poll(() => page.evaluate(() => document.querySelector('.cm-content')?.textContent))
			.toBe('Total: {sum Price either}')

		// And the finished expression is tinted, so it reads as one object rather than punctuation.
		await expect(page.locator('.cm-content .lb-expr-token')).toHaveText('{sum Price either}')
	})

	test('the same helper works inside a sticky, not just the note', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.updateDocumentSettings({
				meta: {
					...editor.getDocumentSettings().meta,
					'lifeboard:properties': [
						{ id: 'price', name: 'Price', type: 'financial', unit: 'GEL' },
						{ id: 'quality', name: 'Quality', type: 'rating' },
					],
				},
			})
			editor.createShapes([{ type: 'note', x: 260, y: 200 }])
			editor.setCamera({ x: 0, y: 0, z: 1 })
		})
		const at = await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			const note = editor.getCurrentPageShapes().find((s) => s.type === 'note')!
			const b = editor.getShapePageBounds(note.id)!
			return editor.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
		})
		await page.mouse.dblclick(at.x, at.y)
		const stickyEditor = page.locator('[contenteditable="true"]')
		await expect(stickyEditor).toBeFocused()

		await page.keyboard.type('Total ')
		await page.keyboard.type('{')

		/*
		 * A different editor entirely — the note is CodeMirror, this is tldraw's own ProseMirror — but
		 * the rules come from one shared module, so the menu is the same menu in the same order.
		 */
		const menu = page.locator('.lb-suggest')
		const labels = () => menu.locator('.lb-suggest__label').allTextContents()
		const expectSuggestions = async (expected: string[]) => {
			await expect(menu).toBeVisible()
			await expect(stickyEditor).toBeFocused()
			await expect.poll(labels).toEqual(expected)
		}

		/** What the sticky's text actually says — the ground truth behind the menu. */
		const richText = () =>
			page.evaluate(() => {
				const editor = (window as unknown as { editor: EditorLike }).editor
				const note = editor.getCurrentPageShapes().find((s) => s.type === 'note')!
				return JSON.stringify(note.props.richText)
			})

		/**
		 * Picks the highlighted entry, and waits for it to have landed *in the document*.
		 *
		 * This is the barrier the test needs, and waiting on the menu is not enough to provide it.
		 * tldraw mirrors rich-text edits through the shape store and briefly re-creates the editor
		 * inside the shape as it does; during that window the old menu is still mounted and reads
		 * correctly, while the new editor has no suggestion state yet — so a second `Enter` sent on the
		 * strength of the menu alone lands in the document as a newline and the sequence derails. The
		 * shape's own text is the one thing that cannot be stale.
		 */
		const pick = async (landed: string) => {
			await page.keyboard.press('Enter')
			await expect.poll(richText).toContain(landed)
		}

		await expectSuggestions([
			'sum',
			'count',
			'avg',
			'min',
			'max',
			'median',
			'Price',
			'Quality',
		])

		/*
		 * Keyboard, not clicks. Picking with the mouse works in the note but not yet here: the
		 * pointer-down blurs tldraw's editor and something downstream of that moves the caret out of
		 * the expression, so the menu closes mid-sequence. Known rough edge; the typed path is solid.
		 */
		await pick('sum')
		await expectSuggestions(['Price', 'Quality', 'in', 'out', 'either', 'frame', 'page'])
		await pick('Price')
		await expectSuggestions(['in', 'out', 'either', 'frame', 'page'])

		// The terminal step closes the expression, and the menu goes with it — the caret is past the
		// brace, so there is no open expression left to complete.
		await page.keyboard.press('ArrowDown')
		await page.keyboard.press('ArrowDown')
		await pick('either')
		await expect(menu).toBeHidden()
		await expect
			.poll(() =>
				page.evaluate(() => {
					const editor = (window as unknown as { editor: EditorLike }).editor
					const note = editor.getCurrentPageShapes().find((s) => s.type === 'note')!
					return JSON.stringify(note.props.richText)
				})
			)
			.toContain('Total {sum Price either}')

		// And the finished token is tinted here too.
		await expect(page.locator('.lb-expr-token')).toHaveText('{sum Price either}')
	})

	test('markdown markers hide once the caret leaves their line', async ({ page }) => {
		// The live-preview contract: the document is never transformed, only decorated — so the markers are
		// hidden from view while remaining in the source.
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			editor.createShapes([
				{
					type: 'node.markdown',
					x: 100,
					y: 100,
					props: {
						w: 340,
						h: 160,
						md: '# Heading\n\nsome **bold** text\n\n- [ ] a task\n- a bullet\n\ntail',
						autoHeight: true,
					},
				},
			])
		})
		await dblclickNode(page, 'node.markdown')
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		const editorText = () => page.locator(NOTE_EDITOR).innerText()
		// The caret lands on the last line, so every other line renders.
		expect(await editorText()).toContain('Heading')
		expect(await editorText()).not.toContain('# Heading')
		expect(await editorText()).not.toContain('**bold**')
		// A task's checkbox is a real control, and it replaces the bullet rather than joining it — one
		// checkbox for the task, one bullet for the plain item.
		await expect(page.locator('.lb-cm-task')).toHaveCount(1)
		await expect(page.locator('.lb-cm-bullet')).toHaveCount(1)

		// Move the caret onto the heading and its `#` comes back: that is what makes it *editable* rather
		// than merely rendered.
		await page.keyboard.press('ControlOrMeta+Home')
		await expect.poll(editorText).toContain('# Heading')

		// The source was untouched throughout — decorations are presentation only.
		await page.keyboard.press('Escape')
		expect(await noteMarkdown(page)).toBe(
			'# Heading\n\nsome **bold** text\n\n- [ ] a task\n- a bullet\n\ntail'
		)
	})

	test('double-clicking an existing note puts the caret straight in the text', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		// Make a note and leave it. Waiting for focus first is not optional: typing before the editor
		// has the caret sends the keystrokes to the canvas, where letters are tool shortcuts.
		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('# Existing note')
		await page.keyboard.press('Escape')
		await page.mouse.click(900, 620)

		const point = await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			const shape = editor.getCurrentPageShapes().find((s) => s.type === 'node.markdown')!
			const b = editor.getShapePageBounds(shape.id)!
			return editor.pageToScreen({ x: b.x + b.w / 2, y: b.y + 14 })
		})
		await page.mouse.dblclick(point.x, point.y)

		// One double-click is enough: tldraw focuses its own canvas container after React mounts the
		// editor, so without re-asserting focus the note looked active while keystrokes went nowhere
		// and you had to click a second time.
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()
		await page.keyboard.type('!')
		await page.keyboard.press('Escape')
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md__body h1')).toHaveText('Existing note!')
	})

	test('a note grows with its content, and a vertical drag pins the height', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await expect(page.locator(NOTE_EDITOR)).toBeFocused()

		const readNote = () =>
			page.evaluate(() => {
				const s = (window as unknown as { editor: EditorLike }).editor
					.getCurrentPageShapes()
					.find((x) => x.type === 'node.markdown')!
				return { h: Math.round(s.props.h as number), auto: s.props.autoHeight as boolean }
			})

		const before = await readNote()
		await page.keyboard.type('# Title')
		await page.keyboard.press('Enter')
		await page.keyboard.type('a line\n\nanother line\n\nand a third')
		await page.keyboard.press('Escape')

		// Editing and preview use different DOM (CodeMirror markers disappear in preview), and their
		// intrinsic heights differ. Wait for the preview before recording the derived height that redo
		// must return to; otherwise this can capture the editor's last measurement one frame too early.
		await expect(page.locator(NOTE_EDITOR)).toBeHidden()
		await waitForStableHeight(page, 'node.markdown')
		await expect.poll(async () => (await readNote()).h).toBeGreaterThan(before.h)
		expect((await readNote()).auto).toBe(true)

		// The height is a derived cache written with `history: 'ignore'`, so growing it must not have
		// added undo entries — one undo still reverts the whole editing session.
		const written = await noteMarkdown(page)
		await page.keyboard.press('ControlOrMeta+z')
		// One press, and every line typed is gone — not one press per height the note passed through.
		await expect.poll(async () => noteMarkdown(page)).toBe('')
		await page.keyboard.press('ControlOrMeta+Shift+z')
		await expect.poll(async () => noteMarkdown(page)).toBe(written)
		await waitForStableHeight(page, 'node.markdown')
		// Height is a derived cache, so redo must recompute a fitting value; it need not replay the
		// exact intermediate pixel measurement that happened to be present before undo.
		expect((await readNote()).h).toBeGreaterThan(before.h)

		// Dragging the bottom edge is an explicit request for a fixed height.
		//
		// Selection first, in its own step: the edge handle only exists once tldraw has rendered the
		// selection foreground, and the bottom edge is only where it looks once auto-height has stopped
		// adjusting. Computing the coordinates in the same breath as selecting made this flaky — the
		// drag landed a pixel or two outside the handle and translated the shape instead of resizing it.
		await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			const s = editor.getCurrentPageShapes().find((x) => x.type === 'node.markdown')!
			editor.select(s.id)
		})
		// Two frames for tldraw to render the selection foreground the handle lives in.
		await page.evaluate(
			() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
		)

		let settled = -1
		await expect
			.poll(async () => {
				const { h } = await readNote()
				const stable = h === settled
				settled = h
				return stable
			})
			.toBe(true)

		const handle = await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			const s = editor.getCurrentPageShapes().find((x) => x.type === 'node.markdown')!
			const b = editor.getShapePageBounds(s.id)!
			return editor.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h })
		})
		await page.mouse.move(handle.x, handle.y)
		await page.mouse.down()
		await page.mouse.move(handle.x, handle.y + 130, { steps: 8 })
		await page.mouse.up()

		await expect.poll(async () => (await readNote()).auto).toBe(false)
		expect((await readNote()).h).toBeGreaterThan(settled)
	})

	test('the context menu offers every node type so they stay discoverable', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		// Double-click is now "write", so right-click is what surfaces the other node types.
		await page.mouse.click(560, 300, { button: 'right' })
		for (const label of ['Add note', 'Add table']) {
			await expect(page.getByRole('menuitem', { name: label })).toBeVisible()
		}
		// Retired node types stay registered but must not be offered anywhere.
		await expect(page.getByRole('menuitem', { name: 'Add item' })).toHaveCount(0)
		await expect(page.getByRole('menuitem', { name: 'Add rollup' })).toHaveCount(0)

		await page.getByRole('menuitem', { name: 'Add table' }).click()
		expect(await countByType(page, 'node.table')).toBe(1)
	})

	test('double-clicking an existing node still edits it rather than offering to create', async ({
		page,
	}) => {
		await gotoFresh(page)
		// The demo board is full of nodes.
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-strip').first()).toBeVisible()

		const before = await countByType(page, 'node.markdown')
		const point = await page.evaluate(() => {
			const editor = (window as unknown as { editor: EditorLike }).editor
			// A rollup: the one remaining node type whose editor is a popover, so "did it edit rather
			// than create?" has an unambiguous answer on screen.
			const shape = editor.getCurrentPageShapes().find((s) => s.type === 'node.table')!
			const b = editor.getShapePageBounds(shape.id)!
			return editor.pageToScreen({ x: b.x + b.w / 2, y: b.y + 12 })
		})
		await page.mouse.dblclick(point.x, point.y)

		// It edits the node rather than creating a new one on top of it.
		await expect(page.locator('.lb-popover')).toBeVisible()
		expect(await countByType(page, 'node.markdown')).toBe(before)
	})

	test('the dock is four groups, and the sticky opens the making-marks one on n', async ({
		page,
	}) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const dock = page.locator('.lb-board-host:not([data-hidden]) .lb-dock')
		const order = await dock.evaluate((el) =>
			[...el.children].map((child) =>
				child.classList.contains('lb-dock__sep')
					? '|'
					: (child.getAttribute('data-testid')?.replace('tools.', '') ?? '?')
			)
		)
		// Getting around | making marks | looking | nodes. The node types are behind the picker, so the
		// dock's own shape no longer changes when an extension is installed — which is what lets the
		// digits below be assigned by position.
		expect(order).toEqual([
			// Select and Hand share a button, as do the pen and the eraser: a second press switches them
			// (canvas/toolCycles.ts). Hand's 2 and the eraser's 7 still work as keys.
			'select',
			'frame',
			'arrow',
			'|',
			'note',
			'draw',
			// The shapes button: not a tldraw tool (its map has one entry per geo kind), but the geo tool.
			'geo',
			'text',
			'asset',
			'|',
			'lb.relation-view',
			'lb.tracing',
			'lb.comments',
			'|',
			'?',
		])

		// The sticky is `5`, as it was before Hand and the eraser joined their pairs' buttons.
		await page.locator('.lb-board-host:not([data-hidden])').getByTestId('tools.select').click()
		await page.keyboard.press('5')
		await expect
			.poll(() =>
				page.evaluate(
					() => (window as unknown as { editor: EditorLike }).editor.getCurrentToolId()
				)
			)
			.toBe('note')

		// `n` is tldraw's own shortcut for it. The markdown node used to take that key, which silently
		// left two tools claiming it; it is `m` now.
		await page.locator('.lb-board-host:not([data-hidden])').getByTestId('tools.select').click()
		await page.keyboard.press('n')
		await expect
			.poll(() =>
				page.evaluate(
					() => (window as unknown as { editor: EditorLike }).editor.getCurrentToolId()
				)
			)
			.toBe('note')

		// And it really makes a sticky, not one of our nodes.
		await page.mouse.move(700, 420)
		await page.mouse.down()
		await page.mouse.up()
		await expect.poll(() => countByType(page, 'note')).toBe(1)
		await page.keyboard.press('Escape')

		await page.keyboard.press('Escape')
		await page.locator('.lb-board-host:not([data-hidden])').getByTestId('tools.select').click()
		await page.keyboard.press('m')
		await expect
			.poll(() =>
				page.evaluate(
					() => (window as unknown as { editor: EditorLike }).editor.getCurrentToolId()
				)
			)
			.toBe('node-markdown')
	})

	test('a frame is a transparent outline, and its colour is one swatch that opens a palette', async ({
		page,
	}) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const id = await page.evaluate(() => {
			const ed = (window as unknown as { editor: EditorLike }).editor
			const before = new Set(ed.getCurrentPageShapes().map((s) => s.id))
			// In view with room above: the toolbar and its palette float over the shape.
			ed.setCamera({ x: 0, y: 0, z: 1 })
			ed.createShapes([{ type: 'frame', x: 220, y: 380, props: { w: 380, h: 200, name: 'Group' } }])
			const made = ed.getCurrentPageShapes().find((s) => !before.has(s.id))!.id
			ed.select(made)
			return made
		})

		// No fill: you group things with a frame to say they belong together, not to hide the paper.
		const body = page.locator('.lb-board-host:not([data-hidden]) .tl-frame__body').first()
		await expect(body).toHaveAttribute('fill', 'transparent')
		// And a border thicker than tldraw's 1px default, since with no fill the border *is* the shape.
		expect(
			await body.evaluate((el) => Number.parseFloat(getComputedStyle(el).strokeWidth))
		).toBeGreaterThan(1)

		// One swatch, not a row — and a ring, because a frame paints no area.
		const swatch = page.locator('[data-testid="lb.color"]')
		await expect(swatch).toBeVisible()
		expect(await swatch.evaluate((el) => el.className)).toContain('lb-swatch--ring')

		// It opens a palette *above* the bar, the way the dock's pen button opens its settings row.
		await swatch.click()
		const palette = page.locator('.lb-seltb__palette')
		await expect(palette).toBeVisible()
		expect(await palette.locator('button').count()).toBeGreaterThan(5)
		const paletteBox = (await palette.boundingBox())!
		const swatchBox = (await swatch.boundingBox())!
		expect(paletteBox.y + paletteBox.height).toBeLessThanOrEqual(swatchBox.y + 2)

		await palette.locator('button[aria-label="Colour violet"]').click()
		await expect
			.poll(() =>
				page.evaluate((shapeId) => {
					const ed = (
						window as unknown as {
							editor: { getShape(id: string): { props: { color: string } } }
						}
					).editor
					return ed.getShape(shapeId).props.color
				}, id)
			)
			.toBe('violet')
		// Picking closes it, so the palette never outlives the choice.
		await expect(palette).toHaveCount(0)
	})

	test('the colour swatch is filled for a sticky and absent for a shape with no colour', async ({
		page,
	}) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const select = (spec: Record<string, unknown>) =>
			page.evaluate((shape) => {
				const ed = (window as unknown as { editor: EditorLike }).editor
				ed.setCamera({ x: 0, y: 0, z: 1 })
				const before = new Set(ed.getCurrentPageShapes().map((s) => s.id))
				ed.createShapes([shape])
				ed.select(ed.getCurrentPageShapes().find((s) => !before.has(s.id))!.id)
			}, spec)

		// A sticky's colour fills it, so a filled dot is the truth rather than a ring.
		await select({ type: 'note', x: 240, y: 400, props: {} })
		const swatch = page.locator('[data-testid="lb.color"]')
		await expect(swatch).toBeVisible()
		expect(await swatch.evaluate((el) => el.className)).not.toContain('lb-swatch--ring')

		// A table carries no colour style at all, so the control must not appear — that comes from
		// tldraw's own `getSharedStyles`, not from a list of shape types we maintain.
		await select({ type: 'node.table', x: 700, y: 400, props: { w: 280, h: 160 } })
		await expect(page.locator('[data-testid="lb.color"]')).toHaveCount(0)
	})

	test('a rectangle has a border colour and a fill colour, and starts transparent', async ({
		page,
	}) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const id = await page.evaluate(() => {
			const ed = (window as unknown as { editor: EditorLike }).editor
			ed.setCamera({ x: 0, y: 0, z: 1 })
			const before = new Set(ed.getCurrentPageShapes().map((s) => s.id))
			// In view with room above: the toolbar and its two palettes float over the shape.
			ed.createShapes([
				{ type: 'geo', x: 240, y: 380, props: { w: 300, h: 180, geo: 'rectangle' } },
			])
			const made = ed.getCurrentPageShapes().find((s) => !before.has(s.id))!.id
			ed.select(made)
			return made
		})

		/*
		 * `'none'` and an absent key both read as transparent — the rule `shapeFill.ts` documents. The
		 * sentinel exists because tldraw cannot delete a `meta` key through a partial, and because
		 * "explicitly transparent" has to be distinguishable from "never set".
		 */
		const readFill = () =>
			page.evaluate((shapeId) => {
				const ed = (
					window as unknown as {
						editor: {
							getShape(id: string): { props: { fill: string }; meta: Record<string, unknown> }
						}
					}
				).editor
				const shape = ed.getShape(shapeId)
				const raw = shape.meta['lifeboard:fillColor'] ?? null
				return { fill: shape.props.fill, colour: raw === 'none' ? null : raw }
			}, id)

		/** The raw key, for the one assertion that is about the sentinel itself. */
		const readRawFillMeta = () =>
			page.evaluate(
				(shapeId) =>
					(
						window as unknown as {
							editor: { getShape(id: string): { meta: Record<string, unknown> } }
						}
					).editor.getShape(shapeId).meta['lifeboard:fillColor'] ?? null,
				id
			)

		// Transparent by default — tldraw's own default fill style, and the state the control returns to.
		expect(await readFill()).toEqual({ fill: 'none', colour: null })

		// Two swatches now, not one: the border's and the fill's. With no fill the border swatch is a
		// ring, which is the existing rule and now reads as agreeing with the fill swatch beside it.
		const border = page.locator('[data-testid="lb.color"]')
		const fill = page.locator('[data-testid="lb.fill"]')
		await expect(border).toBeVisible()
		await expect(fill).toBeVisible()
		expect(await border.evaluate((el) => el.className)).toContain('lb-swatch--ring')
		expect(await fill.evaluate((el) => el.className)).toContain('lb-swatch--none')

		await fill.click()
		await page.locator('.lb-seltb__palette button[aria-label="Fill blue"]').click()
		await expect.poll(readFill).toEqual({ fill: 'fill', colour: 'blue' })

		// The border is untouched, which is the whole point: one colour each.
		expect(
			await page.evaluate((shapeId) => {
				const ed = (
					window as unknown as { editor: { getShape(id: string): { props: { color: string } } } }
				).editor
				return ed.getShape(shapeId).props.color
			}, id)
		).toBe('black')

		/*
		 * And the picture agrees. tldraw's GeoShapeBody draws the interior and the outline as two paths
		 * with independent colours, so what this checks is that they came out *different* — which is the
		 * whole claim, and was impossible before.
		 *
		 * The values are compared to each other rather than to hexes: `black` renders near-white on a
		 * dark canvas and near-black on a light one, and the suite's theme is whatever the machine
		 * running it prefers.
		 */
		const paths = page.locator(
			`.lb-board-host:not([data-hidden]) [data-shape-id="${id}"] svg path`
		)
		await expect
			.poll(async () => {
				const [fill, stroke] = [
					await paths.nth(0).getAttribute('fill'),
					await paths.nth(1).getAttribute('stroke'),
				]
				return { painted: fill !== null && fill !== 'transparent', differ: fill !== stroke }
			})
			.toEqual({ painted: true, differ: true })

		// Back to transparent, from the same palette.
		await fill.click()
		await page.locator('.lb-seltb__palette button[aria-label="No fill"]').click()
		await expect.poll(readFill).toEqual({ fill: 'none', colour: null })
		// Written out rather than deleted — see readFill above. This is the difference between a shape
		// told to be transparent and one nobody has touched, which is what stops a paste picking up the
		// dock's pending fill.
		await expect.poll(readRawFillMeta).toBe('none')
	})

	test('the selection toolbar shows one panel at a time', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		await page.evaluate(() => {
			const ed = (window as unknown as { editor: EditorLike }).editor
			ed.setCamera({ x: 0, y: 0, z: 1 })
			const before = new Set(ed.getCurrentPageShapes().map((s) => s.id))
			ed.createShapes([
				{ type: 'geo', x: 240, y: 380, props: { w: 300, h: 180, geo: 'rectangle' } },
			])
			ed.select(ed.getCurrentPageShapes().find((s) => !before.has(s.id))!.id)
		})

		const border = page.locator('[data-testid="lb.color"]')
		const fill = page.locator('[data-testid="lb.fill"]')
		// By accessible name, not `[title=…]`: tldraw's toolbar button renders its label through its own
		// tooltip machinery, so which attribute carries the string is not ours to assume.
		const more = page.locator('.lb-seltb').getByRole('button', { name: 'More options' })
		const palettes = page.locator('.lb-seltb__palette')
		const menu = page.locator('.lb-seltb__menu')

		// The colour palette, the fill palette and the `…` dropdown all float in the same place above the
		// bar, so two of them open at once overlap and neither can be read. Opening one closes the other.
		await border.click()
		await expect(palettes).toHaveCount(1)
		await expect(border).toHaveAttribute('aria-expanded', 'true')

		await fill.click()
		await expect(palettes).toHaveCount(1)
		await expect(fill).toHaveAttribute('aria-expanded', 'true')
		await expect(border).toHaveAttribute('aria-expanded', 'false')

		await more.click()
		await expect(menu).toHaveCount(1)
		await expect(palettes).toHaveCount(0)

		await border.click()
		await expect(menu).toHaveCount(0)
		await expect(palettes).toHaveCount(1)

		// And the same button again is still a plain toggle.
		await border.click()
		await expect(palettes).toHaveCount(0)
	})

	test('the shape tool offers border and fill, and the next shape takes both', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const host = page.locator('.lb-board-host:not([data-hidden])')
		// The shapes button is not a tldraw tool, so it has no `tools.` id — it is found by its label.
		await host.getByRole('button', { name: 'Shapes', exact: true }).click()

		// The expansion stacks: kinds and the border palette on one row, the fill palette on the next.
		const expand = host.locator('.lb-expand--stack')
		await expect(expand).toBeVisible()
		await expect(expand.locator('.lb-expand__row')).toHaveCount(2)

		await expand.getByRole('button', { name: 'Colour violet' }).click()
		await expand.getByRole('button', { name: 'Fill green' }).click()

		await page.mouse.move(360, 380)
		await page.mouse.down()
		await page.mouse.move(620, 540, { steps: 8 })
		await page.mouse.up()

		await expect
			.poll(() =>
				page.evaluate(() => {
					const ed = (
						window as unknown as {
							editor: {
								getCurrentPageShapes(): {
									type: string
									props: { color?: string; fill?: string }
									meta: Record<string, unknown>
								}[]
							}
						}
					).editor
					const shape = ed.getCurrentPageShapes().find((s) => s.type === 'geo')
					if (!shape) return null
					return {
						border: shape.props.color,
						fill: shape.props.fill,
						colour: shape.meta['lifeboard:fillColor'] ?? null,
					}
				})
			)
			// The fill colour is not a style prop — it cannot ride on `setStyleForNextShapes` — so this
			// is what proves the geo util's creation hook applied the dock's pending choice.
			.toEqual({ border: 'violet', fill: 'fill', colour: 'green' })
	})

	test('rounded corners reach both frames and images, and can be turned off', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		// On by default at `sm`: a slight radius is the look this exists for.
		await expect(page.locator('html')).toHaveAttribute('data-roundness', 'sm')

		await page.evaluate(async () => {
			const ed = (window as unknown as { editor: EditorLike }).editor
			ed.setCamera({ x: 0, y: 0, z: 1 })
			ed.createShapes([{ type: 'frame', x: 120, y: 300, props: { w: 300, h: 180, name: 'F' } }])
			const c = document.createElement('canvas')
			c.width = 180
			c.height = 120
			const x = c.getContext('2d')!
			x.fillStyle = '#d92b2b'
			x.fillRect(0, 0, 180, 120)
			const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
			await (
				window as unknown as { editor: { putExternalContent(o: unknown): Promise<void> } }
			).editor.putExternalContent({
				type: 'files',
				files: [new File([blob], 'i.png', { type: 'image/png' })],
				point: { x: 700, y: 380 },
			})
		})

		const frame = page.locator('.lb-board-host:not([data-hidden]) .tl-frame__body').first()
		// The shape's own container, not the `.tl-image-container` inside it: cropping resizes the inner
		// one to the whole image, so only this element is the picture you can actually see.
		const image = page
			.locator(
				'.lb-board-host:not([data-hidden]) .tl-shape[data-shape-type="image"] > .tl-html-container'
			)
			.first()
		await expect(image).toBeVisible()

		// `rx` on the frame's rect, `border-radius` on the image's container — one variable reaches both.
		const radii = () =>
			Promise.all([
				frame.evaluate((el) => getComputedStyle(el).rx),
				image.evaluate((el) => getComputedStyle(el).borderTopLeftRadius),
				// Clipping as well as rounding, or a photo's own corners poke out of the rounded box.
				image.evaluate((el) => getComputedStyle(el).overflow),
			])
		expect(await radii()).toEqual(['6px', '6px', 'hidden'])

		// The scale moves both together, and `off` is genuinely square.
		await page.evaluate(() => {
			document.documentElement.dataset.roundness = 'xl'
		})
		expect(await radii()).toEqual(['24px', '24px', 'hidden'])
		await page.evaluate(() => {
			document.documentElement.dataset.roundness = 'off'
		})
		expect(await radii()).toEqual(['0px', '0px', 'hidden'])
	})

	test('the canvas has dotted paper and no style panel', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		// Dotted paper: rendered as the canvas background so it pans and zooms with the board.
		const paper = page.locator('.lb-paper')
		await expect(paper).toBeVisible()
		await expect(paper.locator('pattern')).not.toHaveCount(0)

		// The dots are anchored in page space, so panning must move the pattern offset.
		const before = await firstDotOffset(page)
		await page.evaluate(() => {
			;(window as unknown as { editor: EditorLike }).editor.setCamera({ x: 137, y: 61, z: 1 })
		})
		await expect.poll(() => firstDotOffset(page)).not.toBe(before)

		// The top-right colour/opacity panel is gone.
		await expect(page.locator('.tlui-style-panel')).toHaveCount(0)
	})
})

test.describe('home screen', () => {
	test('shows a sidebar with a live count and starred boards under Favourites', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Second board')

		await showSidebar(page)
		const sidebar = page.locator('.lb-sidebar')
		await expect(sidebar.getByRole('button', { name: /All Boards 2/ })).toBeVisible()
		await expect(page.locator('.lb-card')).toHaveCount(2)
		// It floats, held off the window edge, rather than being docked to it.
		await expect.poll(async () => (await sidebar.boundingBox())?.x).toBe(12)
		expect((await sidebar.boundingBox())?.y).toBe(12)

		// The empty section teaches the feature without inventing a placeholder favourite.
		const favourites = sidebar.locator('.lb-sidebar__favorites')
		await expect(favourites.getByText('Star a board to keep it here.')).toBeVisible()
		await expect(favourites.locator('.lb-sidebar__item')).toHaveCount(0)

		const card = page.locator('.lb-card', { hasText: 'Second board' })
		await card.hover()
		await card.getByRole('button', { name: 'Favourite Second board' }).click()

		await expect(favourites).toBeVisible()
		await expect(favourites.getByText('Star a board to keep it here.')).toHaveCount(0)
		await expect(favourites.getByRole('button', { name: 'Second board', exact: true })).toBeVisible()
		await expect(favourites.locator('.lb-sidebar__item')).toHaveCount(1)

		// The library row counts it too.
		await expect(sidebar.getByRole('button', { name: 'Favourites 1' })).toBeVisible()

		// Clicking a favourite opens that board directly.
		await favourites.getByRole('button', { name: 'Second board', exact: true }).click()
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()
		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText(
			'Second board'
		)
	})

	test('favourite state survives a reload', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		const card = page.locator('.lb-card').first()
		await card.hover()
		await card.getByRole('button', { name: /^Favourite / }).click()
		await expect(page.locator('.lb-sidebar__favorites .lb-sidebar__item')).toHaveCount(1)

		await page.reload()
		await expect(page.locator('.lb-sidebar__favorites .lb-sidebar__item')).toHaveCount(1)
	})

	test('collapses out of the way, remembers it, and remembers the All Boards disclosure', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Second board')

		await showSidebar(page)
		const sidebar = page.locator('.lb-sidebar')
		const reopen = page.getByRole('button', { name: 'Expand sidebar' })
		const boardList = sidebar.getByRole('navigation', { name: 'Boards', exact: true })
		// A row each; every row also has its own colour-and-icon button.
		await expect(boardList.locator('.lb-sidebar__item--board')).toHaveCount(2)

		// Collapsed, the panel slides away and a round button takes its place.
		await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click()
		await expect(sidebar).toHaveClass(/lb-sidebar--collapsed/)
		await expect(sidebar).toHaveAttribute('inert', '')
		await expect(reopen).toBeVisible()

		await page.reload()
		await expect(sidebar).toHaveClass(/lb-sidebar--collapsed/)
		await reopen.click()
		await expect(sidebar).not.toHaveClass(/lb-sidebar--collapsed/)
		await expect(sidebar).toHaveCSS('width', '264px')

		await sidebar.getByRole('button', { name: 'Collapse All Boards' }).click()
		await expect(sidebar.getByRole('navigation', { name: 'Boards', exact: true })).toHaveCount(0)
		await page.reload()
		await expect(sidebar.getByRole('button', { name: 'Expand All Boards' })).toBeVisible()
		await expect(sidebar.getByRole('navigation', { name: 'Boards', exact: true })).toHaveCount(0)
	})

	test('starts collapsed and overlays an expanded sidebar on narrow screens', async ({ page }) => {
		// Narrow but not a phone: below 768px the sidebar is the phone's menu card (phone.spec.ts).
		await page.setViewportSize({ width: 900, height: 800 })
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		const sidebar = page.locator('.lb-sidebar')
		await expect(sidebar).toHaveClass(/lb-sidebar--collapsed/)

		await page.getByRole('button', { name: 'Expand sidebar' }).click()
		await expect(sidebar).toHaveCSS('width', '264px')
		await expect(page.locator('.lb-sidebar__scrim')).toBeVisible()

		await page.locator('.lb-sidebar__scrim').click({ position: { x: 690, y: 400 } })
		await expect(sidebar).toHaveClass(/lb-sidebar--collapsed/)
		await expect(page.locator('.lb-sidebar__scrim')).not.toBeVisible()
	})

	test('board cards show a thumbnail of the board once it has been closed', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Sketch')
		await openBoard(page, 'Sketch')

		await page.evaluate(() => {
			;(window as unknown as { editor: EditorLike }).editor.createShapes([
				{
					type: 'node.markdown',
					x: 0,
					y: 0,
					props: { w: 320, h: 160, md: '# Thumbnail me' },
				},
			])
		})
		await expect(page.locator('.lb-board-host:not([data-hidden]) .lb-md')).toHaveCount(1)
		await backToList(page)

		// The thumbnail is drawn from the live editor once the board is off screen, so it appears shortly
		// after leaving rather than instantly.
		const card = page.locator('.lb-card', { hasText: 'Sketch' })
		await expect
			.poll(async () => card.locator('.lb-card__image').count(), { timeout: 15_000 })
			.toBe(1)

		// A real image, not a zero-byte placeholder.
		const size = await card.locator('.lb-card__image').evaluate((img) => {
			const el = img as HTMLImageElement
			return { w: el.naturalWidth, h: el.naturalHeight }
		})
		expect(size.w).toBeGreaterThan(50)
		expect(size.h).toBeGreaterThan(50)

		// And it stays put. A second export used to run from the editor's unmount path, while the board
		// was hidden for the persistence drain, and overwrote this one with a version missing every node
		// background and font — previews looked right for about a second and then decayed.
		const bytes = await thumbnailBytes(page)
		expect(bytes.length).toBeGreaterThan(0)
		await page.waitForTimeout(3000)
		expect(await thumbnailBytes(page)).toEqual(bytes)
	})

	test('a board opened and closed without a change keeps its preview', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page, 'Unchanged')
		await openBoard(page, 'Unchanged')
		await page.evaluate(() => {
			;(window as unknown as { editor: EditorLike }).editor.createShapes([
				{ type: 'geo', x: 0, y: 0, props: { w: 300, h: 200 } },
			])
		})
		await backToList(page)
		await expect.poll(() => previewDrawnAt(page, 'Unchanged'), { timeout: 15_000 }).toBeGreaterThan(0)
		const drawn = await previewDrawnAt(page, 'Unchanged')

		// A new editor, as after a reload: it starts from the stored preview rather than drawing again.
		await page.reload()
		await openBoard(page, 'Unchanged')
		await backToList(page)
		await page.waitForTimeout(4_000)
		expect(await previewDrawnAt(page, 'Unchanged')).toBe(drawn)

		// A change is drawn.
		await openBoard(page, 'Unchanged')
		await page.evaluate(() => {
			;(window as unknown as { editor: EditorLike }).editor.createShapes([
				{ type: 'geo', x: 400, y: 0, props: { w: 300, h: 200 } },
			])
		})
		await backToList(page)
		await expect.poll(() => previewDrawnAt(page, 'Unchanged'), { timeout: 15_000 }).toBeGreaterThan(drawn)
	})

	test('the board title can be renamed by double-clicking its tab', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		const title = page.locator('.lb-tabs__tab--active .lb-tabs__label')
		await expect(title).toHaveText('Home office shopping')
		await title.dblclick()

		const input = page.getByLabel('Board name')
		await expect(input).toBeFocused()
		await input.fill('Autumn shopping')
		await input.press('Enter')

		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText(
			'Autumn shopping'
		)

		// The rename is persisted, not just local to the tab strip.
		await backToList(page)
		await expect(page.locator('.lb-card', { hasText: 'Autumn shopping' })).toHaveCount(1)
	})

	test('renaming on the tab can be abandoned with Escape', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		await page.locator('.lb-tabs__tab--active .lb-tabs__label').dblclick()
		const input = page.getByLabel('Board name')
		await input.fill('Discard me')
		await input.press('Escape')

		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText(
			'Home office shopping'
		)
	})

	test('an unopened board shows a placeholder rather than a broken image', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		// Created through the index without ever opening it, so it has no thumbnail.
		await page.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve) => {
				const req = indexedDB.open('lifeboard-kv')
				req.onsuccess = () => resolve(req.result)
			})
			const boards = await new Promise<{ id: string }[]>((resolve) => {
				const q = db.transaction('kv', 'readonly').objectStore('kv').get('boards')
				q.onsuccess = () => resolve(q.result ?? [])
			})
			const now = Date.now()
			await new Promise<void>((resolve) => {
				const tx = db.transaction('kv', 'readwrite')
				tx.objectStore('kv').put(
					[...boards, { id: 'never-opened', name: 'Untouched', createdAt: now, updatedAt: now }],
					'boards'
				)
				tx.oncomplete = () => resolve()
			})
			db.close()
		})
		await page.reload()

		const card = page.locator('.lb-card', { hasText: 'Untouched' })
		await expect(card.locator('.lb-card__placeholder')).toBeVisible()
		await expect(card.locator('.lb-card__image')).toHaveCount(0)
	})

	test('deleting a board also removes its thumbnail', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		const card = page.locator('.lb-card').first()
		await expect
			.poll(async () => card.locator('.lb-card__image').count(), { timeout: 15_000 })
			.toBe(1)
		// One in each theme.
		await expect.poll(() => countThumbnails(page)).toBe(2)

		await card.hover()
		await card.getByRole('button', { name: 'Delete', exact: true }).click()
		await card.getByRole('button', { name: 'Delete for good' }).click()
		await expect(page.locator('.lb-card')).toHaveCount(0)

		// Left behind, the thumbnail would be an orphaned blob nothing can ever reach again.
		await expect.poll(() => countThumbnails(page)).toBe(0)
	})
})

test.describe('theme', () => {
	test('the toggle applies a theme, survives a reload, and re-themes the canvas', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		const html = page.locator('html')
		await openSettings(page, 'Appearance')

		await page.getByRole('button', { name: 'Light' }).click()
		await expect(html).toHaveAttribute('data-theme', 'light')

		// The preference has to outlive the tab, or the toggle is a per-session curiosity.
		await page.reload()
		await expect(html).toHaveAttribute('data-theme', 'light')

		// tldraw follows through its own user preference, not the `colorScheme` prop.
		await backToList(page)
		await createBoard(page)
		await expect(page.locator('.tl-container.tl-theme__light')).toBeVisible()

		await backToList(page)
		await openSettings(page, 'Appearance')
		await page.getByRole('button', { name: 'Dark', exact: true }).click()
		await expect(html).toHaveAttribute('data-theme', 'dark')
	})

	test('system follows the OS, without a reload', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' })
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		const html = page.locator('html')
		// 'system' is the default, so the OS preference should already be showing.
		await expect(html).toHaveAttribute('data-theme', 'light')

		await page.emulateMedia({ colorScheme: 'dark' })
		await expect(html).toHaveAttribute('data-theme', 'dark')

		// Pinning a theme has to stop the app tracking the OS.
		await openSettings(page, 'Appearance')
		await page.getByRole('button', { name: 'Light' }).click()
		await page.emulateMedia({ colorScheme: 'dark' })
		await expect(html).toHaveAttribute('data-theme', 'light')
	})

	test('a preview is drawn in both themes at once, so switching theme draws nothing', async ({ page }) => {
		// Pinned so the switch below is a real change of the *resolved* theme: Playwright emulates a
		// light OS, so the default 'system' already resolves to light.
		await page.emulateMedia({ colorScheme: 'light' })
		await gotoFresh(page)
		// Leaves the demo board with its tab closed, so its editor is *not* mounted: the home screen
		// draws it off screen.
		await skipFirstRunDemo(page)
		await createBoard(page, 'Still open')

		await openBoard(page, 'Still open')
		await createNote(page)
		await page.locator(NOTE_EDITOR).fill('Something to preview')
		await backToList(page)

		// 'Still open' has a mounted (though hidden) editor, so it is drawn from that. Were its shapes
		// read as hidden as their board is, this would silently be blank paper, which is why the size
		// floor matters.
		for (const name of ['Still open', 'Home office shopping']) {
			for (const theme of ['light', 'dark'] as const) {
				await expect.poll(() => thumbnailSize(page, name, theme), { timeout: 15_000 }).toBeGreaterThan(2_000)
			}
		}
		// The dark one is dark all through, though the app was light while it was drawn: the paper in
		// its corner and the note card in its middle.
		const pixels = (theme: 'light' | 'dark') =>
			page.evaluate(
				async ([name, theme]) => {
					const db = await new Promise<IDBDatabase>((resolve) => {
						const req = indexedDB.open('lifeboard-kv')
						req.onsuccess = () => resolve(req.result)
					})
					const get = (key: string) =>
						new Promise<unknown>((resolve) => {
							const q = db.transaction('kv', 'readonly').objectStore('kv').get(key)
							q.onsuccess = () => resolve(q.result)
						})
					const boards = (await get('boards')) as { id: string; name: string }[]
					const stored = (await get(`thumb:${theme}:${boards.find((b) => b.name === name)!.id}`)) as {
						type: string
						bytes: ArrayBuffer
					}
					db.close()
					const bitmap = await createImageBitmap(new Blob([stored.bytes], { type: stored.type }))
					const canvas = document.createElement('canvas')
					canvas.width = bitmap.width
					canvas.height = bitmap.height
					const context = canvas.getContext('2d')!
					context.drawImage(bitmap, 0, 0)
					const at = (x: number, y: number) => {
						const [r = 0, g = 0, b = 0] = context.getImageData(x, y, 1, 1).data
						return (r + g + b) / 3
					}
					return { corner: at(2, 2), middle: at(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2)) }
				},
				['Still open', theme] as const
			)
		const light = await pixels('light')
		const dark = await pixels('dark')
		expect(light.corner).toBeGreaterThan(200)
		expect(light.middle).toBeGreaterThan(200)
		expect(dark.corner).toBeLessThan(60)
		expect(dark.middle).toBeLessThan(60)

		const before = await thumbnailBytes(page)
		await openSettings(page, 'Appearance')
		await page.getByRole('button', { name: 'Dark', exact: true }).click()
		await backToList(page)
		// The cards show their dark pictures straight away, and nothing is drawn again.
		await expect(page.locator('.lb-card__image')).toHaveCount(2)
		await page.waitForTimeout(3_000)
		expect(await thumbnailBytes(page)).toEqual(before)
	})

	test('a board drawn off screen follows the app theme, not the canvas’s last one', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' })
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		// The canvas remembers its own colour scheme; leave it on dark while the app says light, with no
		// board open to be told otherwise.
		await page.evaluate(() => {
			const key = 'TLDRAW_USER_DATA_v3'
			const data = JSON.parse(localStorage.getItem(key) ?? 'null')
			if (data) localStorage.setItem(key, JSON.stringify({ ...data, user: { ...data.user, colorScheme: 'dark' } }))
			localStorage.setItem('lifeboard:theme', 'light')
		})
		await page.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve) => {
				const req = indexedDB.open('lifeboard-kv')
				req.onsuccess = () => resolve(req.result)
			})
			const store = db.transaction('kv', 'readwrite').objectStore('kv')
			await new Promise<IDBValidKey[]>((resolve) => {
				const q = store.getAllKeys()
				q.onsuccess = () => resolve(q.result)
			}).then((keys) => keys.filter((k) => String(k).startsWith('thumb:')).forEach((k) => store.delete(k)))
			db.close()
		})
		await page.reload()

		await expect
			.poll(() => thumbnailSize(page, 'Home office shopping', 'light'), { timeout: 15_000 })
			.toBeGreaterThan(2_000)
		// The paper around the board, a corner pixel: light, not the dark canvas.
		const corner = await page.locator('.lb-card__image').first().evaluate(async (img: HTMLImageElement) => {
			await img.decode()
			const canvas = document.createElement('canvas')
			canvas.width = img.naturalWidth
			canvas.height = img.naturalHeight
			const context = canvas.getContext('2d')!
			context.drawImage(img, 0, 0)
			const [r = 0, g = 0, b = 0] = context.getImageData(2, 2, 1, 1).data
			return (r + g + b) / 3
		})
		expect(corner).toBeGreaterThan(200)
	})

	test('re-picking the theme already showing keeps the thumbnails', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' })
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		await createNote(page)
		await page.locator(NOTE_EDITOR).fill('Something to preview')
		await backToList(page)
		const before = await countThumbnails(page)
		expect(before).toBeGreaterThan(0)

		// 'system' already resolves to light here, so pinning light changes the stored preference but
		// not a single pixel — throwing away every preview for that would be gratuitous.
		await openSettings(page, 'Appearance')
		await page.getByRole('button', { name: 'Light' }).click()
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

		await expect.poll(() => countThumbnails(page)).toBe(before)
	})
})

test.describe('extensions', () => {
	test('a card opens the extension’s own page, and the switch there reaches the dock', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		await openSettings(page, 'Extensions')
		// One card per extension the composition root ships (`apps/web/src/extensions.ts`). Deliberately
		// a literal: this number is *supposed* to change when an extension is added, because "Settings
		// lists every extension this build has" is the thing being asserted.
		await expect(page.locator('.lb-extmarket__card')).toHaveCount(13)

		// The card is the way in — the switch alone can't answer "what is this?".
		await page.getByRole('button', { name: 'Markdown notes', exact: true }).click()
		await expect(page).toHaveURL(/#\/settings\/extensions\/lifeboard\.note-markdown$/)
		await expect(page.getByRole('heading', { level: 1, name: 'Markdown notes' })).toBeVisible()
		// Derived from the manifest, not written twice: the node type it contributes.
		await expect(page.locator('.lb-extpage__item', { hasText: 'Note' })).toHaveCount(1)

		await page.getByRole('checkbox', { name: 'Enable Markdown notes' }).uncheck()

		// The point of the switch: the tool leaves every creation surface — including the node picker,
		// which reads the *visible* definitions rather than all of them.
		await backToList(page)
		await createBoard(page)
		await openNodeMenu(page)
		await expect(
			page.locator('.lb-board-host:not([data-hidden])').getByTestId('tools.node-markdown')
		).toHaveCount(0)

		// And the preference outlives the tab, like every other one.
		await page.reload()
		await backToList(page)
		await openSettings(page, 'Extensions')
		const card = page.locator('.lb-extmarket__card', { hasText: 'Markdown notes' })
		await expect(card).toHaveAttribute('data-off', 'true')

		await card.getByRole('checkbox').check()
		await expect(card).not.toHaveAttribute('data-off', 'true')
	})

	test('an extension page links back to the list, and a dead id says so', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		await page.goto('/#/settings/extensions/lifeboard.book-reader')
		await expect(page.getByRole('heading', { level: 1, name: 'Books' })).toBeVisible()
		// The file types it claims, straight off its manifest.
		await expect(page.locator('.lb-extpage__item', { hasText: '.epub' })).toHaveCount(1)

		await page.getByRole('button', { name: 'All extensions' }).click()
		await expect(page).toHaveURL(/#\/settings\/extensions$/)
		await expect(page.locator('.lb-extmarket__card')).toHaveCount(13)

		// A link from a build that had an extension this one doesn't must not render a blank page.
		await page.goto('/#/settings/extensions/someone.else')
		await expect(page.getByText('No extension with the id')).toBeVisible()
	})
})

test.describe('canvas grid', () => {
	/** Scoped to the visible board: inactive tabs keep their hidden editors, each with its own paper. */
	const ourPaper = (page: import('@playwright/test').Page) =>
		page.locator('.lb-board-host:not([data-hidden]) .lb-paper')
	const nativeGrid = (page: import('@playwright/test').Page) =>
		page.locator('.lb-board-host:not([data-hidden]) .tl-grid')

	/** Evaluated whole, in-page: the editor itself cannot cross the serialisation boundary. */
	const gridMode = (page: import('@playwright/test').Page) =>
		page.evaluate(
			() =>
				(
					window as unknown as { editor: { getInstanceState(): { isGridMode?: boolean } } }
				).editor.getInstanceState().isGridMode === true
		)

	async function openCanvasSettings(page: import('@playwright/test').Page) {
		await backToList(page)
		await openSettings(page, 'Canvas')
	}
	async function openDemoBoard(page: import('@playwright/test').Page) {
		await openBoardFromSidebar(page, /Home office/)
	}

	test('defaults to our grid, with snapping off', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		await expect(ourPaper(page)).toHaveCount(1)
		await expect(nativeGrid(page)).toHaveCount(0)
		expect(await gridMode(page)).toBe(false)
	})

	test('every open tab paints its own grid, not the first one it finds', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		// Three boards open at once. The shell keeps an editor mounted per tab, so all three papers share
		// one document — which is what made the SVG pattern ids collide.
		for (let i = 0; i < 2; i++) {
			await backToList(page)
			await page.getByRole('button', { name: 'New board' }).first().click()
			await expect(page.locator('.tl-canvas:visible')).toBeVisible()
			// Something on each, or leaving it for the next would delete the untitled board (DARK-12).
			await keepBoard(page)
		}

		expect(await page.locator('.lb-paper').count()).toBeGreaterThanOrEqual(3)

		// Ids must be unique. A duplicate resolves to whichever copy is first in document order — and
		// since inactive boards are `visibility: hidden`, its dots paint nothing, so the visible board
		// silently loses its grid.
		const ids = await page
			.locator('pattern[id*="lb-paper-dots"]')
			.evaluateAll((els) => els.map((el) => el.id))
		expect(ids.length).toBeGreaterThan(0)
		expect(new Set(ids).size).toBe(ids.length)

		// And each tab in turn must resolve to a pattern inside its *own* svg, with dots actually painted.
		// The boards' tabs only, which are the ones with a close button: All Boards leads home.
		const tabs = await page.locator('.lb-tabs__tab:has(.lb-tabs__close)').all()
		for (let i = 0; i < tabs.length; i++) {
			await tabs[i]!.click()
			await expect(page.locator('.tl-canvas:visible')).toBeVisible()
			const result = await page.evaluate(() => {
				const svg = document.querySelector('.lb-board-host:not([data-hidden]) .lb-paper')
				const ref = svg
					?.querySelector('rect')
					?.getAttribute('fill')
					?.match(/#(.+)\)/)?.[1]
				const target = ref ? document.getElementById(ref) : null
				const circle = target?.querySelector('circle')
				return {
					ownPattern: target ? svg!.contains(target) : false,
					visibility: circle ? getComputedStyle(circle).visibility : null,
				}
			})
			expect(result.ownPattern).toBe(true)
			expect(result.visibility).toBe('visible')
		}
	})

	test('input reaches only the board you can see, not every open tab', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await createBoard(page)

		// A shape on the first board, made while it is the visible one.
		await page.evaluate(() => {
			;(window as unknown as { editor: EditorLike }).editor.createShapes([
				{ type: 'geo', x: 120, y: 120 },
			])
		})

		await backToList(page)
		await page.getByRole('button', { name: 'New board' }).first().click()
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()
		await expect(page.locator('.lb-board-host')).toHaveCount(2)

		/*
		 * tldraw binds its clipboard listeners, keyboard shortcuts and document events to the
		 * *document*, gated on one flag: `isFocused`. `autoFocus` defaults to true, so every mounted
		 * tab set that flag on its own instance and nothing ever cleared it — a hidden board is never
		 * blurred by anything. One ⌘V pasted into every open board, and one ⌘Z undid all of them.
		 */
		expect(
			await page.evaluate(() => document.querySelectorAll('.tl-container__focused').length)
		).toBe(1)

		await page.evaluate(async () => {
			const c = document.createElement('canvas')
			c.width = 40
			c.height = 40
			const ctx = c.getContext('2d')!
			ctx.fillStyle = '#f00'
			ctx.fillRect(0, 0, 40, 40)
			const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
			const data = new DataTransfer()
			data.items.add(new File([blob], 'x.png', { type: 'image/png' }))
			document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
		})

		// One image, in the visible board — the second host, whose tab was opened last.
		await expect
			.poll(() =>
				page.evaluate(() =>
					[...document.querySelectorAll('.lb-board-host')].map(
						(h) => h.querySelectorAll('.tl-shape img').length
					)
				)
			)
			.toEqual([0, 1])

		// And undo, pressed here, must not reach back into the board behind this one.
		const hiddenGeo = () =>
			page.evaluate(
				() =>
					document.querySelectorAll(
						'.lb-board-host[data-hidden] .tl-shape[data-shape-type="geo"]'
					).length
			)
		expect(await hiddenGeo()).toBe(1)
		await page.keyboard.press('ControlOrMeta+z')
		// The visible board loses its paste…
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						document.querySelectorAll('.lb-board-host:not([data-hidden]) .tl-shape img').length
				)
			)
			.toBe(0)
		// …and the hidden one keeps everything it had.
		expect(await hiddenGeo()).toBe(1)

		// `window.editor` follows the board you are looking at, so a console or a test never drives an
		// invisible one. Before this it was whichever board mounted last, which on a restored session
		// is not the board on screen.
		const handleIsVisible = await page.evaluate(() => {
			const editor = (window as unknown as { editor: { getContainer(): HTMLElement } }).editor
			return editor.getContainer().closest('.lb-board-host')?.hasAttribute('data-hidden') === false
		})
		expect(handleIsVisible).toBe(true)
	})

	test('grid style, grid visibility and snapping are independent, and persist', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		// Switching to the canvas's own (Classic) grid must not switch snapping on with it — that coupling
		// is the whole reason the grid is drawn from the Background slot rather than the canvas's own.
		await openCanvasSettings(page)
		await page.getByRole('button', { name: 'Classic', exact: true }).click()
		await openDemoBoard(page)
		await expect(nativeGrid(page)).toHaveCount(1)
		await expect(ourPaper(page)).toHaveCount(0)
		expect(await gridMode(page)).toBe(false)

		// And snapping must not draw a second grid on top of the one already showing.
		await openCanvasSettings(page)
		await page.getByLabel('Snap to grid').check()
		await openDemoBoard(page)
		await expect(nativeGrid(page)).toHaveCount(1)
		expect(await gridMode(page)).toBe(true)

		// Hiding the grid leaves snapping alone.
		await openCanvasSettings(page)
		await page.getByLabel('Grid', { exact: true }).uncheck()
		await openDemoBoard(page)
		await expect(ourPaper(page)).toHaveCount(0)
		await expect(nativeGrid(page)).toHaveCount(0)
		expect(await gridMode(page)).toBe(true)

		// All three are app-wide preferences, so they outlive the tab — unlike tldraw's own per-board
		// flag, which is what let one board end up with a grid the others did not have.
		await page.reload()
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()
		await expect(ourPaper(page)).toHaveCount(0)
		await expect(nativeGrid(page)).toHaveCount(0)
		expect(await gridMode(page)).toBe(true)
	})

	test('snapping actually snaps a drag to the grid', async ({ page }) => {
		await gotoFresh(page)
		await expect(page.locator('.tl-canvas:visible')).toBeVisible()

		// A plain geo shape drags predictably; a node card's body handles its own text.
		const id = await page.evaluate(() => {
			const ed = (window as unknown as { editor: EditorLike }).editor
			const before = new Set(ed.getCurrentPageShapes().map((s) => s.id))
			ed.createShapes([
				{ type: 'geo', x: 1400, y: 1400, props: { w: 100, h: 100, geo: 'rectangle', fill: 'solid' } },
			])
			ed.setCamera({ x: -1300, y: -1300, z: 1 })
			return ed.getCurrentPageShapes().find((s) => !before.has(s.id))!.id
		})

		const dragBy = async (dx: number) => {
			const p = await page.evaluate((shapeId) => {
				const ed = (window as unknown as { editor: EditorLike }).editor
				ed.select(shapeId)
				const b = ed.getShapePageBounds(shapeId)!
				return ed.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
			}, id)
			await page.mouse.move(p.x, p.y)
			await page.mouse.down()
			await page.mouse.move(p.x + dx, p.y, { steps: 10 })
			await page.mouse.up()
		}

		const shapeX = () =>
			page.evaluate(
				(shapeId) =>
					(window as unknown as { editor: { getShape(id: string): { x: number } } }).editor.getShape(
						shapeId
					).x,
				id
			)

		// 23px is deliberately not a multiple of the 10px grid step.
		await dragBy(23)
		const free = await shapeX()
		expect(free % 10).not.toBe(0)

		await openCanvasSettings(page)
		await page.getByLabel('Snap to grid').check()
		await openDemoBoard(page)

		await dragBy(23)
		const snapped = await shapeX()
		expect(snapped).not.toBe(free)
		expect(snapped % 10).toBe(0)
	})
})

// --- helpers ---------------------------------------------------------------

async function countByType(page: import('@playwright/test').Page, type: string): Promise<number> {
	return page.evaluate(
		(t) =>
			(window as unknown as { editor: EditorLike }).editor
				.getCurrentPageShapes()
				.filter((s) => s.type === t).length,
		type
	)
}

/** The dot pattern's first circle offset, which encodes the camera position. */
async function firstDotOffset(page: import('@playwright/test').Page): Promise<string> {
	return page
		.locator('.lb-paper circle')
		.first()
		.getAttribute('cx')
		.then((v) => v ?? '')
}

/** When the board's light preview was last stored (persistence/thumbnails.ts), or 0 if it has none. */
async function previewDrawnAt(page: import('@playwright/test').Page, name: string): Promise<number> {
	return page.evaluate(async (name) => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open('lifeboard-kv')
			req.onsuccess = () => resolve(req.result)
		})
		const get = (key: string) =>
			new Promise<unknown>((resolve) => {
				const q = db.transaction('kv', 'readonly').objectStore('kv').get(key)
				q.onsuccess = () => resolve(q.result)
			})
		const boards = (await get('boards')) as { id: string; name: string }[]
		const id = boards.find((b) => b.name === name)?.id
		const drawnAt = id ? await get(`thumbAt:light:${id}`) : undefined
		db.close()
		return typeof drawnAt === 'number' ? drawnAt : 0
	}, name)
}

/** Sizes of every stored thumbnail, sorted — a cheap fingerprint for "did these change?". */
async function thumbnailBytes(page: import('@playwright/test').Page): Promise<number[]> {
	return page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open('lifeboard-kv')
			req.onsuccess = () => resolve(req.result)
		})
		const store = () => db.transaction('kv', 'readonly').objectStore('kv')
		const keys = await new Promise<IDBValidKey[]>((resolve) => {
			const q = store().getAllKeys()
			q.onsuccess = () => resolve(q.result)
		})
		const sizes: number[] = []
		for (const key of keys.filter((k) => String(k).startsWith('thumb:'))) {
			// Stored as { type, bytes } (platform/WebPlatformAdapter.ts), or as a Blob by an older version.
			const asBlob = (v: unknown): Blob | undefined => v instanceof Blob ? v : v && typeof v === 'object' && 'bytes' in v ? new Blob([(v as unknown as { bytes: ArrayBuffer }).bytes], { type: (v as unknown as { type: string }).type }) : undefined
			const blob = await new Promise<Blob | undefined>((resolve) => {
				const q = store().get(key)
				q.onsuccess = () => resolve(asBlob(q.result))
			})
			sizes.push(blob?.size ?? 0)
		}
		db.close()
		return sizes.sort((a, b) => a - b)
	})
}


async function countThumbnails(page: import('@playwright/test').Page): Promise<number> {
	return page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((resolve) => {
			const req = indexedDB.open('lifeboard-kv')
			req.onsuccess = () => resolve(req.result)
		})
		const keys = await new Promise<IDBValidKey[]>((resolve) => {
			const q = db.transaction('kv', 'readonly').objectStore('kv').getAllKeys()
			q.onsuccess = () => resolve(q.result)
		})
		db.close()
		return keys.filter((k) => String(k).startsWith('thumb:')).length
	})
}

interface EditorLike {
	getCurrentPageShapes(): { id: string; type: string; props: Record<string, unknown> }[]
	getShapePageBounds(id: string): { x: number; y: number; w: number; h: number } | undefined
	pageToScreen(p: { x: number; y: number }): { x: number; y: number }
	getEditingShapeId(): string | null
	getDocumentSettings(): { meta: Record<string, unknown> }
	updateDocumentSettings(settings: { meta: Record<string, unknown> }): void
	setCamera(c: { x: number; y: number; z: number }): unknown
	createShapes(s: unknown[]): unknown
	select(...ids: string[]): unknown
	getSelectedShapeIds(): string[]
	getCurrentToolId(): string
}
