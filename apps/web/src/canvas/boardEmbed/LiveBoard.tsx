import {
	getNodeTypesVersion,
	nodeScale,
	setBoardOf,
	subscribeToNodeDefinitions,
	type BoardEmbedCamera,
} from '@lifeboard/node-kit'
import {
	Tldraw,
	createTLStore,
	defaultBindingUtils,
	getGpuScene,
	react,
	useLocalStore,
	useValue,
	type Editor,
	type TLComponents,
	type TLRecord,
	type TLShapeId,
	type TLStore,
} from '@lifeboard/canvas'
import { indexedDbSyncCache } from '@lifeboard/canvas-sync'
import { useSyncedStore } from '@lifeboard/canvas-sync/react'
import { STORE_MIGRATIONS } from '@lifeboard/schema'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { BoardMeta } from '../../boards/boardIndex'
import { usePlatform } from '../../platform/PlatformContext'
import { createLifeboardAssetStore } from '../../persistence/assetStore'
import { takePendingRestore } from '../../persistence/pendingRestore'
import { persistenceKeyForBoard } from '../../persistence/tldrawLocalDb'
import { fetchServerAsset, syncUri } from '../../server/serverVault'
import { buildBoardShapeUtils, buildStoreShapeUtils } from '../boardShapeUtils'
import { CanvasBackground } from '../CanvasBackground'
import { getShapeVisibility } from '../relationVisibility'
import { markEmbeddedEditor } from './liveBudget'
import { fillFromSource, mirrorDocument } from './mirrorStore'
import { openBoardStore } from './openBoards'

/**
 * An embed's board, drawn live (docs/metaboard-plan.md, phase 2): an editor of its own, read-only for
 * now, on a copy of the board's store. The copy is taken from the board's tab when it has one open,
 * and otherwise from the board loaded here, from this device's database or from the server.
 *
 * The editor sits inside the embed's box, so it is drawn in the board's order of shapes, but under
 * the inverse of the board's zoom (and the box's Shift-scale): its element is as big on screen as it
 * says it is, and the editor measures itself right. The board's zoom goes to its camera instead.
 */
export function LiveBoard({ outer, shapeId, board }: { outer: Editor; shapeId: TLShapeId; board: BoardMeta }) {
	const tabStore = useValue('lifeboard:embed-tab-store', () => openBoardStore(board.id), [board.id])
	const props = { outer, shapeId, boardId: board.id }
	if (tabStore) return <EmbedEditor key="tab" source={tabStore} {...props} />
	return board.vault === 'server' ? <ServerSource key="own" {...props} /> : <LocalSource key="own" {...props} />
}

interface EmbedProps {
	outer: Editor
	shapeId: TLShapeId
	boardId: string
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
	const createCache = useCallback(() => indexedDbSyncCache<TLRecord>(boardId), [boardId])
	const source = useSyncedStore({ uri: syncUri(boardId), createStore, createCache })
	return source.status === 'synced-remote' ? <EmbedEditor source={source.store} {...props} /> : null
}

/** While loading, the preview picture under the editor shows through. */
const innerComponents: TLComponents = {
	Background: CanvasBackground,
	Grid: null,
	LoadingScreen: () => null,
	ErrorFallback: () => <div className="lb-embed__placeholder">This board couldn’t be shown</div>,
}

/** The window each live embed fits its board's content in, while it has no camera of its own. */
const fitted = new Map<string, BoardEmbedCamera>()

export function fittedCamera(shapeId: string): BoardEmbedCamera | undefined {
	return fitted.get(shapeId)
}

const EmbedEditor = memo(function EmbedEditor({ source, outer, shapeId, boardId }: EmbedProps & { source: TLStore }) {
	const { shapeUtils, storeShapeUtils, assets } = useBoardSchema()
	const mirror = useMemo(() => {
		const store = createTLStore({ shapeUtils: storeShapeUtils, bindingUtils: defaultBindingUtils, migrations: STORE_MIGRATIONS, assets })
		fillFromSource(source, store)
		return store
	}, [source, storeShapeUtils, assets])
	const store = useMemo(() => ({ status: 'not-synced' as const, store: mirror }), [mirror])
	useLayoutEffect(() => {
		// Again, for anything that changed between the copy and now.
		fillFromSource(source, mirror)
		return mirrorDocument(source, mirror, { writeBack: false })
	}, [source, mirror])

	const [inner, setInner] = useState<Editor | null>(null)
	const live = useRef<HTMLDivElement>(null)
	// tldraw points the console's `editor` at every editor it makes; the board's stays the handle.
	const handle = useRef((window as { editor?: Editor }).editor)

	const onMount = useCallback(
		(editor: Editor) => {
			markEmbeddedEditor(editor)
			setBoardOf(editor, boardId)
			// No WebGL context per embed: its nodes are drawn by the page.
			getGpuScene(editor).shown.set(false)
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
			const camera = shape.props.camera ?? fitContent(inner, w, h)
			if (shape.props.camera) fitted.delete(shapeId)
			else fitted.set(shapeId, camera)
			inner.setCamera({ x: camera.x, y: camera.y, z: camera.z * k })
		})
	}, [inner, outer, shapeId])

	return (
		<div ref={live} className="lb-embed__live">
			<Tldraw
				store={store}
				shapeUtils={shapeUtils}
				components={innerComponents}
				getShapeVisibility={getShapeVisibility}
				hideUi
				autoFocus={false}
				onMount={onMount}
			/>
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
