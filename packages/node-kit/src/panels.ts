import { atom, type Editor } from '@lifeboard/canvas'
import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Command } from './commands'
import { getVisibleBoardPanels } from './extensions'

/**
 * Panels an extension opens beside a board, about that board (`Extension.panels`): Practice for the trees
 * on it. They take the agent panel's place at the right, one at a time, from a round button beside the
 * agent's.
 *
 * node-kit owns which is open and where in itself it is, the app draws the button and the frame
 * (`apps/web/src/app/BoardSidePanel.tsx`), and the extension draws what is in it.
 */
export interface BoardPanel {
	/** Namespaced like an extension id: `<extension>.<name>`. */
	id: string
	/** Its name among the group's panels. */
	label: string
	icon: LucideIcon
	/** The panels of one group share a button and a frame, and are switched between in it. */
	group: ExtensionGroup
	/** Whether it has anything to do with this board. Read through atoms, and on every change of the board, so keep it cheap. */
	shows: (board: BoardInFront) => boolean
	/** The extension's page with the same for every board, by its id. */
	page?: string
	/** Wrap it in `lazy`: a board needs none of it. */
	Component: ComponentType<BoardPanelProps>
	/** What the agent is told while it is open, in a line or two: `null` for nothing. */
	agentContext?: (board: BoardInFront, path: string) => string | null
}

/** One name for several pages or panels: a single row in the sidebar, a single button at a board. */
export interface ExtensionGroup {
	id: string
	label: string
	icon: LucideIcon
}

export interface BoardInFront {
	id: string
	name: string
	editor: Editor
}

export interface BoardPanelProps {
	board: BoardInFront
	/** Where in itself the panel is, kept for each board: '' at its start. */
	path: string
	onNavigate: (path: string) => void
}

const front = atom<BoardInFront | null>('lifeboard:board-in-front', null)
/** Told by the app: the board on screen, or `null` on a page. */
export function setBoardInFront(board: BoardInFront | null): void {
	const now = front.get()
	if (now?.id !== board?.id || now?.name !== board?.name || now?.editor !== board?.editor) front.set(board)
}

/** The panel last opened. It stays chosen on boards it has nothing for, and shows again on the next that it has. */
const chosen = atom<string>('lifeboard:board-panel', '')
let last = ''
/** Counts openings, so the app can bring a panel that is open already out from behind the agent's. */
const openings = atom<number>('lifeboard:board-panel-openings', 0)
export const panelOpenings = (): number => openings.get()
const paths = atom<Readonly<Record<string, string>>>('lifeboard:board-panel-paths', {})
const keyOf = (boardId: string, panelId: string) => `${boardId} ${panelId}`

/** The panels the board in front has a use for, in registration order. */
export function panelsHere(): BoardPanel[] {
	const board = front.get()
	return board ? getVisibleBoardPanels().filter((panel) => panel.shows(board)) : []
}

export const getChosenPanel = (): string => chosen.get()

/** The panel on screen: the one chosen, or another of its group where only that has something to show. */
export function getOpenPanel(): { panel: BoardPanel; board: BoardInFront; path: string } | null {
	const board = front.get()
	const id = chosen.get()
	if (!board || !id) return null
	const here = panelsHere()
	const group = getVisibleBoardPanels().find((p) => p.id === id)?.group.id
	const panel = here.find((p) => p.id === id) ?? here.find((p) => p.group.id === group)
	return panel ? { panel, board, path: paths.get()[keyOf(board.id, panel.id)] ?? '' } : null
}

/** Opens a panel beside the board in front, at `path` or where it was left. `false` when this board has no use for it. */
export function openPanel(id: string, path?: string): boolean {
	const board = front.get()
	if (!board || !panelsHere().some((p) => p.id === id)) return false
	last = id
	chosen.set(id)
	openings.set(openings.get() + 1)
	if (path !== undefined) paths.set({ ...paths.get(), [keyOf(board.id, id)]: path })
	return true
}

/** Opens a group's panel for the board in front: the one of it last open, or its first here. */
export function openPanelGroup(groupId: string): boolean {
	const here = panelsHere().filter((p) => p.group.id === groupId)
	const panel = here.find((p) => p.id === last) ?? here[0]
	return !!panel && openPanel(panel.id)
}

export const closePanel = (): void => void chosen.set('')
/** Has a panel open as soon as a board can show it: the app's, for the one open before a reload. */
export const choosePanel = (id: string): void => void chosen.set((last = id))

/** The ⌘K row that opens a panel. */
export const panelCommand = (panel: BoardPanel): Command => ({
	id: `${panel.id}.open`,
	title: `Open ${panel.label} beside the board`,
	group: 'Navigate',
	when: () => panelsHere().some((p) => p.id === panel.id),
	run: () => void openPanel(panel.id),
})
