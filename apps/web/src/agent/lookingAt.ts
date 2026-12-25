import { atom, computed } from '@lifeboard/canvas'
import { getExtensionPage, getExtensionWindow, getOpenWindows, isExtensionEnabled } from '@lifeboard/node-kit'

/**
 * What the person has open besides a board: an extension's page and its windows, each in the line it
 * gives of itself (`agentContext`). Sent with every message, so "is this right?" over an open page of a
 * book is a question that can be answered.
 */
const page = atom<{ id: string; path: string } | null>('lifeboard:agent-page', null)
export const setPageInView = (next: { id: string; path: string } | null): void => void page.set(next)

const lines = computed('lifeboard:agent-looking', (): readonly string[] => {
	const now = page.get()
	const found = now && getExtensionPage(now.id)
	const ofPage = found && isExtensionEnabled(found.extension.id) ? found.page.agentContext?.(now.path) : null
	const ofWindows = getOpenWindows()
		.filter((w) => !w.minimised)
		.map((w) => getExtensionWindow(w.id)?.agentContext?.(w.params))
	return [ofPage, ...ofWindows].filter((line): line is string => !!line)
})
export const lookingAt = (): readonly string[] => lines.get()
