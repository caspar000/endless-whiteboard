import { T } from '@lifeboard/canvas'
import { LayoutDashboard } from 'lucide-react'
import type { ComponentType } from 'react'
import { emptyPropsMigrations } from '../../migrations'
import { nodeScale } from '../../nodeScale'
import type { NodeComponentProps, NodeDefinition, NodeShape } from '../../registry'

export const BOARD_EMBED_TYPE = 'node.boardEmbed'

/**
 * Where an embed looks at its board from: the board's page point at the box's top-left corner, and
 * how many of the box's own units one of the board's takes. The box's units are its size before any
 * Shift-scale, so scaling the box zooms what it shows with it.
 */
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
	/** The window a live embed fits its board's content in, while it has no camera of its own. */
	fittedCamera?: (shapeId: string) => BoardEmbedCamera | undefined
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
	/*
	 * A plain resize grows the window at the same zoom, its content staying where it is on the board, so
	 * an embed that was fitting its content keeps the window it had. Shift-scale leaves the camera as it
	 * is: the box's own units grow, and the board in it with them.
	 */
	onResized(initial, next) {
		const camera = initial.props.camera ?? view?.fittedCamera?.(initial.id)
		if (!camera) return undefined
		const scale = nodeScale(initial)
		if (nodeScale({ meta: next.meta ?? initial.meta }) !== scale) return { camera }
		const k = camera.z * scale
		return { camera: { x: camera.x + (initial.x - next.x) / k, y: camera.y + (initial.y - next.y) / k, z: camera.z } }
	},
}
