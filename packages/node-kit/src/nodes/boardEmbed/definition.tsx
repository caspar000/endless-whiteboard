import { T } from '@lifeboard/canvas'
import { LayoutDashboard } from 'lucide-react'
import type { ComponentType } from 'react'
import { emptyPropsMigrations } from '../../migrations'
import type { NodeComponentProps, NodeDefinition, NodeShape } from '../../registry'

export const BOARD_EMBED_TYPE = 'node.boardEmbed'

/** Where an embed looks at its board from, in that board's page space. */
export interface BoardEmbedCamera {
	x: number
	y: number
	z: number
}

export interface BoardEmbedProps {
	/** The embedded board's id; `''` until one is picked. */
	boardId: string
	/** The window onto the board, saved on this embed; `null` fits the board's content (docs/metaboard-plan.md). */
	camera: BoardEmbedCamera | null
}

export type BoardEmbedShape = NodeShape<BoardEmbedProps>

/**
 * What only the app can do for an embed: it knows the boards, draws them and opens them. node-kit holds
 * the type so the server's schema has it; the app installs this at startup (`setBoardEmbedView`), and
 * without it (the server, a test) an embed draws nothing.
 */
export interface BoardEmbedView {
	Component: ComponentType<NodeComponentProps<BoardEmbedProps>>
	/** The board's name, for pickers, tables and ⌘K's `@`. */
	label?: (boardId: string) => string | undefined
}

let view: BoardEmbedView | null = null

export function setBoardEmbedView(next: BoardEmbedView): void {
	view = next
}

function BoardEmbedSlot(props: NodeComponentProps<BoardEmbedProps>) {
	const Component = view?.Component
	return Component ? <Component {...props} /> : null
}

/**
 * Another board, shown in a box on this one (docs/metaboard-plan.md). Core rather than an extension: it
 * is part of what a board is, so nothing can switch it off.
 */
export const boardEmbedNodeDefinition: NodeDefinition<BoardEmbedProps> = {
	type: BOARD_EMBED_TYPE,
	label: 'Board',
	insertTitle: 'Embed board…',
	icon: '▦',
	toolbarIcon: LayoutDashboard,
	props: {
		boardId: T.string,
		camera: T.object({ x: T.number, y: T.number, z: T.number }).nullable(),
	},
	migrations: emptyPropsMigrations(),
	defaultProps: () => ({ boardId: '', camera: null }),
	defaultSize: { w: 480, h: 320 },
	component: BoardEmbedSlot,
	// Editing an embed is picking its board; phase 3 makes it working inside the board.
	canEdit: true,
	// The label stands above the box; the component clips the board itself.
	clip: false,
	// What it shows changes without its element changing (a preview redrawn, later a live board).
	gpu: false,
	getLabel: (shape) => view?.label?.(shape.props.boardId),
}
