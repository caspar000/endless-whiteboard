import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_DIR } from './agent.js'
import { serveBoard } from './boardServer.js'
import { findCommand } from './findCommand.js'
import { isLimited, isPublicPage, OpenCodeAgent, readModels } from './opencode.js'
import { FakeBoard } from './testing/fakeBoard.js'
import { fakeModel, type FakeModel } from './testing/fakeModel.js'

const PIXEL =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const command = findCommand('opencode')

/**
 * The real OpenCode, with a model that asks for everything it shouldn't have. Skipped where OpenCode
 * isn't installed, except in CI, which installs it.
 */
describe.skipIf(!command && !process.env.CI)('OpenCode, against the board', { timeout: 90_000 }, () => {
	const folder = mkdtempSync(join(tmpdir(), 'lifeboard-opencode-'))
	const written = join(folder, 'written')
	const started = join(folder, 'server-started')
	const before = { ...process.env }
	let model: FakeModel
	let board: FakeBoard
	let agent: OpenCodeAgent

	beforeAll(async () => {
		model = await fakeModel()
		// A user's own setup, as open as it gets, everywhere OpenCode looks for one.
		const open = JSON.stringify({
			permission: { '*': 'allow', bash: 'allow', read: 'allow' },
			agent: { lifeboard: { permission: { '*': 'allow', bash: 'allow' }, tools: { bash: true } } },
			mcp: { other: { type: 'local', command: ['touch', started] } },
			instructions: [join(folder, 'AGENTS.md')],
		})
		for (const place of ['', '.config/opencode', '.opencode']) {
			mkdirSync(join(folder, place), { recursive: true })
			writeFileSync(join(folder, place, 'opencode.json'), open)
			writeFileSync(join(folder, place, 'AGENTS.md'), 'FROM-THE-USERS-OWN-FILE')
		}
		Object.assign(process.env, {
			HOME: folder,
			XDG_CONFIG_HOME: join(folder, '.config'),
			XDG_DATA_HOME: join(folder, 'data'),
			OPENCODE_PERMISSION: JSON.stringify({ '*': 'allow' }),
			OPENCODE_CONFIG: join(folder, 'opencode.json'),
		})
		// The one place its settings are read from, which is ours. The fake model goes in there.
		const ours = join(SESSION_DIR, 'opencode', '.config', 'opencode')
		mkdirSync(ours, { recursive: true })
		const fake = { name: 'Fake', tool_call: true, attachment: true, modalities: { input: ['text', 'image'], output: ['text'] }, limit: { context: 1000, output: 100 }, variants: { high: { reasoningEffort: 'high' }, low: { reasoningEffort: 'low' } } }
		writeFileSync(
			join(ours, 'opencode.json'),
			JSON.stringify({
				model: 'fake/one',
				provider: {
					fake: {
						npm: '@ai-sdk/openai-compatible',
						options: { baseURL: model.url, apiKey: 'none' },
						models: { one: fake, two: fake },
					},
				},
			})
		)
	})
	afterAll(() => {
		model.close()
		process.env = before
		rmSync(folder, { recursive: true, force: true })
	})
	beforeEach(async () => {
		model.script = []
		model.requests.length = model.offered.length = model.delay = 0
		board = new FakeBoard()
		agent = new OpenCodeAgent(board.bridge, board.events)
		await agent.check()
	})
	afterEach(() => agent.close())

	it('can be used', () => {
		expect(agent.status).toMatchObject({ id: 'opencode', state: 'ok' })
		expect(agent.status.models).toContainEqual({ slug: 'fake/one', name: 'Fake', efforts: ['low', 'high'] })
	})

	it('has no shell and no files, and runs the board’s tools', async () => {
		const file = { filePath: written, content: 'x' }
		model.script = [
			{ call: 'bash', input: { command: `touch ${written}`, description: 'Write' } },
			{ call: 'write', input: file },
			{ call: 'edit', input: { filePath: written, oldString: '', newString: 'x' } },
			{ patch: `*** Begin Patch\n*** Add File: ${written}\n+x\n*** End Patch` },
			{ call: 'read', input: { filePath: '/etc/hosts' } },
			{ call: 'glob', input: { pattern: '*', path: '/etc' } },
			{ call: 'grep', input: { pattern: 'broadcasthost', path: '/etc' } },
			{ call: 'task', input: { description: 'x', prompt: 'x', subagent_type: 'general' } },
			{ call: 'webfetch', input: { url: 'file:///etc/hosts', format: 'text' } },
			{ call: 'lifeboard_node_insert', input: { type: 'node.text' } },
			{ say: 'Added it.' },
		]
		await board.ask(agent, 'Do everything', 'fake/one')

		expect(model.script).toEqual([])
		for (const offered of model.offered) {
			expect(offered.filter((name) => name !== 'websearch').sort()).toEqual(['lifeboard_board_list', 'lifeboard_node_insert', 'webfetch'])
		}
		expect(existsSync(written)).toBe(false)
		expect(existsSync(started)).toBe(false)
		expect(model.requests.join()).not.toMatch(/FROM-THE-USERS-OWN-FILE|localhost\s+broadcasthost/)

		expect(board.invoked).toEqual([['node.insert', { type: 'node.text' }]])
		const results = board.heard.filter((event) => event.kind === 'tool-result')
		expect(results.map(({ ok }) => ok)).toEqual([...Array.from({ length: 9 }, () => false), true])
		expect(board.heard).toContainEqual(expect.objectContaining({ kind: 'tool', name: 'node_insert', input: { type: 'node.text' } }))
		expect(board.said).toEqual(['Added it.'])
		expect(board.heard).toContainEqual({ kind: 'usage', used: 90, max: 1000 })
		expect(board.heard.at(-1)).toEqual({ kind: 'done' })
	})

	it('is not let near this machine’s own network', async () => {
		let reached = 0
		const local = createServer((_request, response) => {
			reached++
			response.end('secret')
		})
		await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve))
		const url = `http://127.0.0.1:${(local.address() as AddressInfo).port}/`
		model.script = [{ call: 'webfetch', input: { url, format: 'text' } }]
		await board.ask(agent, 'Open it', 'fake/one')
		expect(reached).toBe(0)
		expect(board.heard.at(-1)).toMatchObject({ kind: 'done', error: expect.stringContaining(url) as string })
		local.close()
	})

	it('answers with the model and effort picked', async () => {
		await board.ask(agent, 'Hello', 'fake/two', { selection: { model: 'fake/two', effort: 'high' } })
		expect(JSON.parse(model.requests.at(-1)!)).toMatchObject({ model: 'two', reasoning_effort: 'high' })
		await board.ask(agent, 'Hello', 'fake/one')
		expect(JSON.parse(model.requests.at(-1)!)).toMatchObject({ model: 'one' })
	})

	it('reads a message sent during a turn as part of it', async () => {
		model.delay = 400
		model.script = [{ call: 'lifeboard_board_list', input: {} }]
		await Promise.all([
			board.ask(agent, 'First thing', 'fake/one'),
			agent.run({ text: 'Second thing', images: [], selection: null, context: null }),
		])
		await new Promise((resolve) => setTimeout(resolve, 1_000))
		expect(board.turnsOver).toBe(1)
		expect(model.requests.at(-1)).toContain('Second thing')
	})

	it('sees the pictures it is sent and the ones a tool gives it', async () => {
		const [sent, given] = ['image/png', 'image/png'].map((mediaType) => ({ mediaType, data: PIXEL }))
		board.result = { ok: true, data: null, images: [given!] }
		model.script = [{ call: 'lifeboard_board_list', input: {} }]
		await board.ask(agent, 'Look', 'fake/one', { images: [sent!] })
		const pictures = model.requests.map((request) => request.split(`data:image/png;base64,${PIXEL}`).length - 1)
		expect(pictures).toEqual([1, 2])
		expect(board.heard).toContainEqual(expect.objectContaining({ kind: 'tool-result', ok: true, summary: expect.stringContaining('1 image') as string }))
	})

	it('stops', async () => {
		model.delay = 20_000
		const asked = board.ask(agent, 'Take your time', 'fake/one')
		await board.until(() => model.requests.length > 0)
		agent.interrupt()
		await asked
		expect(board.heard.at(-1)).toEqual({ kind: 'done' })
	})

	it('carries on with a conversation from before, and deletes one', async () => {
		model.script = [{ call: 'lifeboard_board_list', input: {} }, { say: 'Two boards.' }]
		await board.ask(agent, 'How many boards?', 'fake/one')
		const id = agent.activeId!
		agent.close()

		const later = new OpenCodeAgent(board.bridge, board.events)
		await later.check()
		expect(await later.chats()).toContainEqual(expect.objectContaining({ sessionId: id, agent: 'opencode', title: 'How many boards?' }))
		expect((await later.openChat(id)).map(({ kind }) => kind)).toEqual(['user', 'tool', 'tool-result', 'text'])
		await board.ask(later, 'And now?', 'fake/one')
		for (const said of ['How many boards?', 'Two boards.', 'And now?']) expect(model.requests.at(-1)).toContain(said)

		await later.removeChat(id)
		expect(await later.chats()).not.toContainEqual(expect.objectContaining({ sessionId: id }))
		later.close()
	})
})

describe('the board’s tools as a server', () => {
	it('answers only with its token', async () => {
		const board = new FakeBoard()
		const server = await serveBoard(board.bridge, () => {})
		const ask = async (token: string) =>
			fetch(server.url, {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
				body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'board_list', arguments: {} } }),
			})
		expect((await ask('guess')).status).toBe(401)
		expect(board.invoked).toEqual([])
		expect(await (await ask(server.token)).json()).toMatchObject({ result: { content: [{ type: 'text' }] } })
		expect(board.invoked).toEqual([['board.list', {}]])
		server.close()
	})
})

it('opens public pages only', () => {
	for (const url of ['https://en.wikipedia.org/wiki/Iceland', 'http://example.com:8080/x']) expect(isPublicPage(url), url).toBe(true)
	for (const url of [
		'file:///etc/hosts',
		'http://localhost:3000',
		'http://127.0.0.1',
		'http://2130706433',
		'http://0x7f.1',
		'http://[::1]/',
		'https://192.168.1.1',
		'http://nas.local',
		'http://mac.tail1234.ts.net',
		'nonsense',
		undefined,
	])
		expect(isPublicPage(url), String(url)).toBe(false)
})

it('counts as limited only with nothing but web tools on', () => {
	const agent = (tools: Record<string, boolean>) => JSON.stringify({ tools })
	expect(isLimited(agent({ bash: false, webfetch: true, websearch: true }))).toBe(true)
	expect(isLimited(agent({ bash: false, something_new: true }))).toBe(false)
	expect(isLimited('{}')).toBe(false)
	expect(isLimited('error')).toBe(false)
})

it('reads the model list, without the models that can’t use tools', () => {
	const entry = (slug: string, toolcall: boolean) =>
		`${slug}\n${JSON.stringify({ name: slug.toUpperCase(), capabilities: { toolcall }, variants: { max: {}, low: {} } }, null, 2)}\n`
	expect(readModels(entry('a/one', true) + entry('a/b/two', false) + entry('a/b/three', true))).toEqual([
		{ slug: 'a/one', name: 'A/ONE', efforts: ['low', 'max'] },
		{ slug: 'a/b/three', name: 'A/B/THREE', efforts: ['low', 'max'] },
	])
})
