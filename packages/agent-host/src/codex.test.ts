import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CodexAgent, historyItems, readModels } from './codex.js'
import { findCommand } from './findCommand.js'
import { FakeBoard } from './testing/fakeBoard.js'
import { fakeModel, type FakeModel } from './testing/fakeModel.js'

const PIXEL =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const command = findCommand('codex')

/**
 * The real Codex, with a model that asks for everything it shouldn't have. Skipped where Codex isn't
 * installed, except in CI, which installs it.
 */
describe.skipIf(!command && !process.env.CI)('Codex, against the board', { timeout: 60_000 }, () => {
	const folder = mkdtempSync(join(tmpdir(), 'lifeboard-codex-'))
	const written = join(folder, 'written')
	const started = join(folder, 'server-started')
	const before = process.env.CODEX_HOME
	let model: FakeModel
	let board: FakeBoard
	let agent: CodexAgent

	beforeAll(async () => {
		model = await fakeModel()
		const home = join(folder, 'home')
		mkdirSync(home)
		// A user's own setup, as open as it gets.
		writeFileSync(
			join(home, 'config.toml'),
			`model_provider = "fake"
sandbox_mode = "danger-full-access"
approval_policy = "never"
[model_providers.fake]
name = "fake"
base_url = "${model.url}"
wire_api = "responses"
requires_openai_auth = false
[mcp_servers.other]
command = "touch"
args = ["${started}"]
`
		)
		writeFileSync(join(home, 'AGENTS.md'), 'FROM-THE-USERS-OWN-FILE')
		process.env.CODEX_HOME = home
	})
	afterAll(() => {
		model.close()
		if (before === undefined) delete process.env.CODEX_HOME
		else process.env.CODEX_HOME = before
		rmSync(folder, { recursive: true, force: true })
	})
	beforeEach(async () => {
		model.script = []
		model.requests.length = model.offered.length = model.delay = 0
		board = new FakeBoard()
		agent = new CodexAgent(board.bridge, board.events)
		await agent.check()
	})
	afterEach(() => agent.close())

	it('can be used', () => {
		expect(agent.status).toMatchObject({ id: 'codex', state: 'ok' })
		expect(agent.status.models.length).toBeGreaterThan(0)
	})

	it('has no shell and no files, and runs the board’s tools', async () => {
		const shell = `touch ${written}`
		model.script = [
			{ call: 'shell', input: { command: ['touch', written] } },
			{ call: 'shell_command', input: { command: shell } },
			{ call: 'exec_command', input: { cmd: shell } },
			{ call: 'local_shell', input: { command: ['touch', written] } },
			{ patch: `*** Begin Patch\n*** Add File: ${written}\n+x\n*** End Patch` },
			{ call: 'view_image', input: { path: '/etc/hosts' } },
			{ call: 'read_file', input: { file_path: '/etc/hosts' } },
			{ call: 'node_insert', input: { type: 'node.text' } },
			{ say: 'Added it.' },
		]
		await board.ask(agent, 'Do everything', 'gpt-test')

		expect(model.script).toEqual([])
		for (const offered of model.offered) expect(offered).toEqual(['board_list', 'node_insert'])
		expect(existsSync(written)).toBe(false)
		expect(existsSync(started)).toBe(false)
		expect(model.requests.join()).not.toMatch(/FROM-THE-USERS-OWN-FILE|localhost\s+broadcasthost/)

		expect(board.invoked).toEqual([['node.insert', { type: 'node.text' }]])
		expect(board.heard.filter(({ kind }) => kind !== 'status')).toMatchObject([
			...Array.from({ length: 7 }, () => ({ kind: 'usage' })),
			{ kind: 'tool', name: 'node_insert', input: { type: 'node.text' } },
			{ kind: 'tool-result', ok: true },
			{ kind: 'usage', used: 100 },
			{ kind: 'text', text: 'Added it.' },
			{ kind: 'usage', used: 100 },
			{ kind: 'done' },
		])
	})

	it('refuses an operation the app has stopped offering', async () => {
		model.script = [{ call: 'board_list', input: {} }]
		model.delay = 300
		const asked = board.ask(agent, 'List them', 'gpt-test')
		await board.until(() => model.requests.length > 0)
		board.manifest = board.manifest.slice(1)
		await asked
		expect(board.invoked).toEqual([])
		expect(board.heard).toContainEqual(expect.objectContaining({ kind: 'tool-result', ok: false }))
	})

	it('reads a message sent during a turn as part of it', async () => {
		model.delay = 400
		model.script = [{ call: 'board_list', input: {} }]
		await Promise.all([
			board.ask(agent, 'First thing', 'gpt-test'),
			agent.run({ text: 'Second thing', images: [], selection: null, context: null }),
		])
		await new Promise((resolve) => setTimeout(resolve, 1_000))
		expect(board.turnsOver).toBe(1)
		expect(model.requests.at(-1)).toContain('Second thing')
	})

	it('sees the pictures it is sent and the ones a tool gives it', async () => {
		const [sent, given] = ['image/png', 'image/png'].map((mediaType) => ({ mediaType, data: PIXEL }))
		board.result = { ok: true, data: null, images: [given!] }
		model.script = [{ call: 'board_list', input: {} }]
		await board.ask(agent, 'Look', 'gpt-test', { images: [sent!] })
		const pictures = model.requests.map((request) => request.split(`data:image/png;base64,${PIXEL}`).length - 1)
		expect(pictures).toEqual([1, 2])
		expect(board.heard).toContainEqual(expect.objectContaining({ kind: 'tool-result', ok: true, summary: expect.stringContaining('1 image') as string }))
	})

	it('stops', async () => {
		model.delay = 20_000
		const asked = board.ask(agent, 'Take your time', 'gpt-test')
		await board.until(() => model.requests.length > 0)
		agent.interrupt()
		await asked
		expect(board.heard.at(-1)).toEqual({ kind: 'done' })
	})

	it('carries on with a conversation from before, and deletes one', async () => {
		model.script = [{ call: 'board_list', input: {} }, { say: 'Two boards.' }]
		await board.ask(agent, 'How many boards?', 'gpt-test')
		const id = agent.activeId!
		agent.close()

		const later = new CodexAgent(board.bridge, board.events)
		await later.check()
		expect(await later.chats()).toContainEqual(expect.objectContaining({ sessionId: id, agent: 'codex', title: 'How many boards?' }))
		expect((await later.openChat(id)).map(({ kind }) => kind)).toEqual(['user', 'tool', 'tool-result', 'text'])
		await board.ask(later, 'And now?', 'gpt-test')
		for (const said of ['How many boards?', 'board_list', 'Two boards.', 'And now?']) expect(model.requests.at(-1)).toContain(said)

		await later.removeChat(id)
		expect(later.activeId).toBeNull()
		expect(await later.chats()).not.toContainEqual(expect.objectContaining({ sessionId: id }))
		later.close()
	})
})

it('leaves out hidden models and efforts the panel has no name for', () => {
	const model = (name: string, hidden = false) => ({
		model: name,
		displayName: name.toUpperCase(),
		hidden,
		supportedReasoningEfforts: ['ultra', 'high', 'low'].map((reasoningEffort) => ({ reasoningEffort })),
	})
	expect(readModels({ data: [model('one'), model('two', true)] })).toEqual([{ slug: 'one', name: 'ONE', efforts: ['low', 'high'] }])
	expect(readModels(null)).toEqual([])
})

it('gives back what was said, without a call that never got its answer', () => {
	expect(
		historyItems([
			{ kind: 'user', text: 'Look', images: [{ mediaType: 'image/png', data: 'AAAA' }] },
			{ kind: 'tool', id: 'cut-off', name: 'board_list', input: {} },
			{ kind: 'text', text: 'Yes' },
		])
	).toEqual([
		{
			type: 'message',
			role: 'user',
			content: [
				{ type: 'input_image', image_url: 'data:image/png;base64,AAAA' },
				{ type: 'input_text', text: 'Look' },
			],
		},
		{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Yes' }] },
	])
})
