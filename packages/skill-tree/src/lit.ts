import { atom } from '@lifeboard/canvas'

/** Some nodes picked out of every tree on screen, the rest drawn faint: what one book teaches, say. On this device, until put out. */
export interface Lit {
	label: string
	nodeIds: ReadonlySet<string>
}

const lit = atom<Lit | null>('lifeboard:lit-nodes', null)
export const getLit = (): Lit | null => lit.get()
export const lightNodes = (label: string, nodeIds: Iterable<string>): void => void lit.set({ label, nodeIds: new Set(nodeIds) })
export const putOut = (): void => void lit.set(null)
