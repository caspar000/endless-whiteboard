import { atom } from '@lifeboard/canvas'
import type { ComponentType } from 'react'

/**
 * Windows an extension opens over the app, whatever is on screen: a board, a page, Settings
 * (`Extension.windows`). An overlay is a board's and goes with it; a practice session or an open book has
 * to stay while you move about.
 *
 * node-kit owns which are open, the app draws their frames (`apps/web/src/app/ExtensionWindows.tsx`), and
 * the extension draws what is in them.
 */
export interface ExtensionWindow {
	/** Namespaced like an extension id: `<extension>.<name>`. */
	id: string
	/** The name on its frame, from what it was opened with. Read through atoms, so it may change. */
	title: (params: WindowParams) => string
	/** `side` is a panel at the right, which the board makes room for; `wide` covers most of the app, for reading. */
	size: 'side' | 'wide'
	Component: ComponentType<ExtensionWindowProps>
	/** Drawn on its bar while it is minimised: a running timer. */
	Minimised?: ComponentType<{ params: WindowParams }>
	/**
	 * What the agent is told while this window is open, in a line or two: which skill, which page
	 * (`agentContext` in `extensions.ts`). `null` for nothing.
	 */
	agentContext?: (params: WindowParams) => string | null
	/** Asked before it closes; `false` keeps it open. */
	mayClose?: (params: WindowParams) => boolean
}

/** What a window is opened with: plain values, so the same window can be found again. */
export type WindowParams = Readonly<Record<string, string>>

export interface ExtensionWindowProps {
	params: WindowParams
	close: () => void
	minimise: () => void
}

export interface OpenWindow {
	id: string
	params: WindowParams
	minimised: boolean
}

/** Open windows, the front one last. Each window opens once: opening it again changes what it shows. */
const open = atom<readonly OpenWindow[]>('lifeboard:extension-windows', [])

export const getOpenWindows = (): readonly OpenWindow[] => open.get()

export const isWindowOpen = (id: string): boolean => open.get().some((w) => w.id === id)

export function openWindow(id: string, params: WindowParams = {}): void {
	open.set([...open.get().filter((w) => w.id !== id), { id, params, minimised: false }])
}

export function closeWindow(id: string): void {
	if (isWindowOpen(id)) open.set(open.get().filter((w) => w.id !== id))
}

export function minimiseWindow(id: string, minimised = true): void {
	const window = open.get().find((w) => w.id === id)
	if (!window) return
	const next = { ...window, minimised }
	// Restored, it comes to the front.
	open.set(minimised ? open.get().map((w) => (w.id === id ? next : w)) : [...open.get().filter((w) => w.id !== id), next])
}
