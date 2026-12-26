import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { isRecord } from './agent.js'

export interface LineRpcOptions {
	cwd: string
	env: NodeJS.ProcessEnv
	onNotification?: (method: string, params: Record<string, unknown>) => void
	/** Answers what the program asks. Throwing refuses it, which is also what happens without this. */
	onRequest?: (method: string, params: Record<string, unknown>) => Promise<unknown>
	/** It stopped without `close` being called. `reason` is the last thing it printed. */
	onExit?: (reason: string) => void
}

export class RpcError extends Error {}

/** A program that speaks JSON-RPC on its stdin and stdout, one message a line, as Codex and ACP agents do. */
export class LineRpc {
	private readonly child: ChildProcess
	private readonly options: LineRpcOptions
	private readonly waiting = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>()
	private nextId = 1
	private closed = false

	constructor(command: string, args: string[], options: LineRpcOptions) {
		this.options = options
		const child = spawn(command, args, { cwd: options.cwd, env: options.env, stdio: ['pipe', 'pipe', 'pipe'] })
		this.child = child

		let printed = ''
		child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
			printed = `${printed}${chunk}`.slice(-500)
		})
		createInterface({ input: child.stdout }).on('line', (line) => this.read(line))
		// Writing to a program that has just died. `close` says so below.
		child.stdin.on('error', () => {})

		const over = (reason: string) => {
			if (this.closed) return
			this.end(reason)
			options.onExit?.(reason)
		}
		child.on('error', (error) => over(error.message))
		child.on('close', () => over(printed.trim().split('\n').pop() || 'It stopped.'))
	}

	private end(reason: string): void {
		this.closed = true
		for (const { reject } of this.waiting.values()) reject(new RpcError(reason))
		this.waiting.clear()
	}

	private read(line: string): void {
		let message: unknown
		try {
			message = JSON.parse(line)
		} catch {
			return
		}
		if (this.closed || !isRecord(message)) return

		if (typeof message.method === 'string') {
			const params = isRecord(message.params) ? message.params : {}
			if (message.id === undefined) this.options.onNotification?.(message.method, params)
			else void this.answer(message.id, message.method, params)
			return
		}
		const waiter = this.waiting.get(Number(message.id))
		if (!waiter) return
		this.waiting.delete(Number(message.id))
		if (isRecord(message.error)) waiter.reject(new RpcError(String(message.error.message ?? 'It refused.')))
		else waiter.resolve(message.result)
	}

	private async answer(id: unknown, method: string, params: Record<string, unknown>): Promise<void> {
		try {
			if (!this.options.onRequest) throw new Error(`${method} is not available.`)
			this.write({ id, result: await this.options.onRequest(method, params) })
		} catch (error) {
			this.write({ id, error: { code: -32601, message: error instanceof Error ? error.message : String(error) } })
		}
	}

	private write(message: object): void {
		if (!this.closed) this.child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
	}

	/** Without `timeout`, it waits for as long as the program runs. */
	call(method: string, params: object, timeout?: number): Promise<unknown> {
		if (this.closed) return Promise.reject(new RpcError('It stopped.'))
		const id = this.nextId++
		return new Promise((resolve, reject) => {
			const timer = timeout
				? setTimeout(() => {
						this.waiting.delete(id)
						reject(new RpcError(`${method} got no answer.`))
					}, timeout)
				: undefined
			this.waiting.set(id, {
				resolve: (result) => {
					clearTimeout(timer)
					resolve(result)
				},
				reject: (error) => {
					clearTimeout(timer)
					reject(error)
				},
			})
			this.write({ id, method, params })
		})
	}

	notify(method: string, params?: object): void {
		this.write({ method, ...(params ? { params } : {}) })
	}

	close(): void {
		if (this.closed) return
		this.end('It was closed.')
		this.child.kill()
	}
}
