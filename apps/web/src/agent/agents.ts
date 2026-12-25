import { setAgentModels } from './models'
import type { AgentInfo } from './protocol'

/** The agents the connected host knows: installed or not, signed in or not. Empty until one says. */
let agents: readonly AgentInfo[] = []
const listeners = new Set<() => void>()

export function getAgents(): readonly AgentInfo[] {
	return agents
}

export function subscribeToAgents(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

export function setAgents(next: readonly AgentInfo[]): void {
	agents = next
	setAgentModels(next.flatMap((agent) => agent.models))
	for (const listener of listeners) listener()
}
