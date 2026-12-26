import { atom } from '@lifeboard/canvas'
import { isExtensionEnabled } from '@lifeboard/node-kit'
import type { ComponentType } from 'react'

/**
 * What asks questions about a skill that is known rather than done (Recall, `packages/recall`). Practice
 * can't name it, since it builds on Practice, so it registers here. Without it, theory is ticked by hand
 * and gone over from memory.
 */
export interface TheoryPart {
	/** The extension it comes from: switched off, Practice goes on without it. */
	extension: string
	/** What to do next with such a skill, at the top of its window. */
	Steps: ComponentType<{ nodeId: string }>
	/** Goes through its questions as a step of a session, and says how that went. */
	Cards: ComponentType<{ nodeId: string; onDone: (how: 'fine' | 'shaky') => void }>
	/** Whether it has any questions for a skill. */
	has: (nodeId: string) => boolean
}

const part = atom<TheoryPart | null>('lifeboard:practice-theory', null)
export const registerTheory = (next: TheoryPart): void => void part.set(next)
export const theoryPart = (): TheoryPart | null => {
	const now = part.get()
	return now && isExtensionEnabled(now.extension) ? now : null
}
