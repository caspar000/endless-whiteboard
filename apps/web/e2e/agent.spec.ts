import { expect, test, type Page } from '@playwright/test'
import { WebSocketServer, type WebSocket } from 'ws'
import type {} from '../src/desktop/api'
import { gotoFresh, openSettings, skipFirstRunDemo } from './helpers'

/**
 * The agent bridge, end to end: a real WebSocket server in this process drives the real app through
 * the real protocol, and the operations run against a live tldraw editor.
 *
 * This is the half the MCP server package cannot test. Its own suite covers the server side with a
 * fake app; this covers the app side with a fake server. Between them the wire is exercised from
 * both ends — and here the assertions are about the *board*, which is the only thing that finally
 * matters: did a node actually appear, is the relation one a table could follow, does ⌘Z undo an
 * agent's work the way it undoes a person's.
 */

const TOKEN = 'e2e-token'
const NOTE = 'node.markdown'

interface Manifest {
	id: string
	title: string
	description: string
	readOnly: boolean
	inputSchema: unknown
}

type OperationResult =
	| { ok: true; data: unknown; images?: { mediaType: string; data: string }[] }
	| { ok: false; error: string }

/** Stands in for `packages/mcp-server`: accepts the handshake and relays operation calls. */
class FakeServer {
	private readonly wss: WebSocketServer
	private client: WebSocket | null = null
	private nextId = 1
	private readonly pending = new Map<number, (result: OperationResult) => void>()
	private connected!: () => void

	manifest: Manifest[] = []
	readonly prompts: { text: string; context?: { looking?: string[] } }[] = []
	/** Every frame the app sent that isn't about operations. */
	readonly asked: Record<string, unknown>[] = []
	/** Set for a host with an agent of its own, which answers the handshake with this. */
	agents: object[] | null = null
	readonly ready = new Promise<void>((resolve) => {
		this.connected = resolve
	})

	private constructor(wss: WebSocketServer) {
		this.wss = wss
		this.wss.on('connection', (socket) => {
			socket.on('message', (raw) => {
				const message = JSON.parse(raw.toString()) as Record<string, unknown>
				if (message.type === 'hello') {
					if (message.token !== TOKEN) {
						socket.send(JSON.stringify({ type: 'rejected', reason: 'bad token' }))
						socket.close()
						return
					}
					this.client = socket
					this.manifest = message.operations as Manifest[]
					socket.send(JSON.stringify(this.agents ? { type: 'welcome', version: 9, chat: true } : { type: 'welcome', version: 1 }))
					if (this.agents) this.send({ type: 'agents', agents: this.agents })
					this.connected()
				} else if (message.type === 'result') {
					const resolve = this.pending.get(message.id as number)
					if (resolve) {
						this.pending.delete(message.id as number)
						resolve(message.result as OperationResult)
					}
				} else if (message.type === 'prompt') {
					this.prompts.push(message as unknown as (typeof this.prompts)[number])
					this.asked.push(message)
				} else if (message.type === 'manifest') {
					this.manifest = message.operations as Manifest[]
				} else {
					this.asked.push(message)
				}
			})
		})
	}

	static async start(): Promise<{ server: FakeServer; port: number }> {
		const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
		await new Promise<void>((resolve) => wss.once('listening', () => resolve()))
		const address = wss.address()
		const port = address && typeof address === 'object' ? address.port : 0
		return { server: new FakeServer(wss), port }
	}

	send(frame: object): void {
		this.client?.send(JSON.stringify(frame))
	}

	/** Calls an operation and returns its result. Fails the test rather than hanging silently. */
	async invoke(operation: string, args: Record<string, unknown> = {}): Promise<OperationResult> {
		const socket = this.client
		if (!socket) throw new Error('The app has not connected yet')
		const id = this.nextId++
		return new Promise<OperationResult>((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new Error(`${operation} never answered`)),
				30_000
			)
			this.pending.set(id, (result) => {
				clearTimeout(timer)
				resolve(result)
			})
			socket.send(JSON.stringify({ type: 'invoke', id, operation, args }))
		})
	}

	/** Calls an operation and asserts it succeeded, returning the data. */
	async run(operation: string, args: Record<string, unknown> = {}): Promise<unknown> {
		const result = await this.invoke(operation, args)
		if (!result.ok) throw new Error(`${operation} failed: ${result.error}`)
		return result.data
	}

	/** Answers the last prompt. */
	answer(text: string): void {
		for (const event of [{ kind: 'text', text }, { kind: 'done' }]) this.client?.send(JSON.stringify({ type: 'chat', event }))
	}

	async close(): Promise<void> {
		this.client?.close()
		await new Promise<void>((resolve) => this.wss.close(() => resolve()))
	}
}

/**
 * Switches the bridge on for this origin and reloads so it connects.
 *
 * Written straight to localStorage rather than through Settings → Agents: the panel is covered by
 * its own concerns, and driving a form here would make every assertion below depend on that UI.
 */
async function enableBridge(page: Page, port: number): Promise<void> {
	await page.evaluate(
		({ token, agentPort }) => {
			localStorage.setItem('lifeboard:agentEnabled', 'true')
			localStorage.setItem('lifeboard:agentToken', token)
			localStorage.setItem('lifeboard:agentPort', String(agentPort))
		},
		{ token: TOKEN, agentPort: port }
	)
	await page.reload()
}

/** Shapes of a type on the *visible* board, read from the live editor. */
async function countShapes(page: Page, type: string): Promise<number> {
	return page.evaluate((shapeType) => {
		const editor = (window as unknown as { editor?: { getCurrentPageShapes(): { type: string }[] } })
			.editor
		if (!editor) throw new Error('window.editor is not exposed')
		return editor.getCurrentPageShapes().filter((s) => s.type === shapeType).length
	}, type)
}

/** What the desktop app's preload script puts on the page. */
async function asDesktopApp(page: Page, port: number) {
	await page.addInitScript(
		([agentPort, token]) => {
			window.lifeboardDesktop = {
				version: '0.2.0',
				onCommand: () => () => {},
				onFullScreen: () => () => {},
				closeWindow: () => {},
				agentHost: {
					onState: (listener) => {
						listener({ state: 'ready', port: agentPort, token })
						return () => {}
					},
					restart: () => {},
					chooseCommand: () => {},
					resetCommand: () => {},
				},
			}
		},
		[port, TOKEN] as const
	)
}

test.describe('the agent bridge', () => {
	let server: FakeServer
	let port: number

	test.beforeEach(async () => {
		const started = await FakeServer.start()
		server = started.server
		port = started.port
	})

	test.afterEach(async () => {
		await server.close()
	})

	test('connects, announces its operations, and builds a board end to end', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)

		// --- the handshake ---
		await server.ready
		const ids = server.manifest.map((op) => op.id)
		expect(ids).toContain('board.create')
		expect(ids).toContain('node.insert')
		expect(ids).toContain('relation.connect')
		// Read-only hints survive the wire, which is what an MCP client shows the agent.
		expect(server.manifest.find((op) => op.id === 'board.list')?.readOnly).toBe(true)
		expect(server.manifest.find((op) => op.id === 'node.insert')?.readOnly).toBe(false)

		// --- a board, from nothing ---
		const board = (await server.run('board.create', { name: 'Agent board' })) as { id: string }
		expect(board.id).toBeTruthy()
		await expect(page.locator('.lb-tabs__tab--active .lb-tabs__label')).toHaveText('Agent board')

		// --- two nodes, with text ---
		const desk = (await server.run('node.insert', { type: NOTE, text: '# Standing desk' })) as {
			id: string
			label: string
		}
		const chair = (await server.run('node.insert', { type: NOTE, text: '# Desk chair' })) as {
			id: string
		}
		expect(desk.label).toBe('Standing desk')
		// They are really on the canvas, not merely in a response.
		expect(await countShapes(page, NOTE)).toBe(2)

		// --- a property, and a value on one of them ---
		await server.run('property.create', { name: 'Price', type: 'number' })
		const written = (await server.run('property.set', {
			shapeId: desk.id,
			property: 'Price',
			value: '2399',
		})) as { value: unknown }
		// Sent as text, stored as a number — the agent should see that it was understood.
		expect(written.value).toBe(2399)

		// --- a relation ---
		const relation = (await server.run('relation.connect', {
			from: desk.id,
			to: chair.id,
		})) as { id: string }
		expect(relation.id).toBeTruthy()
		expect(await countShapes(page, 'arrow')).toBe(1)

		// --- reading it back ---
		const found = (await server.run('node.find', { query: 'desk' })) as { matched: number }
		expect(found.matched).toBe(2)

		const listed = (await server.run('relation.list')) as {
			matched: number
			relations: { from: { label: string }; to: { label: string } }[]
		}
		expect(listed.matched).toBe(1)
		expect(listed.relations[0]).toMatchObject({
			from: { label: 'Standing desk' },
			to: { label: 'Desk chair' },
		})

		const summed = (await server.run('board.query', {
			property: 'Price',
			op: 'sum',
		})) as { value: number }
		expect(summed.value).toBe(2399)
	})

	/**
	 * The board's own shapes, and looking at the result.
	 *
	 * Both need a real browser and neither can be faked: a text shape's width comes from *measuring*
	 * the text, and `view.look` runs tldraw's exporter over the real canvas. The unit tests cover
	 * which shapes get chosen; this covers whether pixels come back.
	 */
	test('draws tldraw’s own shapes and can look at what it drew', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready

		await server.run('board.create', { name: 'Looking board' })

		const types = (await server.run('node.types')) as { type: string; builtIn: boolean }[]
		expect(types.filter((entry) => entry.builtIn).map((entry) => entry.type)).toContain('text')

		// The shape that started all this: an agent asked for plain text and was told the type did
		// not exist.
		const caption = (await server.run('node.insert', {
			type: 'text',
			text: 'Q3 plan',
			x: 200,
			y: 200,
		})) as { id: string; label: string; w: number }
		expect(await countShapes(page, 'text')).toBe(1)
		expect(caption.label).toBe('Q3 plan')
		// Measured, not declared — a text shape that kept tldraw's 8px default would be invisible.
		expect(caption.w).toBeGreaterThan(20)

		await server.run('node.insert', { type: 'note', text: 'A sticky', x: 500, y: 200 })
		expect(await countShapes(page, 'note')).toBe(1)

		// And now look at it. A real render through tldraw's exporter, in a real browser.
		const looked = await server.invoke('view.look', { size: 400 })
		expect(looked.ok).toBe(true)
		if (!looked.ok) return
		expect(looked.images?.[0]?.mediaType).toBe('image/png')
		// A PNG, not an empty string: the first bytes of base64-encoded PNG magic.
		expect(looked.images?.[0]?.data.startsWith('iVBOR')).toBe(true)
		expect(looked.data).toMatchObject({ shapes: 2 })

		// And what the person can actually see, which crops to the window rather than to the shapes.
		const onScreen = await server.invoke('view.look', { region: 'viewport', size: 300 })
		expect(onScreen.ok).toBe(true)
		if (!onScreen.ok) return
		expect(onScreen.images?.[0]?.data.startsWith('iVBOR')).toBe(true)

		// A picture on the board, looked at on its own. This is the case the whole thing exists for —
		// an agent can read an image shape's position and property values and still have no idea what
		// it depicts. The render has to go back through the app's own asset store to resolve the
		// bytes, which is why this is worth an end-to-end test rather than a unit one.
		const picture = (await server.run('node.image', {
			url: `${page.url().split('#')[0]}icon-192.png`,
			x: 900,
			y: 200,
		})) as { id: string }
		const looksAt = await server.invoke('view.look', { shapeIds: [picture.id], size: 300 })
		expect(looksAt.ok).toBe(true)
		if (!looksAt.ok) return
		expect(looksAt.images?.[0]?.data.startsWith('iVBOR')).toBe(true)
		// Big enough to be a picture of something: a render that failed to resolve the asset comes
		// back as a near-empty PNG of a placeholder box.
		expect(looksAt.images?.[0]?.data.length ?? 0).toBeGreaterThan(2000)

		// What the user is pointing at, which is the other half of "look at these".
		await server.run('view.select', { shapeIds: [caption.id] })
		const selection = (await server.run('view.selection')) as {
			selected: number
			shapes: { id: string }[]
		}
		expect(selection.selected).toBe(1)
		expect(selection.shapes[0]?.id).toBe(caption.id)
	})

	test('shows a cursor on the board while it works', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready

		await server.run('board.create', { name: 'Presence board' })
		await server.run('node.insert', { type: NOTE, text: 'Standing desk' })

		// The cursor says what just happened and rings what it happened to — the difference between
		// watching someone work and shapes changing on their own.
		const cursor = page.locator('.lb-agent-cursor')
		await expect(cursor).toBeVisible()
		await expect(cursor.locator('.lb-agent-cursor__verb')).toHaveText(/Adding/)
		await expect(cursor.locator('.lb-agent-cursor__op')).toHaveText('node.insert')
		await expect(page.locator('.lb-agent-ring')).toHaveCount(1)

		// And it goes away on its own, rather than leaving a marker on the board.
		await expect(cursor).toBeHidden({ timeout: 10_000 })
	})

	test('an agent’s work is undoable, one operation at a time', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready

		await server.run('board.create', { name: 'Undo board' })
		const first = (await server.run('node.insert', { type: NOTE, text: 'One' })) as { id: string }
		const second = (await server.run('node.insert', { type: NOTE, text: 'Two' })) as { id: string }
		await server.run('relation.connect', { from: first.id, to: second.id })

		expect(await countShapes(page, 'arrow')).toBe(1)
		expect(await countShapes(page, NOTE)).toBe(2)

		// The whole point of running agent writes through the live editor: a human watching can take
		// them back the same way they take back their own.
		await page.locator('.lb-board-host:not([data-hidden]) .tl-canvas').click({ position: { x: 5, y: 5 } })
		await page.keyboard.press('ControlOrMeta+z')
		await expect.poll(() => countShapes(page, 'arrow')).toBe(0)
		// One stopping point per operation — the notes are still there.
		expect(await countShapes(page, NOTE)).toBe(2)

		await page.keyboard.press('ControlOrMeta+z')
		await expect.poll(() => countShapes(page, NOTE)).toBe(1)
	})

	test('reports failures the agent can act on, and keeps working afterwards', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready

		// No board open yet: the operation must say what to do rather than failing opaquely.
		const noBoard = await server.invoke('node.find')
		expect(noBoard.ok).toBe(false)
		if (!noBoard.ok) expect(noBoard.error).toContain('board.open')

		await server.run('board.create', { name: 'Recovery board' })

		// An unknown node type names the ones that exist.
		const badType = await server.invoke('node.insert', { type: 'node.nonsense' })
		expect(badType.ok).toBe(false)
		if (!badType.ok) expect(badType.error).toContain(NOTE)

		// A required argument that was not sent.
		const missing = await server.invoke('property.set', { shapeId: 'x', property: 'Price' })
		expect(missing.ok).toBe(false)
		if (!missing.ok) expect(missing.error).toContain('value')

		// Deleting a board still refuses without confirmation.
		const boards = (await server.run('board.list')) as { id: string }[]
		const refused = await server.invoke('board.delete', { boardId: boards[0]!.id, confirm: false })
		expect(refused.ok).toBe(false)
		expect(((await server.run('board.list')) as unknown[]).length).toBe(boards.length)

		// And the connection is still healthy after all of that.
		const inserted = await server.invoke('node.insert', { type: NOTE, text: 'Still working' })
		expect(inserted.ok).toBe(true)
		expect(await countShapes(page, NOTE)).toBe(1)
	})

	/**
	 * The consent surface. Everything else here talks to the bridge directly, which is the right way
	 * to test the wire — but the switch in Settings is what a person actually uses to grant this, so
	 * it gets driven the way they drive it.
	 */
	test('is granted from Settings → Agents, and read-only restricts what is offered', async ({
		page,
	}) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		// Off by default: nothing has been granted, so nothing connects.
		await openSettings(page, 'Agents')
		const allow = page.getByLabel('Allow agent access')
		const readOnly = page.getByLabel('Read-only')
		await expect(allow).not.toBeChecked()

		// The port and token have to be right before switching on, or there is nothing to connect to.
		await page.getByLabel('Port').fill(String(port))
		await page.getByLabel('Token').fill(TOKEN)
		await readOnly.check()
		await allow.check()

		await server.ready
		const ids = server.manifest.map((op) => op.id)
		expect(ids).toContain('board.list')
		// Withheld, not merely refused — an agent should not see a tool it cannot use.
		expect(ids).not.toContain('node.insert')
		expect(server.manifest.every((op) => op.readOnly)).toBe(true)

		// And the gate holds even if the server asks for something it was never offered.
		const refused = await server.invoke('node.insert', { type: NOTE, text: 'nope' })
		expect(refused.ok).toBe(false)
		if (!refused.ok) expect(refused.error).toContain('read-only')

		// The grant survives a reload — it is a preference, not a session.
		await page.reload()
		await openSettings(page, 'Agents')
		await expect(page.getByLabel('Allow agent access')).toBeChecked()
		await expect(page.getByLabel('Read-only')).toBeChecked()

		// Turning read-only off widens what is offered, without touching the connection switch.
		await page.getByLabel('Read-only').uncheck()
		await expect
			.poll(() => server.manifest.map((op) => op.id))
			.toContain('node.insert')
	})

	test('refuses a bad token, and the app offers nothing', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)

		await page.evaluate(
			({ agentPort }) => {
				localStorage.setItem('lifeboard:agentEnabled', 'true')
				localStorage.setItem('lifeboard:agentToken', 'wrong-token')
				localStorage.setItem('lifeboard:agentPort', String(agentPort))
			},
			{ agentPort: port }
		)
		await page.reload()

		// The server never accepts the handshake, so nothing is ever offered.
		await page.waitForTimeout(1_000)
		expect(server.manifest).toEqual([])
	})

	test('writes into a Zettelkasten box by its rules: placed, tied, read back, never moved', async ({ page }) => {
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready
		await page.getByRole('button', { name: 'New box' }).first().click()
		await expect(page.locator('.lb-zstack__empty')).toBeVisible()

		// An ordinary board is refused with a sentence, not an error trace.
		const empty = (await server.run('zettelkasten.box.read')) as { notes: unknown[] }
		expect(empty.notes).toEqual([])

		const first = (await server.run('zettelkasten.note.place', { text: '# Society\nWhat a society is.' })) as { zid: string }
		expect(first.zid).toBe('1')
		const second = (await server.run('zettelkasten.note.place', { text: 'Communication, not people. See [[1]].', behind: '1' })) as { zid: string }
		expect(second.zid).toBe('2')
		const branch = (await server.run('zettelkasten.note.place', { text: 'The joke as a shield.', branch: '1' })) as { zid: string }
		expect(branch.zid).toBe('1a')
		// The person watching the stack sees the card the agent wrote.
		await expect(page.locator('.lb-zstack__front .lb-zcard__id')).toHaveText('1a')

		await server.run('zettelkasten.note.link', { zid: '1a', to: '2' })
		await server.run('zettelkasten.note.file', { zid: '1', keyword: 'Society' })
		// Filed again in another case: the index already spells it.
		const filed = (await server.run('zettelkasten.note.file', { zid: '2', keyword: 'society' })) as { keyword: string; new: boolean }
		expect(filed).toMatchObject({ keyword: 'Society', new: false })
		const cited = (await server.run('zettelkasten.note.cite', { zid: '2', author: 'Niklas Luhmann', title: 'Social Systems', year: '1984' })) as { source: string; added: boolean }
		expect(cited).toMatchObject({ source: 'c1', added: true })
		const again = (await server.run('zettelkasten.note.cite', { zid: '1', author: 'niklas luhmann', title: 'social systems' })) as { source: string; added: boolean }
		expect(again).toMatchObject({ source: 'c1', added: false })

		const box = (await server.run('zettelkasten.box.read')) as {
			notes: { zid: string; title: string | null; links: string[]; keywords: string[]; cites: string[]; linkedFrom: string[] }[]
			index: { keyword: string; notes: string[] }[]
			sources: { zid: string; citedBy: string[] }[]
		}
		expect(box.notes.map((note) => note.zid)).toEqual(['1', '1a', '2'])
		expect(box.notes[0]).toMatchObject({ title: 'Society', keywords: ['Society'], cites: ['c1'], linkedFrom: ['2'] })
		expect(box.notes[1]).toMatchObject({ links: ['2'] })
		expect(box.index).toEqual([{ keyword: 'Society', notes: ['1', '2'] }])
		expect(box.sources).toMatchObject([{ zid: 'c1', citedBy: ['1', '2'] }])

		const note = (await server.run('zettelkasten.note.get', { zid: '1' })) as { text: string; branches: string[]; after: string }
		expect(note).toMatchObject({ text: '# Society\nWhat a society is.', branches: ['1a'], after: '1a' })

		const refused = await server.invoke('zettelkasten.note.place', { text: 'x', behind: '9' })
		expect(refused.ok).toBe(false)
		if (!refused.ok) expect(refused.error).toContain('There is no note 9')

		// A card moved with the generic node.update goes back where its number puts it.
		const card = await page.evaluate(() => {
			const editor = (window as unknown as { editor: { getCurrentPageShapes(): { id: string; type: string; x: number; y: number; props: { zid?: string } }[] } }).editor
			const found = editor.getCurrentPageShapes().find((shape) => shape.props.zid === '1a')!
			return { id: found.id, x: found.x, y: found.y }
		})
		await server.run('node.update', { shapeId: card.id, x: card.x + 900, y: card.y + 900 })
		await expect
			.poll(() =>
				page.evaluate((id) => {
					const editor = (window as unknown as { editor: { getShape(id: string): { x: number; y: number } } }).editor
					const shape = editor.getShape(id)
					return [shape.x, shape.y]
				}, card.id)
			)
			.toEqual([card.x, card.y])
	})

	test('writes flashcards that wait to be accepted, and goes over an answer when asked', async ({ page }) => {
		server.agents = [{ id: 'claude', name: 'Claude Code', state: 'ok', models: [] }]
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready
		await server.run('board.create', { name: 'Cards board' })
		await server.run('skill.import', {
			yaml: `goal: cards
name: Cards
tracks:
  - { id: basics, name: Cards, items: [{ id: size, title: Card size, medium: article, tags: [size] }] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: size, name: Card Size, kind: theory, requires: [{ node: [root] }, { manual: Explain it }] }
`,
		})
		await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
		await server.run('skill.tree.make', { from: 'Cards' })
		if (await page.locator('.lb-proposals-open:visible').count()) {
			await page.locator('.lb-proposals-open:visible button').click()
			await page.getByRole('button', { name: 'Accept', exact: true }).click()
		}
		await page.goto('/#/practice')
		await page.locator('.lb-prac-choose__tree').click()
		await page.goto('/#/flashcards/skill/' + encodeURIComponent('cards/size'))

		// Asked from the empty page, it proposes a card.
		await page.getByRole('button', { name: 'Ask the agent for some' }).click()
		await expect.poll(() => server.prompts.at(-1)?.text).toContain('Write flashcards for the skill "Card Size"')
		await server.run('recall.write', { skill: 'Card Size', cards: JSON.stringify([{ q: 'Why poker size?', ideas: ['More surface to press against', 'Larger faces'] }]) })
		await page.locator('.lb-proposals-open:visible button').click()
		const changes = page.getByRole('dialog', { name: 'Changes from the agent' })
		await expect(changes).toContainText('New: Why poker size?')
		await expect(changes).toContainText('Not from a source')
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()

		// It sees the ideas once the answer is checked, and its marks land beside them.
		await page.getByLabel('Your answer to: Why poker size?').fill('There is more room for the fingers')
		expect(await server.run('recall.answers')).toEqual({ answers: [], stillWriting: ['Why poker size?'] })
		await page.locator('.lb-recall').getByRole('button', { name: 'Check' }).click()
		await page.getByRole('button', { name: 'Ask the agent to check' }).click()
		await expect.poll(() => server.prompts.length).toBe(2)
		expect(server.prompts[1]!.context?.looking).toEqual([expect.stringContaining('on a card of Card Size')])
		const { answers } = (await server.run('recall.answers')) as { answers: { card: string }[] }
		await server.run('recall.check', { card: answers[0]!.card, covered: '1', grade: 'shaky', note: 'The faces are missing.' })
		await expect(page.locator('.lb-recall-ideas li').first()).toContainText('Covered')
		await expect(page.locator('.lb-recall-claude')).toHaveText('The agent would say shaky. The faces are missing.')
		if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/recall-claude.png` })
		await page.getByRole('button', { name: 'Shaky' }).click()
		await expect(page.getByRole('heading', { name: 'That was the last card' })).toBeVisible()
	})

	test('makes slides that are presented, and a mind map that folds', async ({ page }) => {
		const shot = async (name: string) => {
			if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
		}
		await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }))
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready
		const { id } = (await server.run('library.add-link', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })) as { id: string }
		const link = (at: number) => `#/library/read/${id}/${at}`

		expect(await server.invoke('slides.make', { name: 'X', slides: '[{"title":"A","link":"#/library/read/none/1"}]' })).toMatchObject({ ok: false, error: expect.stringContaining('opens nothing') })
		const deck = (await server.run('slides.make', {
			name: 'Breaks and Counts',
			slides: JSON.stringify([
				{ title: 'Breaks and Counts', text: 'Tier 2 of Handling' },
				{ title: 'What a Break Does', points: ['Keeps a gap between **two packets**', 'Holds it with one finger, or part of the hand'], link: link(28) },
				{ title: 'A Small Gap', points: ['An eighth of an inch is enough', 'The front edge stays closed'] },
				{ title: 'Too Long', text: 'Words that go on. '.repeat(120), link: link(40) },
			]),
		})) as { slides: number; runOffTheSlide: string[] }
		expect(deck).toMatchObject({ slides: 4, runOffTheSlide: ['Too Long'] })
		expect(await countShapes(page, 'frame')).toBe(4)
		await page.waitForTimeout(1200)
		await shot('slides-board')

		await page.getByRole('toolbar', { name: 'Slides' }).getByRole('button', { name: 'Present' }).click()
		const show = page.getByRole('region', { name: 'Presentation' })
		await expect(show.getByRole('status')).toHaveText('1 of 4')
		await expect(page.locator('.lb-sidebar')).toBeHidden()
		await expect(show.locator('.lb-present__strip img')).toHaveCount(4)
		await page.waitForTimeout(400)
		await shot('slides-first')
		await page.keyboard.press('ArrowRight')
		await expect(show.getByRole('status')).toHaveText('2 of 4')
		await page.waitForTimeout(500)
		await shot('slides-second')
		await show.locator('.lb-present__from button').click()
		await expect(page.locator('.lb-window--wide')).toContainText('0:28')
		await shot('slides-source')
		await page.locator('.lb-window--wide').getByRole('button', { name: 'Close' }).click()
		// A click on the slide goes on, one near its left edge back, and neither past the ends.
		await show.locator('.lb-present__click').click()
		await page.keyboard.press('Space')
		await expect(show.getByRole('status')).toHaveText('4 of 4')
		await page.keyboard.press('PageDown')
		await expect(show.getByRole('status')).toHaveText('4 of 4')
		await show.locator('.lb-present__click').click({ position: { x: 20, y: 200 } })
		await expect(show.getByRole('status')).toHaveText('3 of 4')
		await show.getByRole('button', { name: 'Slide 1, Breaks and Counts' }).click()
		await expect(show.getByRole('status')).toHaveText('1 of 4')
		await page.keyboard.press('Escape')
		await expect(show).toHaveCount(0)
		await expect(page.locator('.lb-sidebar')).toBeVisible()

		await server.run('mindmap.make', {
			name: 'Breaks and Counts',
			topics: JSON.stringify([
				{ text: 'What a Break Does', children: [{ text: 'Keeps a gap between two packets', link: link(28) }, { text: 'One finger, several, or part of the hand' }] },
				{ text: 'The Little-Finger Break', link: link(28), children: [{ text: 'Taking It', children: [{ text: 'Lift the back edge' }, { text: 'Press with the pad' }] }, { text: 'Holding It' }, { text: 'Checking It' }] },
				{ text: 'With the Thumb', children: [{ text: 'The Thumb Break' }, { text: 'The Step' }] },
				{ text: 'Riffling and Counting' },
				{ text: 'Pushing and Buckling', children: [{ text: 'The Push-Off' }] },
			]),
		})
		await expect(page.locator('.lb-topic:visible')).toHaveCount(16)
		await page.waitForTimeout(1200)
		await shot('mindmap')
		// Folding puts a branch away with its lines, and the map closes up.
		await page.getByRole('button', { name: 'Fold The Little-Finger Break' }).click()
		await expect(page.locator('.lb-topic:visible')).toHaveCount(11)
		await page.getByRole('toolbar', { name: 'Mind map' }).getByRole('button', { name: 'Fold all', exact: true }).click()
		await expect(page.locator('.lb-topic:visible')).toHaveCount(6)
		await page.waitForTimeout(300)
		await shot('mindmap-folded')
		await page.getByRole('toolbar', { name: 'Mind map' }).getByRole('button', { name: 'Unfold all' }).click()
		await expect(page.locator('.lb-topic:visible')).toHaveCount(16)

		// A topic written by hand: added to one, and Tab goes on under it.
		await page.locator('.lb-topic', { hasText: 'Riffling and Counting' }).click({ force: true })
		await page.getByRole('button', { name: 'Add a topic to Riffling and Counting' }).click()
		await page.keyboard.type('Riffle Up')
		await page.keyboard.press('Tab')
		await page.keyboard.type('With the thumb')
		await page.keyboard.press('Enter')
		await expect(page.locator('.lb-topic:visible')).toHaveCount(18)
		// One left empty goes again.
		await page.getByRole('button', { name: 'Add a topic to With the thumb' }).click()
		await expect(page.locator('.lb-topic:visible')).toHaveCount(19)
		await page.keyboard.press('Enter')
		await expect(page.locator('.lb-topic:visible')).toHaveCount(18)
		await shot('mindmap-written')
	})

	test('drafts a field one stop at a time, and marks what no source backs', async ({ page }) => {
		const shot = async (name: string) => {
			if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
		}
		server.agents = [{ id: 'claude', name: 'Claude Code', state: 'ok', models: [] }]
		await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }))
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready
		const { id } = (await server.run('library.add-link', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })) as { id: string }
		await page.goto('/#/new-field')
		await page.getByLabel('Name', { exact: true }).fill('Drawing')
		await expect(page).toHaveURL(/new-field\/.+/)
		// The guide it works by comes without the lines that are for the repository's own skills.
		expect(((await server.run('agent.skill.open', { skill: 'YouTube videos' })) as { instructions: string }).instructions).toContain('## When to use the VPN')
		expect(((await server.run('agent.skill.open', { skill: 'Skill trees' })) as { instructions: string }).instructions).toMatch(/^# Making a skill tree/)
		// Before it is asked, there is nothing for it to write.
		expect(await server.invoke('field.write', { areas: '[{"name":"Line"}]' })).toMatchObject({ ok: false })
		await page.getByRole('button', { name: 'Ask the agent to draft it' }).click()
		await expect.poll(() => server.prompts.length).toBe(1)
		await server.run('field.write', {
			areas: JSON.stringify([
				{ name: 'Line', about: 'Marks that land where you meant them.', link: `#/library/read/${id}/90` },
				{ name: 'Form', about: 'Solids.' },
			]),
		})
		await expect(page.locator('.lb-prac-made').first()).toBeVisible()
		await shot('field-claude')

		// A comment waits for Claude, and its next draft answers it.
		await page.getByRole('button', { name: 'Approve areas' }).click()
		await expect(page.getByLabel('Area to finish first')).toBeVisible()
		const draft = (await server.run('field.read')) as { areas: { id: string }[] }
		await server.run('field.write', { areas: JSON.stringify([{ id: draft.areas[0]!.id, skills: [{ name: 'Lines Between Two Points', step: 'Basics', about: 'A straight line that starts and stops where you meant it to.', test: 'Ten lines between two dots', link: `#/library/read/${id}/95` }] }]) })
		await expect(page.getByLabel('Test of Lines Between Two Points')).toHaveValue('Ten lines between two dots')
		await shot('field-claude-skills')
	})

	test('is told which skill is open, proposes changes to it, and cites a page that opens', async ({ page }) => {
		const shot = async (name: string) => {
			if (process.env.LB_SHOTS) await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
		}
		server.agents = [{ id: 'claude', name: 'Claude Code', state: 'ok', models: [] }]
		await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>player</p>' }))
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await server.ready

		await server.run('board.create', { name: 'Cards board' })
		// A tree of its own needs no leave; a change to one there is does.
		await server.run('skill.import', {
			yaml: `goal: cards
name: Cards
tracks:
  - { id: basics, name: Cards, items: [{ id: pass, title: Pass, medium: practice, tags: [pass] }] }
tree:
  id: cards
  name: Cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: pass, name: Classic Pass, requires: [{ node: [root] }, { manual: Ten clean }] }
`,
		})
		await page.getByRole('alertdialog', { name: 'Imported syllabus draft' }).getByRole('button', { name: 'Confirm' }).click()
		await server.run('skill.tree.make', { from: 'Cards' })
		if (await page.locator('.lb-proposals-open:visible').count()) {
			await page.locator('.lb-proposals-open:visible button').click()
			await page.getByRole('button', { name: 'Accept', exact: true }).click()
		}
		await page.goto('/#/practice')
		await page.locator('.lb-prac-choose__tree').click()
		await server.run('practice.skill.open', { skill: 'Classic Pass' })
		const skill = page.getByRole('dialog', { name: 'Classic Pass' })
		await expect(skill).toBeVisible()

		// Asked from the skill's window, it is told about the skill.
		await skill.getByRole('button', { name: 'Ask the agent' }).click()
		const panel = page.locator('.lb-agent-panel--open')
		await expect(panel).toContainText('Working on Practice')
		await expect(panel.locator('.lb-agent-context')).toContainText('Classic Pass')
		await page.locator('#lb-agent-input').fill('Is my test any good?')
		await page.keyboard.press('Enter')
		await expect.poll(() => server.prompts.length).toBe(1)
		expect(server.prompts[0]!.context?.looking).toEqual(['page: Practice', expect.stringContaining('skill: Classic Pass (cards/pass)')])

		// What it proposes waits.
		await server.run('practice.teach', { skill: 'Classic Pass', test: 'Ten with no flash', source: 'Card College 3, p. 495' })
		await server.run('skill.tree.change', { tree: 'Cards', changes: 'add: [{ id: riffle, name: Riffle Pass, requires: [{ node: [pass] }, { manual: Ten quiet }] }]' })
		await expect(skill).toContainText('Ten clean')
		await shot('claude-panel')
		await panel.getByRole('button', { name: 'The agent proposes 2 changes' }).click()
		const changes = page.getByRole('dialog', { name: 'Changes from the agent' })
		await expect(changes).toContainText('From Card College 3, p. 495')
		await expect(changes).toContainText('Add Riffle Pass, after Classic Pass')
		await shot('claude-proposals')
		await changes.getByRole('button', { name: 'Accept all 2' }).click()
		await expect(changes).toBeHidden()
		await expect(skill).toContainText('Ten with no flash')
		await expect(skill).toContainText('Card College 3, p. 495')

		// A tree is changed and what it left behind cleared up, with nothing to hand but the vault.
		await server.run('skill.syllabus.change', { changes: 'change: { entries: [{ id: cards/pass, title: The Pass }] }\nadd: { exercises: [{ id: cards/ten, name: Ten passes, skill: cards/pass, do: Ten in a row }] }' })
		await panel.getByRole('button', { name: 'The agent proposes a change' }).click()
		await expect(changes).toContainText('Rename Pass to The Pass')
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()
		await expect(changes).toBeHidden()
		await expect(skill).toContainText('Ten passes')
		await server.run('skill.syllabus.change', { changes: 'remove: { entries: [cards/pass], exercises: [cards/ten] }' })
		await panel.getByRole('button', { name: 'The agent proposes a change' }).click()
		await expect(changes).toContainText('Delete the exercise Ten passes of Classic Pass')
		await shot('claude-syllabus')
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()
		await expect(changes).toBeHidden()
		await expect(skill).not.toContainText('Ten passes')
		expect(await server.run('skill.syllabus.read', {})).toMatchObject({ syllabi: [{ id: 'cards/basics', entries: 0 }], teaching: [], leftovers: {} })

		// Its videos are listed for the host to fetch, and what the agent learned from one is kept.
		await server.run('skill.syllabus.change', { changes: 'add: { entries: [{ id: cards/clip, in: cards/basics, title: A clip, url: "https://youtu.be/dQw4w9WgXcQ", tags: [cards/pass] }] }' })
		await panel.getByRole('button', { name: 'The agent proposes a change' }).click()
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()
		await expect(changes).toBeHidden()
		const clip = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
		expect(await server.run('skill.syllabus.read', { syllabus: 'Cards', videos: true })).toMatchObject({ of: 1, videos: [{ url: clip, entries: ['cards/clip'], skills: ['cards/pass'] }] })
		expect(await server.run('skill.video.notes', { syllabus: 'Cards' })).toMatchObject({ of: 0, nextWithout: [clip] })
		await server.run('skill.video.note', { notes: `- { video: "${clip}", title: A clip, skills: [{ name: Classic Pass, node: cards/pass, from: 1:05, to: 1:12, how: The packets change places }] }` })
		await expect(panel.getByRole('button', { name: /The agent proposes/ })).toHaveCount(0)
		expect(await server.run('skill.video.notes', { syllabus: 'Cards' })).toMatchObject({ of: 1, notes: [{ skills: ['Classic Pass | node cards/pass | 1:05-1:12 | The packets change places'] }] })

		// What was already known before the log, for more than one skill at once.
		await server.run('practice.before', { skills: ['Riffle Pass: gold'], prerequisites: true, day: '2026-01-02' })
		await panel.getByRole('button', { name: 'The agent proposes a change' }).click()
		await expect(changes).toContainText('Riffle Pass: Gold instead of Locked')
		await expect(changes).toContainText('Classic Pass: Bronze instead of Available')
		await shot('claude-before')
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()
		await expect(changes).toBeHidden()
		await expect(skill.locator('.lb-prac-head')).toContainText('Bronze')

		// Its answer cites a place, which opens; and is kept as a note on the skill.
		const added = (await server.run('library.add-link', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })) as { id: string }
		server.answer(`Yes. [The video, 1:30](#/library/read/${added.id}/90) counts it the same way.`)
		await panel.getByRole('button', { name: 'Save as a note on a skill' }).click()
		const note = page.getByRole('dialog', { name: 'Save as a note' })
		await expect(note).toContainText('Classic Pass')
		await shot('claude-note')
		await note.getByRole('button', { name: 'Save note' }).click()
		await expect(skill).toContainText('counts it the same way')
		await expect(skill.getByRole('link', { name: 'The video, 1:30' })).toBeVisible()
		await panel.getByRole('link', { name: 'The video, 1:30' }).click()
		await expect(page.locator('.lb-window--wide')).toContainText('1:30')
		await shot('claude-cited')
		await expect(page).toHaveURL(/#\/practice/)

		// It can put right what the Library says of a source, which waits as well.
		await server.run('library.edit', { source: added.id, title: 'The pass, slowly', author: 'A magician' })
		await panel.getByRole('button', { name: 'The agent proposes a change' }).click()
		await expect(changes).toContainText('Title: The pass, slowly')
		await expect(changes).toContainText('Author: A magician')
		await shot('claude-source')
		await changes.getByRole('button', { name: 'Accept', exact: true }).click()
		await expect(changes).toBeHidden()
		await expect(page.locator('.lb-window--wide')).toContainText('The pass, slowly')
	})

	test('in the desktop app, the panel’s agent and one of your own work side by side', async ({ page }) => {
		const started = await FakeServer.start()
		const host = started.server
		const claude = { id: 'claude', name: 'Claude Code', path: '/bin/claude', models: [] }
		host.agents = [{ ...claude, state: 'signed-out' }]
		await asDesktopApp(page, started.port)
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await enableBridge(page, port)
		await Promise.all([server.ready, host.ready])

		await server.run('board.create', { name: 'Shared' })
		await page.getByRole('button', { name: 'Open agent panel' }).click()
		const panel = page.locator('.lb-agent-panel')
		const box = page.getByLabel('Ask about what is open')
		await panel.getByRole('button', { name: 'Sign in' }).click()
		await expect.poll(() => host.asked).toContainEqual({ type: 'agent.login', agent: 'claude' })
		await expect(box).toBeDisabled()
		host.send({ type: 'agents', agents: [{ ...claude, state: 'ok' }] })
		await expect(box).toBeEnabled()

		await server.run('node.insert', { type: NOTE, text: 'from yours' })
		await host.run('node.insert', { type: NOTE, text: 'from the panel’s' })
		expect(await countShapes(page, NOTE)).toBe(2)

		// Read-only reaches both at once, without a reconnect.
		await page.evaluate(() => (location.hash = '#/settings/agents'))
		await page.getByText('Read-only', { exact: true }).click()
		for (const each of [server, host]) {
			await expect.poll(() => each.manifest.every((op) => op.readOnly)).toBe(true)
			expect((await each.invoke('board.create', { name: 'No' })).ok).toBe(false)
		}

		await page.goBack()
		await box.fill('Tidy up')
		await box.press('Enter')
		host.send({ type: 'chats.list', chats: [], activeId: 'chat-1' })
		await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
		await host.close()
		await expect(panel.getByText('The agent stopped before it finished.')).toBeVisible()
		await expect(box).toBeDisabled()
		expect((await server.invoke('board.list')).ok).toBe(true)
	})

	test('agent skills are written, picked, used and changed', async ({ page }) => {
		const shot = async (name: string) => {
			if (!process.env.LB_SHOTS) return
			await page.waitForTimeout(500)
			await page.screenshot({ path: `${process.env.LB_SHOTS}/${name}.png` })
		}
		const { server: host, port: hostPort } = await FakeServer.start()
		host.agents = [{ id: 'claude', name: 'Claude Code', state: 'ok', models: [] }]
		await asDesktopApp(page, hostPort)
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await host.ready
		const box = page.getByLabel('Ask about what is open')
		const told = () => host.manifest.find((op) => op.id === 'agent.skill.open')!.description

		// One of your own, and the agent is told of it without connecting again.
		await openSettings(page, 'Agents')
		await page.getByRole('button', { name: 'New skill' }).click()
		await page.getByLabel('Name', { exact: true }).fill('Weekly review')
		await page.getByLabel(/^When to use it/).fill('Sum up the week.')
		await page.getByLabel(/^Instructions/).fill('Write five lines.')
		await page.getByRole('button', { name: 'Save', exact: true }).click()
		await expect(page.getByRole('heading', { level: 1, name: 'Weekly review' })).toBeVisible()
		await expect.poll(told).toContain('Weekly review: Sum up the week.')

		// Picked with / for a message, it goes with it, and the chat says it is used.
		await page.getByRole('button', { name: 'Open agent panel' }).click()
		await box.fill('/week')
		await expect(page.getByRole('option')).toHaveText([/Weekly review/])
		await shot('askill-pick')
		await box.press('Enter')
		await box.fill('How did it go?')
		await box.press('Enter')
		await expect.poll(() => host.prompts.at(-1)).toMatchObject({ text: 'How did it go?', context: { looking: [expect.stringContaining('"Weekly review"')] } })
		host.send({ type: 'chat', event: { kind: 'tool', id: 't1', name: 'mcp__lifeboard__agent_skill_open', input: { skill: 'Weekly review' } } })
		expect(await host.run('agent.skill.open', { skill: 'Weekly review' })).toMatchObject({ instructions: 'Write five lines.' })
		host.send({ type: 'chat', event: { kind: 'tool-result', id: 't1', ok: true, summary: '' } })
		host.answer('A good week.')
		await expect(page.getByRole('link', { name: 'Using Weekly review' })).toBeVisible()
		host.send({ type: 'chats.list', activeId: 'c1', chats: [{ sessionId: 'c1', agent: 'claude', title: 'How did it go?', updatedAt: Date.now() }] })
		await expect(page.getByText('“How did it go?”')).toBeVisible()
		await shot('askill-page')

		// Asking for a change puts the start of it in the box, and the change waits.
		await page.getByRole('button', { name: 'Ask the agent to change it' }).click()
		await expect(box).toBeFocused()
		await expect(box).toHaveValue('Change the agent skill “Weekly review”: ')
		await host.run('agent.skill.write', { skill: 'Weekly review', old: 'five', new: 'three' })
		await expect(page.getByLabel(/^Instructions/)).toHaveValue('Write five lines.')
		await page.getByRole('button', { name: 'The agent proposes a change' }).click()
		await page.getByRole('button', { name: 'Accept' }).click()
		await expect(page.getByLabel(/^Instructions/)).toHaveValue('Write three lines.')

		// The app's own can be changed, put back, and switched off.
		await page.getByRole('button', { name: 'Close agent panel' }).click()
		await page.locator('.lb-extpage__back').click()
		await expect(page.getByText(/^Used once, last today at/)).toBeVisible()
		await shot('askill-list')
		await page.getByRole('button', { name: 'Skill trees', exact: true }).click()
		await expect(page.getByLabel(/^Instructions/)).toHaveValue(/^# Making a skill tree/)
		await page.getByLabel(/^Instructions/).fill('My own way.')
		await page.getByRole('button', { name: 'Save', exact: true }).click()
		await expect(page.getByText('changed by you')).toBeVisible()
		expect(await host.run('agent.skill.open', { skill: 'Skill trees' })).toMatchObject({ instructions: 'My own way.' })
		// It is kept over a reload.
		await page.reload()
		await expect(page.getByLabel(/^Instructions/)).toHaveValue('My own way.')
		page.once('dialog', (dialog) => void dialog.accept())
		await page.getByRole('button', { name: 'Restore the original' }).click()
		await expect(page.getByLabel(/^Instructions/)).toHaveValue(/^# Making a skill tree/)
		await shot('askill-trees')
		await page.getByLabel('Let the agent use Skill trees').uncheck()
		await expect.poll(told).not.toContain('Skill trees')
		await host.close()
	})

	test('each agent has its own models and chats', async ({ page }) => {
		const started = await FakeServer.start()
		const host = started.server
		const model = (slug: string, name: string) => ({ slug, name, efforts: ['low', 'medium'] })
		const claude = { id: 'claude', name: 'Claude Code', state: 'ok', models: [model('claude-sonnet-5-6', 'Sonnet 5.6')] }
		const codex = { id: 'codex', name: 'Codex', state: 'signed-out', models: [] }
		const opencode = { id: 'opencode', name: 'OpenCode', state: 'ok', models: [model('zed/free', 'Free One')] }
		host.agents = [claude, codex, opencode]
		await asDesktopApp(page, started.port)
		await gotoFresh(page)
		await skipFirstRunDemo(page)
		await host.ready
		await host.run('board.create', { name: 'Shared' })
		await page.getByRole('button', { name: 'Open agent panel' }).click()
		const panel = page.locator('.lb-agent-panel')
		const box = page.getByLabel('Ask about what is open')
		const picker = page.getByRole('button', { name: 'Model' })
		const lastAsked = () => host.asked.at(-1)

		await box.fill('Tidy up')
		await box.press('Enter')
		await expect.poll(lastAsked).toMatchObject({ type: 'prompt', agent: 'claude', model: 'claude-sonnet-5-6' })
		host.send({ type: 'chat', event: { kind: 'text', text: 'Tidied.' } })
		host.send({ type: 'chat', event: { kind: 'done' } })

		// A badge while videos go through the VPN, which stops it.
		const vpn = panel.getByText('VPN for videos: Tirana')
		host.send({ type: 'vpn', server: 'al-tia-wg-001, Tirana' })
		await expect(vpn).toBeVisible()
		if (process.env.LB_SHOTS) await panel.screenshot({ path: `${process.env.LB_SHOTS}/agent-vpn.png` })
		await panel.getByRole('button', { name: 'Stop using the VPN' }).click()
		await expect.poll(lastAsked).toEqual({ type: 'vpn.stop' })
		host.send({ type: 'vpn', server: null })
		await expect(vpn).toBeHidden()

		// One that needs signing in says so in the picker, and then in the panel.
		await picker.click()
		await page.getByRole('tab', { name: 'OpenCode' }).click()
		await expect(page.getByRole('option')).toHaveText([/Free One.*zed\/free/])
		await expect(page.getByText('The makers of its free models may keep')).toBeVisible()
		await page.getByRole('tab', { name: 'Codex' }).click()
		await expect(page.getByText('so it starts a new one')).toBeVisible()
		await page.getByRole('button', { name: 'Set it up' }).click()
		await expect.poll(lastAsked).toEqual({ type: 'chats', action: 'open' })
		host.send({ type: 'chat.history', sessionId: null, events: [] })
		await expect(panel.getByRole('heading')).toHaveText('Sign in to Codex')
		await panel.getByRole('button', { name: 'Sign in' }).click()
		await expect.poll(lastAsked).toEqual({ type: 'agent.login', agent: 'codex' })

		host.agents = [claude, { ...codex, state: 'ok', models: [model('gpt-6', 'GPT-6')] }, opencode]
		host.send({ type: 'agents', agents: host.agents })
		await expect(picker).toContainText('GPT-6')
		await box.fill('And again')
		await box.press('Enter')
		await expect.poll(lastAsked).toMatchObject({ type: 'prompt', agent: 'codex', model: 'gpt-6' })
		host.send({ type: 'chat', event: { kind: 'done' } })

		// Going back to an old chat goes back to its agent.
		const now = Date.now()
		host.send({
			type: 'chats.list',
			activeId: 'b',
			chats: [
				{ sessionId: 'b', agent: 'codex', title: 'And again', updatedAt: now },
				{ sessionId: 'a', agent: 'claude', title: 'Tidy up', updatedAt: now },
			],
		})
		await page.getByRole('button', { name: 'Previous chats' }).click()
		await panel.getByRole('button', { name: 'Tidy up', exact: true }).click()
		await expect.poll(lastAsked).toEqual({ type: 'chats', action: 'open', sessionId: 'a' })
		await expect(picker).toContainText('Sonnet 5.6')

		// The agent is remembered, and so is the model each was on.
		await picker.click()
		await page.getByRole('tab', { name: 'Codex' }).click()
		await page.getByRole('option', { name: /GPT-6/ }).click()
		await page.reload()
		await expect(picker).toContainText('GPT-6')
		await host.close()
	})
})
