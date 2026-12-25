import { atom } from '@lifeboard/canvas'
import { isExtensionEnabled } from '@lifeboard/node-kit'
import type { ComponentType } from 'react'

/**
 * What other extensions add to a skill's own window (Practice draws it): where to learn it, its
 * flashcards. Here beside the tree sources, so none of them has to know the others.
 */
export interface SkillPart {
	id: string
	/** The extension it comes from: switched off, its part goes. */
	extension: string
	/** Low first. */
	order: number
	/** Draws its own heading, and nothing at all when it has nothing to say of this node. */
	Component: ComponentType<{ nodeId: string }>
}

const parts = atom<readonly SkillPart[]>('lifeboard:skill-parts', [])

export function registerSkillPart(part: SkillPart): void {
	parts.set([...parts.get().filter((p) => p.id !== part.id), part].sort((a, b) => a.order - b.order))
}

export const skillParts = (): readonly SkillPart[] => parts.get().filter((p) => isExtensionEnabled(p.extension))
