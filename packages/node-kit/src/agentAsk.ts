import { atom } from '@lifeboard/canvas'

/**
 * Asks the agent something for the person: "check my answers", from a button beside them. The app puts it
 * in the chat as their message and opens the panel, so what was asked and what came of it are both in view.
 */
const asker = atom<((text: string) => void) | null>('lifeboard:agent-asker', null)

/** Set by the app while an agent is ready for a message, and cleared when it isn't. */
export const setAgentAsker = (ask: ((text: string) => void) | null): void => void asker.set(ask)

/** Sends a message to the agent, or null when none is ready: a button for it is not drawn then. */
export const agentAsker = (): ((text: string) => void) | null => asker.get()
