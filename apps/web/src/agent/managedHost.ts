import type { AgentHostState } from '../desktop/api'
import { desktop } from '../desktop/desktop'

/**
 * The agent host that something else runs for the panel: the desktop app, or the dev server.
 *
 * Neither its port nor its token is ever stored. Both are new on every start, so a stored copy would
 * only be a stale one.
 */

export type ManagedHost = AgentHostState & { by: 'desktop' | 'dev' }

let current: ManagedHost | null = null
const listeners = new Set<() => void>()

/** `null` in a browser, where nothing can run one. */
export function getManagedHost(): ManagedHost | null {
	return current
}

export function subscribeToManagedHost(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

function set(next: ManagedHost | null): void {
	current = next
	for (const listener of listeners) listener()
}

/** Follows whichever host there is. Returns the stop. */
export function followManagedHost(): () => void {
	if (desktop?.agentHost) return desktop.agentHost.onState((state) => set({ ...state, by: 'desktop' }))
	// Compiled to a constant, so a build carries neither the poll nor its request.
	if (!import.meta.env.DEV) return () => {}

	const controller = new AbortController()
	void discoverDevHost(controller.signal).then((state) => {
		if (!controller.signal.aborted) set(state && { ...state, by: 'dev' })
	})
	return () => controller.abort()
}

const ENDPOINT = '/__lifeboard/agent-host'

/** The dev server starts the host as it boots, and a cold `node` can take longer than this page to load. */
const ATTEMPTS = 20
const INTERVAL_MS = 250

/** What `vite/agentHost.ts` answers, or `null` when this isn't a dev server that has one. Never rejects. */
export async function discoverDevHost(signal?: AbortSignal): Promise<AgentHostState | null> {
	for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
		if (signal?.aborted) return null
		try {
			const response = await fetch(ENDPOINT, { signal })
			const body: unknown = await response.json()
			// 503 is "still starting". Anything else won't change until the dev server is restarted.
			if (response.status !== 503) return read(response.status, body)
		} catch {
			// The dev server restarting under us, or a page it answers everything else with. Ask again.
		}
		await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS))
	}
	return null
}

function read(status: number, body: unknown): AgentHostState | null {
	if (typeof body !== 'object' || body === null) return null
	const { port, token, reason } = body as Record<string, unknown>
	if (status === 200 && typeof port === 'number' && Number.isInteger(port) && port > 0 && typeof token === 'string' && token) {
		return { state: 'ready', port, token }
	}
	return typeof reason === 'string' ? { state: 'failed', reason } : null
}
