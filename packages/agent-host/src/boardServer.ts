import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { AgentBridge } from '@lifeboard/mcp-server/bridge'
import { buildToolServer } from './tools.js'

export interface BoardServer {
	url: string
	token: string
	close(): void
}

/**
 * The board's tools as an MCP server on this machine, for an agent that can only be given tools that way.
 *
 * Any program here can reach the port, so a request needs the token, which is new for each conversation
 * and goes to the agent alone. Every request builds its tools afresh from what the app offers right then.
 */
export async function serveBoard(bridge: AgentBridge, log: (message: string) => void): Promise<BoardServer> {
	const token = randomBytes(24).toString('base64url')
	const http = createServer((request, response) => {
		if (request.headers.authorization !== `Bearer ${token}`) {
			response.writeHead(401).end()
			return
		}
		if (request.method !== 'POST') {
			response.writeHead(405).end()
			return
		}
		void (async () => {
			const tools = buildToolServer(bridge, bridge.getManifest() ?? [], log)
			const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
			response.on('close', () => void tools.close())
			try {
				await tools.connect(transport)
				await transport.handleRequest(request, response)
			} catch (error) {
				log(`The board's tools failed to answer: ${error instanceof Error ? error.message : String(error)}`)
				if (!response.headersSent) response.writeHead(500).end()
			}
		})()
	})
	await new Promise<void>((resolve, reject) => {
		http.once('error', reject)
		http.listen(0, '127.0.0.1', resolve)
	})
	const { port } = http.address() as AddressInfo
	return {
		url: `http://127.0.0.1:${port}/mcp`,
		token,
		close: () => {
			http.close()
			http.closeAllConnections()
		},
	}
}
