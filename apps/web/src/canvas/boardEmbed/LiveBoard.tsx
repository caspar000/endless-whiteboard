import {
	getNodeTypesVersion,
	nodeScale,
	setBoardOf,
	subscribeToNodeDefinitions,
	type BoardEmbedCamera,
} from '@lifeboard/node-kit'
import {
	Tldraw,
	atom,
	createTLStore,
	stopEventPropagation,
	useActions,
	useEditor,
	useTools,
	defaultBindingUtils,
	getGpuScene,
	react,
	useLocalStore,
	useValue,
	type Editor,
	type TLComponents,
	type TLShapeId,
	type TLStore,
} from '@lifeboard/canvas'
import { useSyncedStore } from '@lifeboard/canvas-sync/react'
import { STORE_MIGRATIONS } from '@lifeboard/schema'
import { createPortal } from 'react-dom'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { touchBoard, type BoardMeta } from '../../boards/boardIndex'
import { holdBoardOpen } from '../../boards/boardLock'
import { isUnderWay } from '../../boards/moveQueue'
import { useMoves } from '../../app/useBoards'
import { usePlatform } from '../../platform/PlatformContext'
import { createLifeboardAssetStore } from '../../persistence/assetStore'
import { takePendingRestore } from '../../persistence/pendingRestore'
import { persistenceKeyForBoard } from '../../persistence/tldrawLocalDb'
import { openBoardCache } from '../../server/boardUploads'
import { fetchServerAsset, syncUri } from '../../server/serverVault'
import { buildBoardShapeUtils, buildStoreShapeUtils } from '../boardShapeUtils'
import { CanvasBackground } from '../CanvasBackground'
import { CanvasToolbar } from '../CanvasToolbar'
import { createNodeTools } from '../nodeTools'
import { getShapeVisibility } from '../relationVisibility'
import { setTldrawUi } from '../tldrawUi'
import { nodeComponents, nodeUiOverrides } from '../uiOverrides'
import { embedDockSlot, getEnteredEmbed, setEnteredEmbed } from './entered'
import { markEmbeddedEditor } from './liveBudget'
import { fillFromSource, mirrorDocument } from './mirrorStore'
import { openBoardStore } from './openBoards'

/**
 * An embed's board, drawn live (docs/metaboard-plan.md, phases 2 and 3): an editor of its own, on a
 * copy of the board's store, read-only until the embed is entered. The copy is taken from the board's tab when it has one open,
 * and otherwise from the board loaded here, from this device's database or from the server.
 *
 * The editor sits inside the embed's box, so it is drawn in the board's order of shapes, but under
 * the inverse of the board's zoom (and the box's Shift-scale): its element is as big on screen as it
 * says it is, and the editor measures itself right. The board's zoom goes to its camera instead.
 */
export function LiveBoard({
	outer,
	shapeId,
	board,
	entered,
}: {
	outer: Editor
	shapeId: TLShapeId
	board: BoardMeta
	entered: boolean
}) {
	const tabStore = useValue('lifeboard:embed-tab-store', () => openBoardStore(board.id), [board.id])
	const props = { outer, shapeId, boardId: board.id, entered, readonly: board.role === 'view', local: board.vault !== 'server' }
	// Its picture shows until it is on the server: it must not be open while it goes up.
	const goingUp = isUnderWay(useMoves().find((job) => job.board.id === board.id)) && board.vault !== 'server'
	if (goingUp) return null
	if (tabStore) return <EmbedEditor key="tab" source={tabStore} {...props} />
	return board.vault === 'server' ? <ServerSource key="own" {...props} /> : <LocalSource key="own" {...props} />
}

interface EmbedProps {
	outer: Editor
	shapeId: TLShapeId
	boardId: string
	/** Being worked inside (phase 3). */
	entered: boolean
	/** Shared with this account to view: entered, it can be panned and zoomed, not changed. */
	readonly: boolean
	/** Kept on this device rather than the server. */
	local: boolean
}

/** The shape utils a board's editor and its store are built from, as `Board.tsx` builds them. */
function useBoardSchema() {
	const platform = usePlatform()
	const version = useSyncExternalStore(subscribeToNodeDefinitions, getNodeTypesVersion)
	const shapeUtils = useMemo(buildBoardShapeUtils, [version])
	const storeShapeUtils = useMemo(() => buildStoreShapeUtils(shapeUtils), [shapeUtils])
	const assets = useMemo(() => createLifeboardAssetStore(platform.blobs, fetchServerAsset), [platform])
	return { shapeUtils, storeShapeUtils, assets }
}

/**
 * Its own session, so the board's camera kept on this device isn't the one this load saves. Nothing
 * moves this store's camera anyway: the embed's editor runs on a copy.
 */
const EMBED_SESSION = 'lifeboard-embed'

/**
 * An imported board not opened since keeps its content waiting to be loaded by its own tab, which
 * brings it up to date first (`pendingRestore.ts`); until then its embed shows the picture.
 */
function LocalSource(props: EmbedProps) {
	const { kv } = usePlatform()
	const [waiting, setWaiting] = useState<boolean | null>(null)
	useEffect(() => {
		let cancelled = false
		void takePendingRestore(kv, props.boardId).then((snapshot) => !cancelled && setWaiting(snapshot !== undefined))
		return () => {
			cancelled = true
		}
	}, [kv, props.boardId])
	return waiting === false ? <LocalStoreSource {...props} /> : null
}

function LocalStoreSource(props: EmbedProps) {
	useEffect(() => holdBoardOpen(props.boardId), [props.boardId])
	const { storeShapeUtils, assets } = useBoardSchema()
	const source = useLocalStore({
		persistenceKey: persistenceKeyForBoard(props.boardId),
		sessionId: EMBED_SESSION,
		shapeUtils: storeShapeUtils,
		bindingUtils: defaultBindingUtils,
		migrations: STORE_MIGRATIONS,
		assets,
	})
	return source.status === 'synced-local' ? <EmbedEditor source={source.store} {...props} /> : null
}

function ServerSource(props: EmbedProps) {
	const { storeShapeUtils, assets } = useBoardSchema()
	const { boardId } = props
	const createStore = useCallback(
		() => createTLStore({ shapeUtils: storeShapeUtils, bindingUtils: defaultBindingUtils, migrations: STORE_MIGRATIONS, assets }),
		[storeShapeUtils, assets]
	)
	const createCache = useCallback(() => openBoardCache(boardId), [boardId])
	const source = useSyncedStore({ uri: syncUri(boardId), createStore, createCache })
	return source.status === 'synced-remote' ? <EmbedEditor source={source.store} {...props} /> : null
}

/** While loading, the preview picture under the editor shows through. */
const innerComponents: TLComponents = {
	...nodeComponents,
	Background: CanvasBackground,
	Grid: null,
	LoadingScreen: () => null,
	ErrorFallback: () => <div className="lb-embed__placeholder">This board couldn’t be shown</div>,
	// Its UI is up only while it is entered, and then all but its dock is the board's: menus and panels
	// stay out of the box, and the dock goes where the board's own was.
	MenuPanel: null,
	StylePanel: null,
	Toolbar: EmbedDock,
}

/** The embed's dock, drawn where the board's own dock stands (`CanvasToolbar`'s slot). */
function EmbedDock() {
	const slot = useValue(embedDockSlot)
	return slot ? createPortal(<CanvasToolbar />, slot) : null
}

/** Publishes the embed's tldraw actions and tools, so ⌘Z and the keymap reach its board. */
function EmbedUiBridge() {
	const editor = useEditor()
	setTldrawUi(editor, { actions: useActions(), tools: useTools() })
	return null
}

/** The window each live embed fits its board's content in, while it has no camera of its own. */
const fitted = new Map<string, BoardEmbedCamera>()

export function fittedCamera(shapeId: string): BoardEmbedCamera | undefined {
	return fitted.get(shapeId)
}

/** How often a pan or zoom inside an embed is written to it, at most. */
const CAMERA_WRITE_MS = 250

const EmbedEditor = memo(function EmbedEditor({
	source,
	outer,
	shapeId,
	boardId,
	entered,
	readonly,
	local,
}: EmbedProps & { source: TLStore }) {
	const { kv } = usePlatform()
	const { shapeUtils, storeShapeUtils, assets } = useBoardSchema()
	const nodeTools = useMemo(createNodeTools, [shapeUtils])
	const mirror = useMemo(() => {
		const store = createTLStore({ shapeUtils: storeShapeUtils, bindingUtils: defaultBindingUtils, migrations: STORE_MIGRATIONS, assets })
		fillFromSource(source, store)
		return store
	}, [source, storeShapeUtils, assets])
	const store = useMemo(() => ({ status: 'not-synced' as const, store: mirror }), [mirror])
	useLayoutEffect(() => {
		// Again, for anything that changed between the copy and now.
		fillFromSource(source, mirror)
		// What is done inside goes back to the board; a view-only board's copy keeps the editor's own
		// repairs (the page it makes on an empty board) to itself.
		return mirrorDocument(source, mirror, { writeBack: !readonly })
	}, [source, mirror, readonly])

	const [inner, setInner] = useState<Editor | null>(null)
	const live = useRef<HTMLDivElement>(null)
	// tldraw points the console's `editor` at every editor it makes; the board's stays the handle.
	const handle = useRef((window as { editor?: Editor }).editor)
	// Read by the camera reactor, which doesn't run again for a prop.
	const enteredAtom = useMemo(() => atom('lifeboard:embed-entered', entered), [])
	enteredAtom.set(entered)

	const onMount = useCallback(
		(editor: Editor) => {
			markEmbeddedEditor(editor)
			setBoardOf(editor, boardId)
			// No WebGL context per embed: its nodes are drawn by the page. Not `shown` false, which would
			// keep the shapes off screen out of the page, as a board hidden behind another does.
			getGpuScene(editor).disabled.set(true)
			editor.updateInstanceState({ isReadonly: true })
			const w = window as { editor?: Editor; app?: Editor }
			if (w.editor === editor) w.editor = handle.current
			if (w.app === editor) w.app = handle.current
			setInner(editor)
			return () => {
				fitted.delete(shapeId)
				setInner(null)
			}
		},
		[boardId, shapeId]
	)

	// The box's size and the board's zoom, followed every frame without drawing the embed again.
	useLayoutEffect(() => {
		if (!inner) return
		return react('lifeboard:embed-camera', () => {
			const shape = outer.getShape(shapeId)
			const el = live.current
			if (shape?.type !== 'node.boardEmbed' || !el) return
			const scale = nodeScale(shape)
			const w = shape.props.w / scale
			const h = shape.props.h / scale
			// Screen pixels to one of the box's own units.
			const k = scale * outer.getZoomLevel()
			el.style.width = `${w * k}px`
			el.style.height = `${h * k}px`
			el.style.transform = `scale(${1 / k})`
			// tldraw measures its element only once a second, and the box changes size with every zoom.
			inner.updateViewportScreenBounds()
			// Inside, the camera is the person's: it goes from the editor to the embed, not back.
			if (enteredAtom.get()) return
			const camera = shape.props.camera ?? fitContent(inner, w, h)
			if (shape.props.camera) fitted.delete(shapeId)
			else fitted.set(shapeId, camera)
			inner.setCamera({ x: camera.x, y: camera.y, z: camera.z * k })
		})
	}, [inner, outer, shapeId, enteredAtom])

	// Entered: the keyboard, the pointer and the wheel are this board's until it is left.
	useEffect(() => {
		if (!inner || !entered) return
		inner.updateInstanceState({ isReadonly: readonly })
		setEnteredEmbed({ outer, inner, shapeId })
		// The board keeps its own focus: losing it would end the editing that this is (see focusOnly in
		// App.tsx). The embed's editor takes the page's focus, so keys reach it first.
		inner.focus()

		// What is panned or zoomed to inside stays with the embed, written now and then rather than
		// every frame, and not undone with the board's edits.
		const start = inner.getCamera()
		let timer: ReturnType<typeof setTimeout> | null = null
		const write = () => {
			timer = null
			const shape = outer.getShape(shapeId)
			if (shape?.type !== 'node.boardEmbed') return
			const k = nodeScale(shape) * outer.getZoomLevel()
			const { x, y, z } = inner.getCamera()
			outer.run(() => outer.updateShape({ id: shapeId, type: 'node.boardEmbed', props: { camera: { x, y, z: z / k } } }), {
				history: 'ignore',
			})
		}
		const stopWatching = react('lifeboard:embed-camera-out', () => {
			const camera = inner.getCamera()
			if (camera.x === start.x && camera.y === start.y && camera.z === start.z) return
			timer ??= setTimeout(write, CAMERA_WRITE_MS)
		})

		// Esc lets go of a selection first, then leaves; a tool, a text being typed or a menu has it first.
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || !inner.isIn('select.idle') || inner.menus.hasAnyOpenMenus()) return
			event.stopPropagation()
			event.preventDefault()
			if (inner.getSelectedShapeIds().length) inner.selectNone()
			else outer.setEditingShape(null)
		}
		window.addEventListener('keydown', onKeyDown, { capture: true })

		// A local board's "last edited", as its own tab keeps it (Board.tsx): its preview is drawn again
		// the next time it is open. A server board's is kept by the server.
		let edited = false
		const stopTouching = local
			? mirror.listen(
					() => {
						edited = true
					},
					{ scope: 'document', source: 'user' }
				)
			: () => {}

		// The wheel pans and zooms this board, not the one around it.
		const el = live.current
		const keepWheel = (event: WheelEvent) => event.stopPropagation()
		el?.addEventListener('wheel', keepWheel)
		// Above the board's other shapes, which dim around it (styles.css).
		const shapeEl = el?.closest('.tl-shape')
		shapeEl?.classList.add('lb-shape--entered')

		return () => {
			stopWatching()
			if (timer) {
				clearTimeout(timer)
				write()
			}
			window.removeEventListener('keydown', onKeyDown, { capture: true })
			stopTouching()
			if (edited) void touchBoard(kv, boardId)
			el?.removeEventListener('wheel', keepWheel)
			shapeEl?.classList.remove('lb-shape--entered')
			inner.selectNone()
			inner.setCurrentTool('select')
			inner.blur()
			inner.updateInstanceState({ isReadonly: true })
			if (getEnteredEmbed()?.inner === inner) setEnteredEmbed(null)
			outer.focus()
		}
	}, [inner, entered, readonly, outer, shapeId, mirror, local, kv, boardId])

	return (
		<div
			ref={live}
			className="lb-embed__live"
			// A picture of the board shows the embed's preview picture, under this.
			data-export-skip=""
			// Pointer events inside an entered embed are its board's; the board around it never hears them.
			onPointerDown={entered ? stopEventPropagation : undefined}
			onPointerUp={entered ? stopEventPropagation : undefined}
			onDoubleClick={entered ? stopEventPropagation : undefined}
			onContextMenu={entered ? stopEventPropagation : undefined}
		>
			<Tldraw
				store={store}
				shapeUtils={shapeUtils}
				tools={nodeTools}
				overrides={nodeUiOverrides}
				components={innerComponents}
				getShapeVisibility={getShapeVisibility}
				hideUi={!entered}
				autoFocus={false}
				onMount={onMount}
			>
				<EmbedUiBridge />
			</Tldraw>
		</div>
	)
})

/** Room left around the content when an embed fits it, in the box's units. */
const FIT_PADDING = 24

/** The board's content centred in a box `w` × `h`, never drawn bigger than it is. */
function fitContent(editor: Editor, w: number, h: number): BoardEmbedCamera {
	const bounds = editor.getCurrentPageBounds()
	if (!bounds || bounds.w <= 0 || bounds.h <= 0) return { x: 0, y: 0, z: 1 }
	const z = Math.max(0.01, Math.min(1, (w - 2 * FIT_PADDING) / bounds.w, (h - 2 * FIT_PADDING) / bounds.h))
	return { x: -bounds.x + (w / z - bounds.w) / 2, y: -bounds.y + (h / z - bounds.h) / 2, z }
}
