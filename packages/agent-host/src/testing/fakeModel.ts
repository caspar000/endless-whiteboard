import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { isRecord } from '../agent.js'

/** What the model does on its next turn to speak. */
export type Move = { say: string } | { call: string; input: Record<string, unknown> } | { patch: string }

export interface FakeModel {
	url: string
	/** The names of the tools it was offered, for each request that offered any. */
	offered: string[][]
	/** Every request's body. */
	requests: string[]
	/** What it does, in order. After the last one it says "done". */
	script: Move[]
	/** Holds every answer back this long. */
	delay: number
	close(): void
}

/** A model on this machine that does as it is told, for the APIs Codex and OpenCode speak. It costs nothing. */
export async function fakeModel(): Promise<FakeModel> {
	let answers = 0
	const http = createServer((request, response) => {
		const chunks: Buffer[] = []
		request.on('data', (chunk: Buffer) => chunks.push(chunk))
		request.on('end', () => {
			const text = Buffer.concat(chunks).toString()
			const responses = request.url?.endsWith('/responses')
			if (!responses && !request.url?.endsWith('/chat/completions')) {
				response.writeHead(404).end()
				return
			}
			const body: unknown = JSON.parse(text)
			const tools = isRecord(body) && Array.isArray(body.tools) ? body.tools.filter(isRecord) : []
			model.requests.push(text)
			model.offered.push(tools.map((tool) => String((isRecord(tool.function) ? tool.function : tool).name ?? tool.type)))
			const move = model.script.shift() ?? { say: 'done' }
			setTimeout(() => {
				response.writeHead(200, { 'content-type': 'text/event-stream' })
				;(responses ? speakResponses : speakChat)(response, move, `call_${++answers}`)
				response.end()
			}, model.delay)
		})
	})
	await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
	const model: FakeModel = {
		url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/v1`,
		offered: [],
		requests: [],
		script: [],
		delay: 0,
		close: () => {
			http.close()
			http.closeAllConnections()
		},
	}
	return model
}

/** OpenAI's Responses API, which Codex speaks. */
function speakResponses(response: ServerResponse, move: Move, id: string): void {
	const send = (type: string, data: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
	const item =
		'say' in move
			? { type: 'message', id, role: 'assistant', content: [{ type: 'output_text', text: move.say }] }
			: 'patch' in move
				? { type: 'custom_tool_call', id, call_id: id, name: 'apply_patch', input: move.patch }
				: { type: 'function_call', id, call_id: id, name: move.call, arguments: JSON.stringify(move.input) }
	send('response.created', { response: { id } })
	send('response.output_item.done', { item })
	const usage = { input_tokens: 90, input_tokens_details: null, output_tokens: 10, output_tokens_details: null, total_tokens: 100 }
	send('response.completed', { response: { id, usage } })
}

/** The chat completions API, which OpenCode speaks to most providers. */
function speakChat(response: ServerResponse, move: Move, id: string): void {
	const send = (delta: object, finish: string | null) =>
		response.write(
			`data: ${JSON.stringify({
				id,
				object: 'chat.completion.chunk',
				created: 1,
				model: 'fake',
				choices: [{ index: 0, delta, finish_reason: finish }],
				usage: finish ? { prompt_tokens: 90, completion_tokens: 10, total_tokens: 100 } : null,
			})}\n\n`
		)
	if ('say' in move) {
		send({ role: 'assistant', content: move.say }, null)
		send({}, 'stop')
	} else {
		const call = 'patch' in move ? { call: 'apply_patch', input: { patchText: move.patch } } : move
		const fn = { name: call.call, arguments: JSON.stringify(call.input) }
		send({ role: 'assistant', tool_calls: [{ index: 0, id, type: 'function', function: fn }] }, null)
		send({}, 'tool_calls')
	}
	response.write('data: [DONE]\n\n')
}
