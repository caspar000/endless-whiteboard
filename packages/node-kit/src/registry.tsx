import {
	BaseBoxShapeUtil,
	Circle2d,
	Group2d,
	HTMLContainer,
	Rectangle2d,
	T,
	TLBaseShape,
	TLPropsMigrations,
	type Editor,
	type RecordProps,
	type TLAnyShapeUtilConstructor,
	type TLBaseBoxShape,
	type TLResizeInfo,
	type TLShape,
	type TLShapePartial,
	type TLShapeUtilCanBindOpts,
	resizeBox,
	getGpuSnapshots,
	useValue,
	type GpuPrimitive,
} from '@lifeboard/canvas'
import type { ComponentType } from 'react'
import type { PropertyValue } from './properties/types'
import type { ShapeProperties } from './properties/values'
import { hasCardPopup } from './cardPopup'
import { SCALE_META_KEY, nodeScale, scaleStep } from './nodeScale'
import { useAutoHeight } from './useAutoHeight'

/**
 * Box geometry is owned by the factory, not by definitions. A definition never declares or
 * defaults `w`/`h` — see `createNodeShapeUtil`. This is what lets a future plugin-supplied
 * definition be structurally incapable of getting box-ness wrong.
 */
export interface NodeBaseProps {
	w: number
	h: number
}

/**
 * The shape type a node definition sees. Structural on purpose: tldraw 5's `TLShape` is a closed
 * union keyed by `TLGlobalShapePropsMap` (see `shape-types.ts`), which a runtime-loaded plugin can
 * never augment. Writing definitions against this structural type — and casting once, inside the
 * factory — is what keeps the plugin path open.
 */
export type NodeShape<Props extends object = object> = TLBaseShape<string, Props & NodeBaseProps>

export interface NodeComponentProps<Props extends object> {
	shape: NodeShape<Props>
	isEditing: boolean
	editor: Editor
}

/**
 * What a point on a node *means* to something dropped there — a kanban lane, a day on a calendar.
 *
 * `values` rather than one key-and-property, because a position can say more than one thing: a calendar
 * day sets a date, a lane sets a status, and a two-axis matrix will set two numbers at once. `key`
 * exists alongside it purely so the node can say *which* target is lit up while a drag hovers.
 */
export interface DropTarget {
	/** Identifies the target for feedback — the lane's value, the day's ISO date. */
	key: string
	/** What dropping here writes, by property id. `null` empties a property; absent leaves it alone. */
	values: Readonly<Record<string, PropertyValue>>
}

/**
 * A node that shapes can be dropped onto: the **InteractionSpec** of `docs/views-plan.md`, and the
 * thing that makes space an input to a board rather than only an output.
 *
 * The node says what a drop *means*; the factory owns every dealing with tldraw's drag-and-drop system
 * — which shape is the target, when the callbacks fire, what has to be true for them to fire at all.
 * See `docs/tldraw-api-notes.md`: the rules there are unobvious and two of them are traps.
 */
export interface NodeDropSpec<Props extends object> {
	/**
	 * Whether this shape takes drops *at the moment*, checked per shape.
	 *
	 * A table does not; the same card showing a kanban does. It is also what tldraw's
	 * `canReceiveNewChildrenOfType` answers, so a `false` here keeps the node out of the paste-reparenting
	 * candidates as well.
	 */
	accepts(ctx: { editor: Editor; shape: NodeShape<Props> }): boolean
	/**
	 * Which types of shape it takes, when not every type: a backlog takes a syllabus track and nothing
	 * else. tldraw asks the same question of a new or pasted shape over this one, so leaving every other
	 * type out also keeps them from becoming its children. Every type when left out.
	 */
	acceptsType?(type: string): boolean
	/** What the cursor is over, in page coordinates. `null` for a part of the card that means nothing. */
	targetAt(ctx: {
		editor: Editor
		shape: NodeShape<Props>
		point: { x: number; y: number }
	}): DropTarget | null
	/** Apply the drop. One user action, so one undo entry. */
	apply(ctx: {
		editor: Editor
		shape: NodeShape<Props>
		shapes: TLShape[]
		target: DropTarget
	}): void
	/**
	 * Called as the cursor moves over the node with shapes in hand, and with `null` when the drag leaves
	 * or lands — for showing which lane is about to receive them.
	 *
	 * Feedback only: it must not write to the store. It fires on every pointer move, and a store
	 * transaction per move would put a drag's worth of records through tldraw's persistence throttle.
	 */
	hover?(ctx: {
		editor: Editor
		shape: NodeShape<Props>
		target: DropTarget | null
	}): void
}

/**
 * A lucide-style icon component, typed structurally so a definition (or extension) doesn't have to
 * use lucide at all — anything rendering an inline glyph from `size` fits.
 */
export type NodeToolbarIcon = ComponentType<{
	size?: number | string
	'aria-hidden'?: boolean | 'true' | 'false'
}>

/** How much of the screen a node fills in Quick look, and how far it may zoom to get there. */
export interface QuickLookPreset {
	/** Fraction of the viewport's width or height, whichever binds first. */
	fill?: number
	/** Camera zoom cap; `null` is the canvas's own maximum. */
	maxZoom?: number | null
}

/**
 * The single interface every smart node implements — and, unchanged, the future plugin SDK surface
 * (§4.1). A plugin is just something that supplies `NodeDefinition`s; the host already consumes
 * this interface, so adding a sandboxed runtime later needs no host refactor.
 */
export interface NodeDefinition<Props extends object = object> {
	/** Namespaced: `node.item` today, `plugin.<vendor>.<name>` later. */
	type: string
	/** Shown in the toolbar and menus — the UI is registry-driven, never per-type hardcoded (§7). */
	label: string
	/** The ⌘K command that adds one, when "Add <label>" is not what to call it. */
	insertTitle?: string
	/** Single character or short glyph for the toolbar button. */
	icon: string
	/**
	 * Optional richer toolbar icon (the app chrome uses lucide). The `icon` glyph is the fallback, so
	 * a definition without one — a plugin's, say — still gets a legible button.
	 */
	toolbarIcon?: NodeToolbarIcon
	/**
	 * Optional letter shortcut for this node's tool. The definition owns it — not an app-side map keyed
	 * by type — so an extension's node arrives with its shortcut. The app is still what merges it with
	 * tldraw's bindings; a clash means the letter silently does something else, so check before taking one.
	 */
	kbd?: string
	/** tldraw validators for this node's own props. JSON scalars only. `w`/`h` are injected. */
	props: { [K in keyof Props]: T.Validatable<Props[K]> }
	/** REQUIRED from v1 — every props change ships one (§7). */
	migrations: TLPropsMigrations
	defaultProps: () => Props
	/**
	 * Props adjusted to *where the node landed*, applied once as it is created.
	 *
	 * The shape passed in is the record tldraw is about to store, so its `parentId` is already
	 * resolved — a node drawn inside a frame arrives here parented to that frame, which is what lets
	 * a table default to reading the frame it was dropped into. Return a partial to merge over the
	 * defaults, or `null` to leave them alone.
	 *
	 * Hung off tldraw's `onBeforeCreate`, so **every** path runs it: the toolbar tool (click and
	 * drag), "Add …" in ⌘K, the context menu, the agent's operations — and paste and duplicate too.
	 * That last pair is the constraint on what belongs here: a hook may only fill in what nobody has
	 * chosen yet, never overwrite a setting a copied shape is carrying.
	 */
	onCreate?: (ctx: { editor: Editor; shape: NodeShape<Props> }) => Partial<Props> | null
	defaultSize: { w: number; h: number }
	component: ComponentType<NodeComponentProps<Props>>
	/**
	 * Why an agent can't change or delete one with the board operations, and what to call instead: for a
	 * node that is a view of something whose changes a person approves. It can still move one.
	 */
	agentEdits?: string
	/** `true` → double-click enters tldraw's editing state and the component gets `isEditing`. */
	canEdit?: boolean
	/**
	 * Runs on a plain click, which selects the node as well (a skill node opens its skill). A click with
	 * a key held is about the selection and doesn't run it. The clicks of a double-click do.
	 */
	onClick?: (ctx: { editor: Editor; shape: TLShape }) => void
	/** Whether a click would do anything now, which a pointer cursor over the node says. Always, without it. */
	canClick?: (shape: NodeShape<Props>) => boolean
	/**
	 * Claims a double-click before editing starts. Return `true` when it was handled (a skill node opens
	 * its menu); the node then does not enter editing, though Enter still edits it.
	 */
	onDoubleClick?: (ctx: { editor: Editor; shape: TLShape }) => boolean
	/**
	 * Props to change as the node is resized, given the shape as the drag began and the box it has now
	 * (its scale in `meta` when Shift is held). A board embed keeps its window's zoom this way.
	 */
	onResized?: (initial: NodeShape<Props>, next: { x: number; y: number; meta?: Partial<Record<string, unknown>> }) => Partial<Props> | undefined
	/**
	 * Every handle scales both axes: the node is a picture, and a picture with the wrong proportions is
	 * not a smaller picture.
	 *
	 * Combined with `autoHeight` this also says *how* the height is decided — by the content's aspect
	 * ratio rather than by a reflow — which is what `onResize` needs to know to keep a drag smooth.
	 * See the comment there; the book node is the case it was written for.
	 */
	aspectRatioLocked?: boolean
	/**
	 * A round node: the circle inside its box that is its outline, in the box's own units. Arrows end on
	 * the circle instead of the box's edge, so every arrow to a round node stops the same distance from
	 * its middle; clicks and the selection outline follow it too. `rest` is any other part of the box
	 * that still counts as the node for clicking (a caption below the circle). Without it, a node is
	 * its box. Selected, it shows that outline alone, without the square frame around it.
	 */
	outline?: (shape: NodeShape<Props>) => { cx: number; cy: number; r: number; rest?: { x: number; y: number; w: number; h: number } }
	/** The outline drawn on hover and selection, as SVG path data in the box's own units, where it isn't `outline`. It can go past the box: it changes nothing a click or a layout reads. */
	indicator?: (shape: NodeShape<Props>) => string | null
	/**
	 * Let the wheel scroll the node's own content instead of zooming the canvas.
	 *
	 * Applies **only while the node is being edited** — tldraw consults `canScroll` for the editing shape
	 * alone (`useGestureEvents.ts` checks `getEditingShapeId()` first). It is therefore not a way to make
	 * a node scrollable in display mode, where the shape must not swallow pointer events at all or it
	 * stops behaving like a shape.
	 */
	canScroll?: boolean
	/**
	 * `false` keeps this node in the page always. Otherwise the GPU layer draws it, zoomed out among
	 * many (docs/gpu-renderer-plan.md, phases 4–5), from what its element shows, read back from the
	 * page; the reader leaves to the page anything it can't copy exactly (a form control, a running
	 * animation, an iframe), so a node that's wrongly left on costs speed, not looks. A function is asked
	 * whenever a signal it reads changes.
	 */
	gpu?: boolean | (() => boolean)
	/**
	 * `true` lets this node leave the page on a big board: unmounted, not just hidden, while off
	 * screen or drawn by the GPU layer (docs/gpu-renderer-plan.md, phase 8). Only for a component
	 * that keeps no state of its own and shows nothing but its own props, so mounting it again later
	 * shows the same; a node that shows other shapes' data, plays, or scrolls must stay.
	 */
	canLeavePage?: boolean | ((shape: NodeShape<Props>) => boolean)
	/**
	 * Opt in to factory-derived height: the node's `h` tracks its rendered content. The node's props
	 * must include a boolean `autoHeight` that the user can pin off by dragging a vertical handle.
	 * See `useAutoHeight` for the mechanism and its guards.
	 */
	autoHeight?: { minHeight: number }
	/**
	 * How Quick look (Space) frames this node. Defaults suit a document: 85% of the screen, at most
	 * 2.5× zoom, past which text gets comically large. A picture wants `maxZoom: null`, which lets it
	 * zoom as far as the canvas allows.
	 */
	quickLook?: QuickLookPreset
	/**
	 * Shapes dragged onto this node mean something — see {@link NodeDropSpec}.
	 *
	 * Declaring this makes **every** shape of this type one of tldraw's drop targets, which is a decision
	 * with a cost: a target shadows whatever is beneath it, so a frame under this node stops adopting
	 * shapes dropped on it. `accepts` narrows what happens next, not what tldraw considers a target.
	 */
	drop?: NodeDropSpec<Props>
	/**
	 * Still registered so existing boards load and validate, but hidden from the toolbar, the canvas
	 * tools and the create menu. Use `getVisibleNodeDefinitions()` for anything user-facing.
	 */
	deprecated?: boolean
	/**
	 * `false`: never offered by the generic ways of making a node (the dock's picker, the generated
	 * "Add …" command, the context menu, the agent's `node.create`). Its extension makes it, somewhere
	 * the node means something: a Zettelkasten card only exists at a place in its box.
	 */
	offered?: boolean
	/** `false`: no resize handles. For a node whose size is part of what it is (an index card). */
	resizable?: boolean
	/**
	 * `false`: Shift on a handle resizes it like a plain drag instead of scaling it (DARK-7,
	 * `nodeScale.ts`). For a node whose content is laid out in the board's own units: a table's
	 * kanban and calendar stand real cards in their lanes, which a scaled drawing of the lanes would no
	 * longer line up with.
	 */
	scalable?: boolean
	/**
	 * `false`: the node may draw outside its box when it isn't being edited, as a sticky note's shadow
	 * falls past its paper. Its own component then keeps its content inside its bounds itself.
	 */
	clip?: boolean
	/**
	 * Stays where it is when dragged: a drag leaves it in place (the skill tree's maze is a locked
	 * structure), and it can't be turned. Code can still move it.
	 */
	pinned?: boolean
	/**
	 * What to call an instance of this node in rollup groups, table rows and pickers.
	 *
	 * The first rung of the `shapeLabel` ladder. Only needed when a node's name lives somewhere
	 * `ShapeUtil.getText` won't find it — which for our nodes is always, since they hold their own
	 * content in props.
	 */
	getLabel?: (shape: NodeShape<Props>) => string | undefined
	/**
	 * Property values *computed from this node's own props*, rather than stored in `shape.meta`.
	 *
	 * Almost never needed: since Phase 2 a shape's values live in its meta, which is what lets any
	 * shape — ours or tldraw's — carry any property. This is the seam for a node whose values are
	 * genuinely derived (the legacy item node, whose fields live in props; a future computed node).
	 * Stored values win over computed ones, because those are what the user edited.
	 */
	extractValues?: (shape: NodeShape<Props>) => ShapeProperties | null

	// RESERVED — not implemented in the MVP. A later app-side scheduler will call `refresh` and
	// write the result into props; rendering, persistence, undo and rollups already work on props.
	// dataProvider?: { refresh(props: Props): Promise<Partial<Props>>; intervalMs: number }
}

const BOX_PROPS = {
	w: T.nonZeroNumber,
	h: T.nonZeroNumber,
}

/**
 * The one way a node component writes to its own props.
 *
 * Two jobs. First, history: the write is wrapped in `editor.run`, so one user action is one undo
 * entry (§7) — nodes never have to remember to batch. Second, typing: a definition holds the
 * structural `NodeShape<Props>` whose `type` is `string`, which tldraw's closed-union `updateShape`
 * rejects. The cast lives here, once, instead of at every call site — and it is sound, because the
 * shape was created by `createNodeShapeUtil` from a definition whose props are exactly `Props`.
 */
export function updateNodeProps<Props extends object>(
	editor: Editor,
	shape: NodeShape<Props>,
	props: Partial<Props>
): void {
	editor.run(() => {
		editor.updateShape({ id: shape.id, type: shape.type, props } as unknown as TLShapePartial)
	})
}

/**
 * Turns a `NodeDefinition` into a tldraw `ShapeUtil`. This is the only tldraw-coupled file in the
 * project's node layer — the reason a tldraw swap or a plugin runtime is a contained change.
 */
export function createNodeShapeUtil<Props extends object>(
	def: NodeDefinition<Props>
): TLAnyShapeUtilConstructor {
	// `Shape` is the structural view the definition is written against; `TLBaseBoxShape` is what
	// tldraw's class hierarchy demands. The two are structurally identical for our shapes — a
	// `TLBaseShape` with numeric `w`/`h` — but TypeScript can't see that for an arbitrary `Props`,
	// because `TLBaseBoxShape` resolves through the closed `TLShape` union. Hence the casts below.
	// They are confined to this class, which is the whole reason this file exists.
	type Shape = NodeShape<Props>

	class NodeShapeUtil extends BaseBoxShapeUtil<TLBaseBoxShape> {
		static override type = def.type
		static override props = { ...BOX_PROPS, ...def.props } as unknown as RecordProps<TLBaseBoxShape>
		static override migrations = def.migrations

		override getDefaultProps(): TLBaseBoxShape['props'] {
			const props: Shape['props'] = { ...def.defaultProps(), ...def.defaultSize }
			return props as unknown as TLBaseBoxShape['props']
		}

		/** The definition's one look at where it was created — see `NodeDefinition.onCreate`. */
		override onBeforeCreate(shape: TLBaseBoxShape): TLBaseBoxShape | undefined {
			const props = def.onCreate?.({ editor: this.editor, shape: shape as unknown as Shape })
			if (!props) return undefined
			return { ...shape, props: { ...shape.props, ...props } } as unknown as TLBaseBoxShape
		}

		override canEdit(): boolean {
			return def.canEdit ?? false
		}

		// Only where the node has one: the select tool selects a node that takes clicks later, as the button comes up.
		override onClick = def.onClick && ((shape: TLBaseBoxShape) => {
			const { shiftKey, ctrlKey, altKey } = this.editor.inputs
			if (!shiftKey && !ctrlKey && !altKey) def.onClick!({ editor: this.editor, shape: shape as unknown as TLShape })
		})

		override hoverCursor(shape: TLBaseBoxShape) {
			return def.onClick && (def.canClick?.(shape as unknown as Shape) ?? true) ? ('pointer' as const) : undefined
		}

		// A round node's outline is all its selection draws: a square frame around it would fit nothing.
		override hideSelectionBoundsFg(): boolean {
			return !!def.outline
		}

		override hideSelectionBoundsBg(): boolean {
			return !!def.outline
		}

		override hideRotateHandle(): boolean {
			return def.pinned ?? false
		}

		override onDoubleClick(shape: TLBaseBoxShape) {
			// A partial that changes nothing is how a double-click handler tells the select tool it was
			// handled, so it neither edits nor crops.
			if (def.onDoubleClick?.({ editor: this.editor, shape: shape as unknown as TLShape })) return { id: shape.id, type: shape.type }
			return undefined
		}

		override canResize(): boolean {
			return def.resizable ?? true
		}

		override canLeavePage(shape: TLBaseBoxShape): boolean {
			const can = def.canLeavePage
			return typeof can === 'function' ? can(shape as unknown as Shape) : can === true
		}

		override canScroll(): boolean {
			return def.canScroll ?? false
		}

		override isAspectRatioLocked(): boolean {
			return def.aspectRatioLocked ?? false
		}

		/** Nodes are arrows' natural targets on a diagram board, so binding stays enabled. */
		override canBind(_opts: TLShapeUtilCanBindOpts): boolean {
			return true
		}

		/** A pinned node dragged goes straight back to where the drag started. */
		override onTranslate(initial: TLBaseBoxShape, current: TLBaseBoxShape) {
			if (!def.pinned || (initial.x === current.x && initial.y === current.y)) return
			return { id: current.id, type: current.type, x: initial.x, y: initial.y }
		}

		override onResize(shape: TLBaseBoxShape, info: TLResizeInfo<TLBaseBoxShape>) {
			const resized = this.resize(shape, info)
			const extra = def.onResized?.(shape as unknown as Shape, resized)
			return extra ? { ...resized, props: { ...resized.props, ...extra } } : resized
		}

		private resize(shape: TLBaseBoxShape, info: TLResizeInfo<TLBaseBoxShape>) {
			/*
			 * Shift held while dragging a handle scales the node rather than resizing it (DARK-7): the box
			 * and its content grow together, as a sticky note's do. See `nodeScale.ts`.
			 *
			 * Asked of the select tool's resizing state, not of Shift alone, because the editor resizes
			 * shapes for other reasons too (flipping, stretching, packing) and a key held by chance must
			 * not turn those into a scale. Each move is computed from the drag's first snapshot, so
			 * pressing or letting go of Shift mid-drag switches cleanly between the two.
			 */
			if (def.scalable !== false && this.editor.inputs.shiftKey && this.editor.isIn('select.resizing')) {
				const { scale, factor } = scaleStep(nodeScale(shape), info.scaleX, info.scaleY)
				// The drag's signs are kept: past the opposite edge the box moves to that side, as any
				// resize does. Nodes don't draw mirrored, so nothing turns over.
				const resized = resizeBox(shape, {
					...info,
					scaleX: (info.scaleX < 0 ? -1 : 1) * factor,
					scaleY: (info.scaleY < 0 ? -1 : 1) * factor,
				})
				return { ...resized, meta: { ...shape.meta, [SCALE_META_KEY]: scale } }
			}

			const resized = this.resizeContent(shape, info)
			// A drag that scaled for a while and then let go of Shift goes back to the scale it started
			// at: the frames that scaled wrote theirs, and a plain resize must not keep it.
			const live = this.editor.getShape(shape.id)
			const start = nodeScale(shape)
			if (live && nodeScale(live) !== start) return { ...resized, meta: { ...shape.meta, [SCALE_META_KEY]: start } }
			return resized
		}

		/** A plain resize: the box changes and the content lays itself out again in it. */
		private resizeContent(shape: TLBaseBoxShape, info: TLResizeInfo<TLBaseBoxShape>) {
			if (!def.autoHeight) return resizeBox(shape, info)

			/*
			 * A node whose height is a **picture's aspect ratio** rather than a reflow scales both axes
			 * together, and has nothing to pin.
			 *
			 * The reflow rule below is exactly wrong for it, and visibly so. Every pointer move recomputes
			 * from the drag's *initial* snapshot, so neutralising `scaleY` puts the height back to where
			 * the drag started while the width runs ahead; auto-height then corrects it a frame later,
			 * and the next move resets it again. Dragging a book card wider made its height flick between
			 * two values on every frame — the cover clipped against a card too short to hold it, and the
			 * property strip, which hangs at the bottom edge, jumped with it.
			 *
			 * Scaling proportionally is what the card already does in CSS (`width: 100%; height: auto` on
			 * the cover), so the shape's box tracks its content *during* the drag and auto-height has
			 * nothing left to correct. tldraw is told the same thing through `isAspectRatioLocked`, which
			 * is what makes an edge handle scale both axes rather than deform the picture.
			 */
			if (def.aspectRatioLocked) return resizeBox(shape, info)

			// Dragging a vertical handle is an explicit request for a fixed height, so pin it.
			const isVerticalHandle = info.handle === 'top' || info.handle === 'bottom'
			if (isVerticalHandle) {
				const resized = resizeBox(shape, info)
				return { ...resized, props: { ...resized.props, autoHeight: false } }
			}

			// Side and corner drags change the width; the height then re-derives from the reflow.
			//
			// `scaleY` is neutralised *before* calling `resizeBox` rather than overriding `h` after:
			// `resizeBox` computes `x`/`y` from the scaled height, so a post-hoc override would leave
			// the shape mis-positioned on any top-anchored drag.
			const autoHeightOn = (shape.props as { autoHeight?: boolean }).autoHeight !== false
			if (!autoHeightOn) return resizeBox(shape, info)

			/*
			 * Carrying the height *forward* rather than rewinding it to the start of the drag.
			 *
			 * tldraw hands every pointer move the shape as it was when the drag began, so `scaleY: 1`
			 * against that snapshot means "the height it had before you started" — while auto-height has
			 * been writing the height the content actually needs, once per frame, all the way through.
			 * The two then take turns: reset, correct, reset, correct. Reading the live height instead
			 * makes the drag monotonic — it lags the reflow by a frame, which is unavoidable, but it
			 * never goes backwards.
			 */
			const live = this.editor.getShape(shape.id)
			const height = (live?.props as { h?: number } | undefined)?.h ?? shape.props.h
			// Expressed as a scale rather than by patching the shape: `resizeBox` reads `h` off the
			// snapshot it is given, and `h` is validated non-zero, so this is exact.
			return resizeBox(shape, { ...info, scaleY: height / shape.props.h })
		}

		override getGeometry(shape: TLBaseBoxShape) {
			const round = def.outline?.(shape as unknown as Shape)
			if (!round) return super.getGeometry(shape)
			const circle = new Circle2d({ x: round.cx - round.r, y: round.cy - round.r, radius: round.r, isFilled: true })
			if (!round.rest) return circle
			const { x, y, w, h } = round.rest
			return new Group2d({ children: [circle, new Rectangle2d({ x, y, width: w, height: h, isFilled: true })] })
		}

		/** v5 replaced `indicator()` with `getIndicatorPath()`; see docs/tldraw-api-notes.md. */
		override getIndicatorPath(shape: TLBaseBoxShape): Path2D {
			const own = def.indicator?.(shape as unknown as Shape)
			if (own) return new Path2D(own)
			const path = new Path2D()
			const round = def.outline?.(shape as unknown as Shape)
			if (round) path.arc(round.cx, round.cy, round.r, 0, 2 * Math.PI)
			else path.rect(0, 0, shape.props.w, shape.props.h)
			return path
		}

		/** The hovered shape's outline, which is an SVG. */
		override indicator(shape: TLBaseBoxShape) {
			const own = def.indicator?.(shape as unknown as Shape)
			return own ? <path d={own} /> : super.indicator(shape)
		}

		override component(rawShape: TLBaseBoxShape) {
			const shape = rawShape as unknown as Shape
			const isEditing = this.editor.isShapeBeingEdited(shape.id)
			const Component = def.component
			const scale = def.scalable === false ? 1 : nodeScale(shape)

			// Called unconditionally — `enabled` gates the behaviour rather than the hook, so hook
			// order can never depend on which node type this is.
			const autoHeightOn =
				def.autoHeight !== undefined &&
				(shape.props as { autoHeight?: boolean }).autoHeight !== false
			const contentRef = useAutoHeight({
				editor: this.editor,
				shapeId: shape.id,
				shapeType: shape.type,
				currentHeight: shape.props.h,
				enabled: autoHeightOn,
				minHeight: def.autoHeight?.minHeight ?? 0,
				scale,
			})
			// A menu open over the card draws past its box (`cardPopup.ts`).
			const popup = useValue('lifeboard:node-popup', () => hasCardPopup(shape.id), [shape.id])

			return (
				<HTMLContainer
					id={shape.id}
					data-lb-popup={popup ? '' : undefined}
					style={{
						width: shape.props.w,
						height: shape.props.h,
						// Display mode must not swallow pointer events, or the shape stops behaving
						// like a shape (no drag, no marquee select). Editing components opt back in
						// on their own root — see §4.6.
						pointerEvents: isEditing ? 'all' : 'none',
						// Clipped in display mode so content stays inside the card's rounded bounds,
						// but *not* while editing: the item field editor and rollup config render as
						// popovers below the node, and `hidden` clipped them out of existence.
						overflow: isEditing || popup || def.clip === false ? 'visible' : 'hidden',
					}}
				>
					{/*
					 * The measured element. Its height must be *intrinsic* (never 100%) when
					 * auto-height is on, or the ResizeObserver would be measuring the container —
					 * i.e. this node's own output — and feed back on itself forever.
					 */}
					{/*
					 * A scaled node lays its content out in the box it would have at 1 and draws that
					 * `scale` times over, from the corner. At 1 the styles are the ones every node had
					 * before scaling existed, so an unscaled node is drawn exactly as it was.
					 */}
					<div
						ref={contentRef}
						className="lb-node__content"
						style={
							scale === 1
								? { width: '100%', height: autoHeightOn ? 'auto' : '100%' }
								: {
										width: shape.props.w / scale,
										height: autoHeightOn ? 'auto' : shape.props.h / scale,
										transform: `scale(${scale})`,
										transformOrigin: '0 0',
									}
						}
					>
						<Component shape={shape} isEditing={isEditing} editor={this.editor} />
					</div>
				</HTMLContainer>
			)
		}
	}

	/*
	 * `toGpu` lives on a subclass too, for the definitions that opted in: the GPU layer counts shapes
	 * on screen only while some util has the method at all.
	 */
	class GpuNodeShapeUtil extends NodeShapeUtil {
		override toGpu(shape: TLBaseBoxShape): GpuPrimitive[] | null {
			// The page draws a card with a menu open over it: the GPU would draw the card, not the menu.
			if (hasCardPopup(shape.id)) return null
			if (typeof def.gpu === 'function' && !def.gpu()) return null
			return getGpuSnapshots(this.editor).get(shape as unknown as TLShape) ?? null
		}
	}
	const Base = def.gpu === false ? NodeShapeUtil : GpuNodeShapeUtil

	// `TLAnyShapeUtilConstructor` is tldraw's own type for this — it's what `<Tldraw shapeUtils>`
	// accepts — so no cast is needed here.
	if (!def.drop) return Base

	/*
	 * The drop hooks live on a *subclass*, present only for a definition that asked for them.
	 *
	 * Not a flag inside always-present methods, because tldraw chooses its drop target by testing whether
	 * the util *has* these methods (`Editor.getDraggingOverShape`). Defining them unconditionally would
	 * make every node on every board a drop target — and since a target shadows whatever is under it,
	 * dropping a sticky on a note inside a frame would stop the frame adopting it. See
	 * `docs/tldraw-api-notes.md`.
	 */
	const drop = def.drop
	class DroppableNodeShapeUtil extends Base {
		/**
		 * tldraw's gate: with the default `false` the drop callback below is never called at all. It also
		 * decides whether a pasted shape can be reparented into this one, which is why it is asked per
		 * shape rather than answered `true` for the type.
		 */
		override canReceiveNewChildrenOfType(shape: TLBaseBoxShape, type: TLShape['type']): boolean {
			if (drop.acceptsType && !drop.acceptsType(type)) return false
			return drop.accepts({ editor: this.editor, shape: shape as unknown as Shape })
		}

		/**
		 * Both hooks, and both are needed.
		 *
		 * `onDragShapesIn` fires once, on the frame the shapes first arrive over this shape.
		 * `onDragShapesOver` fires on later frames — but only ones where the *cursor moved*
		 * (`DragAndDropManager` checks `cursorDidMove`), so on its own it misses the whole case of
		 * dragging in and pausing before letting go, which is exactly when someone is looking for
		 * confirmation of where the card will land.
		 */
		override onDragShapesIn(shape: TLBaseBoxShape): void {
			this.showDropTarget(shape)
		}

		override onDragShapesOver(shape: TLBaseBoxShape): void {
			this.showDropTarget(shape)
		}

		private showDropTarget(shape: TLBaseBoxShape): void {
			const typed = shape as unknown as Shape
			if (!drop.accepts({ editor: this.editor, shape: typed })) return
			// The cursor, not the dragged shape's centre — the same point tldraw picked this shape with.
			const point = this.editor.inputs.getCurrentPagePoint()
			drop.hover?.({
				editor: this.editor,
				shape: typed,
				target: drop.targetAt({ editor: this.editor, shape: typed, point }),
			})
		}

		override onDragShapesOut(shape: TLBaseBoxShape): void {
			drop.hover?.({ editor: this.editor, shape: shape as unknown as Shape, target: null })
		}

		override onDropShapesOver(shape: TLBaseBoxShape, shapes: TLShape[]): void {
			const typed = shape as unknown as Shape
			// Cleared first, and unconditionally: an early return below would otherwise leave a lane lit up
			// for a drop that never happened.
			drop.hover?.({ editor: this.editor, shape: typed, target: null })
			if (!drop.accepts({ editor: this.editor, shape: typed })) return
			const point = this.editor.inputs.getCurrentPagePoint()
			const target = drop.targetAt({ editor: this.editor, shape: typed, point })
			if (!target) return
			drop.apply({ editor: this.editor, shape: typed, shapes, target })
		}
	}
	return DroppableNodeShapeUtil
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const registry = new Map<string, NodeDefinition<never>>()

/** Which extension registered each type. Types with no owner are core and cannot be toggled off. */
const ownerByType = new Map<string, string>()

/**
 * Extension enablement, stored as the *disabled* set: an id nobody has ever toggled is enabled, so a
 * newly installed extension needs no persisted record to appear.
 *
 * Reactivity is the registry's own — a listener set consumed through React's `useSyncExternalStore`
 * — and deliberately **not** a tldraw atom. It was one first, and the toggles silently did nothing:
 * under Vite's dev prebundling this package's `atom` and the app's `useValue` can come from two
 * copies of tldraw's signal library, and dependency tracking never crosses that boundary. An SDK's
 * own state must not hinge on sharing a reactivity instance with its host.
 *
 * Enablement is deliberately **not** consulted by `getNodeDefinitions()`: it hides an extension's
 * types from creation UI, it never removes them from the schema. A board containing a disabled
 * extension's shapes must keep opening, validating and rendering — "off" means "stop offering",
 * not "stop working".
 */
let disabledExtensionIds: ReadonlySet<string> = new Set()

const registryListeners = new Set<() => void>()

/**
 * The visible list, cached so it is a *stable snapshot* between changes. `useSyncExternalStore`
 * demands this: a getSnapshot that builds a fresh array every call re-renders forever.
 */
let visibleCache: NodeDefinition<never>[] | null = null

function invalidateVisible(): void {
	visibleCache = null
	for (const listener of registryListeners) listener()
}

/**
 * Notifies on any change to what the UI should offer — a registration or an enablement flip.
 * Subscribe via `useSyncExternalStore` with `getVisibleNodeDefinitions` or `getDisabledExtensions`
 * as the snapshot; both keep stable identities between changes.
 */
export function subscribeToNodeDefinitions(listener: () => void): () => void {
	registryListeners.add(listener)
	return () => {
		registryListeners.delete(listener)
	}
}

/** The live disabled set — a stable reference between changes, replaced wholesale on each one. */
export function getDisabledExtensions(): ReadonlySet<string> {
	return disabledExtensionIds
}

export function isExtensionEnabled(id: string): boolean {
	return !disabledExtensionIds.has(id)
}

export function setExtensionEnabled(id: string, enabled: boolean): void {
	if (enabled !== disabledExtensionIds.has(id)) return
	const next = new Set(disabledExtensionIds)
	if (enabled) next.delete(id)
	else next.add(id)
	disabledExtensionIds = next
	invalidateVisible()
}

/** For persistence: the app saves this on toggle and replays it via `setDisabledExtensionIds` at startup. */
export function getDisabledExtensionIds(): string[] {
	return [...disabledExtensionIds]
}

export function setDisabledExtensionIds(ids: readonly string[]): void {
	disabledExtensionIds = new Set(ids)
	invalidateVisible()
}

/**
 * Which extension registered this type, or `undefined` for a core type.
 *
 * The seam for contributions *derived* from a node — the app's "Add <node>" commands, say, which
 * must be owned by the same extension so one toggle hides the node and everything generated from it.
 */
export function getNodeOwner(type: string): string | undefined {
	return ownerByType.get(type)
}

/** Whether the extension owning this type is enabled. Core types (no owner) are always enabled. */
export function isNodeTypeEnabled(type: string): boolean {
	const owner = ownerByType.get(type)
	return owner === undefined || isExtensionEnabled(owner)
}

/**
 * Bumped whenever the set of registered *types* changes — which is exactly when the editor's schema
 * changes, and therefore when its shape utils have to be rebuilt.
 *
 * A number rather than a derived list so it can be handed to `useSyncExternalStore` directly. In a
 * production build it settles at startup and never moves again; it exists for the two cases where
 * types appear later: vite HMR re-evaluating an extension, and (the point of all this) a
 * runtime-loaded plugin.
 */
let typesVersion = 0

export function getNodeTypesVersion(): number {
	return typesVersion
}

export function registerNode<Props extends object>(
	def: NodeDefinition<Props>,
	/** The extension this node arrived with; registrations without one are core and always enabled. */
	owner?: string
): void {
	if (registry.has(def.type)) {
		throw new Error(`Node type "${def.type}" is already registered`)
	}
	registry.set(def.type, def as unknown as NodeDefinition<never>)
	if (owner !== undefined) ownerByType.set(def.type, owner)
	typesVersion++
	invalidateVisible()
}

export function getNodeDefinition(type: string): NodeDefinition<never> | undefined {
	return registry.get(type)
}

/**
 * Every registered definition, including deprecated ones. **This is the schema source** — it is what
 * builds `shapeUtils`, so a type must stay here for as long as any board might still contain it.
 */
export function getNodeDefinitions(): NodeDefinition<never>[] {
	return [...registry.values()]
}

/**
 * The definitions a user should be offered: toolbar, canvas tools, create menu.
 *
 * Separate from `getNodeDefinitions()` because those two audiences genuinely differ the moment a type
 * is deprecated or its extension is toggled off — it must remain in the schema (or boards containing
 * it fail validation and won't open) while disappearing from the UI. One function serving both is a
 * latent bug.
 *
 * A stable snapshot between changes (see `visibleCache`), so it can be handed straight to
 * `useSyncExternalStore` with `subscribeToNodeDefinitions` — which is how the dock and the create
 * menu follow extension toggles live.
 */
export function getVisibleNodeDefinitions(): NodeDefinition<never>[] {
	visibleCache ??= [...registry.values()].filter(
		(def) => !def.deprecated && def.offered !== false && isNodeTypeEnabled(def.type)
	)
	return visibleCache
}

export function isNodeType(type: string): boolean {
	return registry.has(type)
}

/** Used by tests to get a clean registry. */
export function clearNodeRegistry(): void {
	registry.clear()
	ownerByType.clear()
	disabledExtensionIds = new Set()
	invalidateVisible()
}
