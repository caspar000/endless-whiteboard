// The extension composition root. Must be evaluated before this module's body: the shape utils and
// tools below are built at module scope from the registry the root populates.
import { CanvasAnnouncer } from './CanvasAnnouncer'
import '../extensions'
import {
	clearAgentActivity,
	boardKindOf,
	fireBoardOpen,
	setBoardOf,
	getBoardKind,
	holdBoardToKind,
	installAutoLayouts,
	installBoardHooks,
	registerHooks,
	LayoutYamlEditor,
	PropertiesPopover,
	getNodeTypesVersion,
	getVisibleCanvasOverlays,
	subscribeToCanvasOverlays,
	subscribeToNodeDefinitions,
	mergeProperties,
	readShapePropertyDefs,
	deleteRelationsWithShapes,
	placeViewMembers,
	watchViewDragOut,
	rollupStats,
	expressionSuggestExtension,
	getTextExtensions,
	readPropertyRegistry,
	extensionClipboardHooks,
} from '@lifeboard/node-kit'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
	Tldraw,
	CameraRecordType,
	TLINSTANCE_ID,
	createShapeId,
	createTLStore,
	defaultBindingUtils,
	type Editor,
	type TLComponents,
	type TldrawOptions,
	type TLEventInfo,
	useActions,
	useEditor,
	useTools,
	useValue,
	tipTapDefaultExtensions,
	type TLAnyShapeUtilConstructor,
	atom,
	computed,
	createPresenceStateDerivation,
	type Signal,
	type TLRecord,
	type TLStore,
	type TLStoreWithStatus,
	type TLUser,
	type TldrawEditorStoreProps,
	type TLTextOptions,
} from '@lifeboard/canvas'
import '@lifeboard/canvas/canvas.css'
import { STORE_MIGRATIONS } from '@lifeboard/schema'
import { touchBoard, type BoardMeta } from '../boards/boardIndex'
import { holdBoardOpen } from '../boards/boardLock'
import { watchUntouchedBoard } from '../boards/untouchedBoards'
import { seedDemoBoard } from '../boards/demoBoard'
import { takePendingBoardKind } from '../boards/pendingKind'
import { usePlatform } from '../platform/PlatformContext'
import { createLifeboardAssetStore } from '../persistence/assetStore'
import { MAX_IMPORT_BYTES } from '../persistence/downscale'
import { clearPendingRestore, takePendingRestore } from '../persistence/pendingRestore'
import { persistenceKeyForBoard, type RawBoardSnapshot } from '../persistence/tldrawLocalDb'
import { keepBoardCamera } from './boardCamera'
import { AgentPresence } from './AgentPresence'
import { CanvasBackground } from './CanvasBackground'
import { CanvasToolbar } from './CanvasToolbar'
import { FileImportHandler } from './FileImportHandler'
import { useSyncedStore } from '@lifeboard/canvas-sync/react'
import { uploadBoardAssets } from '../server/boardAssets'
import { openBoardCache } from '../server/boardUploads'
import { fetchServerAsset, syncUri } from '../server/serverVault'
import { SyncStatusPill, type SyncState } from './SyncStatusPill'
import { BoardPreparingPill } from './BoardPreparingPill'
import { trackAuthorship } from './authorship'
import { CommentsOverlay } from './comments/CommentsOverlay'
import { CommentsPanel } from './comments/CommentsPanel'
import { loadBoardPeople } from './boardPeople'
import { currentAccount } from '../server/accounts'
import { buildBoardShapeUtils, buildStoreShapeUtils } from './boardShapeUtils'
import { canReadSnapshot } from './snapshotVersion'
import { playBoardEntrance } from './boardEntrance'
import { installPhoneMode } from './phoneMode'
import { trackToolKinds } from './toolCycles'
import { reloadToUpdate } from '../pwa/registerServiceWorker'
import { PropertyCards } from './PropertyCards'
import { SelectionToolbar } from './SelectionToolbar'
import { QuickLookOverlay } from './QuickLookOverlay'
import { PresentOverlay } from './PresentOverlay'
import { closeQuickLook, getQuickLook } from './quickLook'
import { closeProperties, getPropertiesTab, getPropertiesTarget } from './propertiesTarget'
import { closeLayoutEditor, getLayoutEditorTarget, openLayoutEditor } from './layoutEditorTarget'
import { deselectHiddenShapes, getShapeVisibility } from './relationVisibility'
import { TraceLayer, TraceShapeWrapper } from './TraceLayer'
import { followSelectionWhileTracing, isTracing, stopTracing } from './tracing'
import { fillFromSource, mirrorDocument } from './boardEmbed/mirrorStore'
import { openBoardStore } from './boardEmbed/openBoards'
import { frontEditor, givesWayTo } from './frontEditor'
import { createNodeTools } from './nodeTools'
import { setTldrawUi } from './tldrawUi'
import { nodeComponents, nodeUiOverrides } from './uiOverrides'
import { RollupDebugBadge } from './RollupDebugBadge'
import { PerfMonitor } from './PerfMonitor'

/**
 * The canvas. `persistenceKey` gives us tldraw's built-in IndexedDB persistence — throttled writes,
 * cross-tab BroadcastChannel sync, and automatic schema migration on load — with no pipeline of our
 * own (§4.4). `key={boardId}` forces a clean remount when switching boards, so no state leaks
 * between them.
 */

/**
 * Everything we draw *inside* the camera transform, in paint order.
 *
 * `OnTheCanvas` is a single slot, so the two things that want it are composed here rather than one of
 * them growing a second responsibility. The aura goes first: it is a halo *around* shapes and belongs
 * behind them, where the property cards deliberately do not (see PropertyCards).
 */
function CanvasLayers() {
	return (
		<>
			<TraceLayer />
			<PropertyCards />
		</>
	)
}

/**
 * Everything drawn *over* the shapes. `InFrontOfTheCanvas` is one slot too, so its occupants are
 * composed here for the same reason `CanvasLayers` exists.
 *
 * The agent's cursor goes above the selection toolbar in source order but never overlaps it in
 * practice — one tracks a shape on the canvas, the other floats above the selection — and neither
 * takes pointer events.
 *
 * Extension-contributed overlays (`Extension.overlays`) go last, so an extension's chrome draws above
 * the app's own. They are read through the registry rather than imported, which is what lets an
 * extension put a control on the canvas at all, and what makes its Settings switch take that control
 * away live — there is no board remount here, unlike a change to the node *types*.
 */
function CanvasOverlays() {
	const editor = useEditor()
	const overlays = useSyncExternalStore(subscribeToCanvasOverlays, getVisibleCanvasOverlays)
	// A board of an extension's own kind (a Zettelkasten box) is that extension's: other extensions'
	// chrome (the dice tray) stays off it. Enablement is not a signal, so `overlays` (a new array on every
	// toggle) is the dependency.
	const ownKind = useValue('lifeboard:board-kind', () => boardKindOf(editor) !== null, [editor, overlays])
	// An extension's chrome (the dice tray) can land inside Quick look's hole, on top of the node.
	const looking = useValue('lifeboard:quick-look-open', () => getQuickLook(editor) !== null, [editor])
	return (
		<>
			<SelectionToolbar />
			<CanvasAnnouncer />
			<AgentPresence />
			<CommentsOverlay />
			<CommentsPanel />
			{!looking && !ownKind && overlays.map(({ id, Component }) => <Component key={id} />)}
			<QuickLookOverlay />
			<PresentOverlay />
		</>
	)
}

/**
 * The editor's options: for now, extensions' say in copy and paste (fork-parity X2). A module-scope
 * constant for the same reason as `getShapeVisibility` below: the prop feeds the Editor constructor.
 */
const editorOptions = { ...extensionClipboardHooks }

/**
 * A board on its way to the screen: before the editor exists, and while it loads the board's records.
 * Shown at once, where tldraw's fades in after a moment: loading a big board keeps the page busy for
 * seconds, and the fade never got to run, so all that showed was an empty board. The spinner turns on
 * the compositor, so it keeps turning while the page is busy.
 */
function OpeningBoard({ children }: { children?: ReactNode }) {
	return (
		<div className="lb-board__loading" role="status">
			<div>
				<span className="lb-board__spinner" aria-hidden="true" />
				Opening board…
				{children}
			</div>
		</div>
	)
}

const canvasComponents: TLComponents = {
	...nodeComponents,
	// The editor's loading screens ("Loading assets…", then "Connecting…" while a board on this device
	// loads from IndexedDB) as the board's own.
	LoadingScreen: OpeningBoard,
	// The paper backdrop, and whichever grid the user has chosen (see CanvasBackground.tsx).
	Background: CanvasBackground,
	// tldraw's own grid is drawn only while `isGridMode` is on, and that same flag is what makes
	// dragging snap. Rendering the grid from `Background` instead is what lets "show a grid" and "snap
	// to the grid" be two separate settings; this slot must stay empty or tldraw's copy would appear on
	// top of ours the moment snapping was switched on.
	Grid: null,
	/*
	 * The top-left strip — main menu, page picker, undo/redo, delete, duplicate — is removed.
	 *
	 * Most of it is about a document model this app doesn't have: a board *is* the unit, so a page
	 * picker offers to navigate somewhere nothing ever puts anything, and tldraw's main menu duplicates
	 * an export and a preferences screen the app already owns.
	 *
	 * The quick actions do go with it. Delete and duplicate survive on a shape's own context menu, but
	 * **undo and redo become keyboard-only** — tldraw puts neither in the context menu. Worth knowing
	 * rather than worth blocking on: if they are wanted back, the bottom dock is where they belong, not
	 * a second floating bar in the corner opposite it.
	 */
	MenuPanel: null,
	// The colour/opacity panel in the top-right is removed: the custom toolbar's expansion row
	// (CanvasToolbar) is where styles for tldraw's own shapes are set now.
	StylePanel: null,
	// Our own bottom dock instead of tldraw's toolbar (see CanvasToolbar.tsx).
	Toolbar: CanvasToolbar,
	// The floating bar above a selected shape, and the agent's cursor (see CanvasOverlays above).
	InFrontOfTheCanvas: CanvasOverlays,
	// tldraw's separate image/video bars are merged *into* the selection toolbar — their content
	// components render inside it — so the standalone versions must not also appear.
	ImageToolbar: null,
	VideoToolbar: null,
	// The tracing aura, and properties for shapes whose components we don't own.
	OnTheCanvas: CanvasLayers,
	// Every shape's container, so the tracing lens can mark the ones it has lit up. Delegates to
	// tldraw's own wrapper for everything else — see TraceLayer.tsx.
	ShapeWrapper: TraceShapeWrapper,
}

/*
 * Double-clicking empty canvas is tldraw's again — it makes a text shape.
 *
 * It used to make a markdown note, which read well in isolation and badly in practice: double-click
 * is the gesture for "act on the thing under the pointer", and claiming it board-wide meant every
 * near-miss on a shape, every double-click to deselect, and every gesture aimed at a frame's empty
 * interior left a note behind. Notes are drawn from the dock like every other node instead.
 */

/**
 * Adopts the property definitions carried by a pasted shape.
 *
 * A shape stores a small sidecar of the definitions it uses (`lifeboard:propDefs`), which is what makes
 * copying between boards work: without it, the pasted values would be unrecoverable id → value pairs
 * with no name, type or unit. Merging is idempotent and skips ids the board already knows, so the
 * target board's own meaning of a property always wins over the copy's.
 *
 * The first consumer of `onShapeCreate`, and the reason the hook is wired to tldraw's side effects
 * rather than to the app's creation helpers: this has to fire on a *paste*, which no helper is
 * involved in. Core rather than an extension's, so it has no owner and cannot be switched off.
 *
 * The `source === 'user'` guard that used to live here now lives in `installBoardHooks`, for the same
 * reason it was written: loading a board creates every shape on it, and re-merging a whole board's
 * sidecars on open would write to the document record for nothing.
 */
registerHooks({
	id: 'lifeboard.paste-properties',
	onShapeCreate({ editor, shape }) {
		const defs = readShapePropertyDefs(shape)
		if (defs.length) mergeProperties(editor, defs)
	},
})

// The rollup recompute counters, so the perf suite can assert the §4.3 guarantee ("zero rollup
// recomputes while dragging") against real numbers rather than wall-clock timing, which varies by
// machine. Exposed at module scope, not per mount: `rollupStats` is a singleton, and tying it to a
// mount meant a *draining* board's unmount deleted the live board's counters.
;(window as unknown as { __rollupStats?: typeof rollupStats }).__rollupStats = rollupStats

/**
 * Publishes tldraw's actions and tools so the keymap and the palette can run them.
 *
 * Written during render rather than in an effect, deliberately: `onMount` reports the editor to the
 * shell in the same commit, and an effect-based publish could land after it — leaving a few
 * milliseconds in which ⌘Z was bound to an action nobody could reach. This is the same idiom
 * `setAppCommandApi` uses in App.tsx, and it is idempotent for the same reason.
 */
function TldrawUiBridge() {
	const editor = useEditor()
	setTldrawUi(editor, { actions: useActions(), tools: useTools() })
	return null
}

/**
 * Bridges the module-scope properties target to the panel.
 *
 * Its own component so that `useValue` runs inside the editor context, and so that a re-render caused
 * by opening the panel doesn't re-render the whole board.
 */
function PropertiesPanel() {
	const editor = useEditor()
	const shape = useValue(
		'lifeboard:properties-target',
		() => {
			const id = getPropertiesTarget()
			return id ? (editor.getShape(id) ?? null) : null
		},
		[editor]
	)
	const tab = useValue('lifeboard:properties-tab', () => getPropertiesTab(), [])
	const front = useValue(frontEditor)
	if (!shape || givesWayTo(editor, front)) return null
	return (
		<PropertiesPopover
			shape={shape}
			editor={editor}
			onClose={closeProperties}
			tab={tab}
			onEditYaml={(shapes) => {
				closeProperties()
				openLayoutEditor(shapes.map((s) => s.id))
			}}
		/>
	)
}

/** Bridges the layout editor's target to the YAML editor, as `PropertiesPanel` does for properties. */
function LayoutEditorPanel() {
	const editor = useEditor()
	const ids = useValue('lifeboard:layout-editor-target', () => getLayoutEditorTarget(), [])
	const front = useValue(frontEditor)
	if (!ids || givesWayTo(editor, front)) return null
	return <LayoutYamlEditor key={ids.join(',')} editor={editor} shapeIds={ids} onClose={closeLayoutEditor} />
}

interface BoardProps {
	board: BoardMeta
	seedDemo?: boolean
	/** Reports the live editor to the shell, which uses it to capture a thumbnail on tab switch. */
	onEditor?: (editor: Editor | null) => void
}

/**
 * A board from this browser's IndexedDB, or one from the server vault kept in sync over a socket. The
 * canvas is the same either way; only where its store comes from differs.
 */
export function Board(props: BoardProps) {
	return props.board.vault === 'server' ? <SyncedBoard {...props} /> : <LocalBoard {...props} />
}

/** Held while it is open, so another window doesn't upload it from under this one (boards/moveQueue.ts). */
function LocalBoard(props: BoardProps) {
	const { id } = props.board
	useEffect(() => holdBoardOpen(id), [id])
	return <BoardCanvas {...props} />
}

/**
 * The server holds the truth: `useSyncedStore` loads the board from it, sends every edit to it, and
 * applies everyone else's. Its store is built before `<Tldraw>` sees any utils, so it gets the full set —
 * and the canvas gets the same array, so the schema and the drawing can never come from different classes.
 */
function SyncedBoard(props: BoardProps) {
	const platform = usePlatform()
	const schemaVersion = useSyncExternalStore(subscribeToNodeDefinitions, getNodeTypesVersion)
	const shapeUtils = useMemo(buildBoardShapeUtils, [schemaVersion])
	const storeShapeUtils = useMemo(() => buildStoreShapeUtils(shapeUtils), [shapeUtils])
	const assets = useMemo(() => createLifeboardAssetStore(platform.blobs, fetchServerAsset), [platform])
	const createStore = useCallback(
		() =>
			createTLStore({
				shapeUtils: storeShapeUtils,
				bindingUtils: defaultBindingUtils,
				migrations: STORE_MIGRATIONS,
				assets,
			}),
		[storeShapeUtils, assets]
	)
	// The board as this device last had it: it opens from here without the server, and edits made
	// offline wait here, across reloads, until they can go up (fork-parity S5).
	const boardId = props.board.id
	const createCache = useCallback(() => openBoardCache(boardId), [boardId])
	const store = useSyncedStore({ uri: syncUri(boardId), createStore, createCache, getPresence })

	/**
	 * The store as the canvas takes it: the same object for as long as the store is. The hook answers
	 * with a new one whenever the count of unsent edits moves, twice for every keystroke on a board (one
	 * edit up, then confirmed), and handing that on drew the whole board again each time.
	 */
	const live = store.status === 'synced-remote' ? store.store : undefined
	const canvasStore = useMemo(
		() => (live ? { status: 'synced-remote' as const, connectionStatus: 'online' as const, store: live } : undefined),
		[live]
	)
	// Its standing with the server goes to the pill in the corner alone, which follows this signal.
	const sync = useMemo(() => atom<SyncState>('lifeboard:board-sync', { online: true, unsent: 0, refused: 0 }), [])
	const viewOnly = props.board.role === 'view'
	useLayoutEffect(() => {
		if (store.status !== 'synced-remote') return
		sync.set({ online: store.connectionStatus === 'online', unsent: store.unsent, refused: store.refused, viewOnly })
	}, [store, viewOnly, sync])

	if (store.status === 'loading') return <OpeningServerBoard />
	if (store.status === 'error') {
		return <div className="lb-board__loading">This board could not be opened from the server: {store.error.message}</div>
	}
	return <BoardCanvas {...props} store={canvasStore!} shapeUtils={shapeUtils} sync={sync} />
}

/**
 * A board in a second tab (app/tabsModel.ts's `homeTabs`): an editor of its own, with its own camera,
 * selection and undo, on a copy of the store of the board's editor in its first tab. What is done here
 * goes back to that store, which saves it as its own edits; what changes there arrives here. The same
 * copy a live embed works on (boardEmbed/mirrorStore.ts).
 *
 * Waits for that editor, which the shell mounts with this one.
 */
export function BoardCopy(props: Pick<BoardProps, 'board' | 'onEditor'>) {
	const source = useValue('lifeboard:board-copy-source', () => openBoardStore(props.board.id), [props.board.id])
	return source ? <BoardCopyOf {...props} source={source} /> : <OpeningBoard />
}

function BoardCopyOf({ source, ...props }: Pick<BoardProps, 'board' | 'onEditor'> & { source: TLStore }) {
	const platform = usePlatform()
	const schemaVersion = useSyncExternalStore(subscribeToNodeDefinitions, getNodeTypesVersion)
	const shapeUtils = useMemo(buildBoardShapeUtils, [schemaVersion])
	const storeShapeUtils = useMemo(() => buildStoreShapeUtils(shapeUtils), [shapeUtils])
	const assets = useMemo(() => createLifeboardAssetStore(platform.blobs, fetchServerAsset), [platform])
	const copy = useMemo(() => {
		const store = createTLStore({ shapeUtils: storeShapeUtils, bindingUtils: defaultBindingUtils, migrations: STORE_MIGRATIONS, assets })
		fillFromSource(source, store)
		return store
	}, [source, storeShapeUtils, assets])
	const readonly = props.board.role === 'view'
	useLayoutEffect(() => {
		// Again, for anything that changed between the copy and now.
		fillFromSource(source, copy)
		return mirrorDocument(source, copy, { writeBack: !readonly })
	}, [source, copy, readonly])
	const store = useMemo(() => ({ status: 'not-synced' as const, store: copy }), [copy])
	// Opens on the page and the view the first tab shows.
	const startAt = useCallback(
		(editor: Editor) => {
			const pageId = source.get(TLINSTANCE_ID)?.currentPageId
			if (!pageId || !editor.getPage(pageId)) return
			editor.setCurrentPage(pageId)
			const camera = source.get(CameraRecordType.createId(pageId))
			if (camera) editor.setCamera({ x: camera.x, y: camera.y, z: camera.z }, { immediate: true })
		},
		[source]
	)
	return <BoardCanvas {...props} store={store} shapeUtils={shapeUtils} copyOf={startAt} />
}

/** A server board's status in its corner, drawn again as its standing changes; the board isn't. */
function BoardSyncPill({ sync }: { sync: Signal<SyncState> }) {
	return <SyncStatusPill {...useValue(sync)} />
}

/**
 * This tab's cursor, selection and camera for the others on the board (fork-parity S4), as the
 * account it's logged in as. The server puts the account's real name and colour on it; nothing is
 * sent until the account is known.
 */
const $presenceUser = computed('lifeboard:presence-user', (): TLUser | null => {
	const me = currentAccount.get()
	return me
		? { id: `user:${me.id}` as TLUser['id'], typeName: 'user', name: me.displayName, color: '#7B66DC', imageUrl: '', meta: {} }
		: null
})
const getPresence = (store: TLStore) => createPresenceStateDerivation($presenceUser)(store) as Signal<TLRecord | null>

/** Waiting for a board that has no copy on this device yet: only the server has it. */
function OpeningServerBoard() {
	const [waited, setWaited] = useState(false)
	useEffect(() => {
		const timer = setTimeout(() => setWaited(true), 4000)
		return () => clearTimeout(timer)
	}, [])
	return (
		<OpeningBoard>
			{waited && (
				<p className="lb-board__loading-hint">
					Waiting for the server. A board opens offline once it has been opened on this device.
				</p>
			)}
		</OpeningBoard>
	)
}

/**
 * Memoised: its props stay the same from one render of the shell or of `SyncedBoard` to the next, and
 * drawing it again goes through every shape on the board.
 */
const BoardCanvas = memo(function BoardCanvas({
	board,
	seedDemo = false,
	onEditor,
	store,
	shapeUtils: givenShapeUtils,
	sync,
	copyOf,
}: BoardProps & {
	/**
	 * Set for a second view of a board open in another tab (`BoardCopy`), and called as its editor mounts.
	 * The board's own editor does what is done once per board: saving, hooks, uploads, its kind's rules.
	 */
	copyOf?: (editor: Editor) => void
	/** A synced board's store. Without one the board persists to IndexedDB itself. */
	store?: TLStoreWithStatus
	/** A synced board's standing with the server, for the status in its corner. */
	sync?: Signal<SyncState>
	shapeUtils?: TLAnyShapeUtilConstructor[]
}) {
	const platform = usePlatform()
	const [restore, setRestore] = useState<{ ready: boolean; snapshot?: RawBoardSnapshot; tooNew?: boolean }>({
		ready: store !== undefined,
	})

	/**
	 * The registered node types *are* the editor's schema, so a change to them has to rebuild the
	 * shape utils and tools — and remount the editor, since `<Tldraw>` reads both once. Constant in a
	 * production build; it moves when HMR re-evaluates an extension, or when a plugin is loaded later.
	 */
	const schemaVersion = useSyncExternalStore(subscribeToNodeDefinitions, getNodeTypesVersion)
	const builtShapeUtils = useMemo(buildBoardShapeUtils, [schemaVersion])
	const shapeUtils = givenShapeUtils ?? builtShapeUtils
	const nodeTools = useMemo(createNodeTools, [schemaVersion])

	// An imported board carries its snapshot in KV until first open; handing it to <Tldraw> is what
	// makes tldraw run migrations on it (see persistence/pendingRestore.ts).
	useEffect(() => {
		if (store) return
		let cancelled = false
		void takePendingRestore(platform.kv, board.id).then((snapshot) => {
			if (cancelled) return
			// Left waiting, not loaded: a newer version opens it once this tab moves to that version.
			if (snapshot && !canReadSnapshot(snapshot, buildStoreShapeUtils(shapeUtils))) setRestore({ ready: true, tooNew: true })
			else setRestore({ ready: true, ...(snapshot ? { snapshot } : {}) })
		})
		return () => {
			cancelled = true
		}
	}, [platform, board.id, store, shapeUtils])

	const assets = useMemo(() => createLifeboardAssetStore(platform.blobs, fetchServerAsset), [platform])

	const [editor, setEditor] = useState<Editor | null>(null)

	// Module-scope signal, read here so the container can carry the mode as a class. `useValue` needs
	// no editor context — it is a signals hook, not a tldraw one.
	const tracing = useValue('lifeboard:tracing-on', () => isTracing(), [])
	const quickLook = useValue(
		'lifeboard:quick-look-on',
		() => (editor ? getQuickLook(editor) !== null : false),
		[editor]
	)

	/**
	 * The `{…}` helper, for every text editor tldraw draws itself — sticky, text shape, geo label,
	 * arrow label. One TipTap config serves all four.
	 *
	 * Built once per board and never rebuilt: a new extension list would tear down and recreate the
	 * editor inside whatever shape is being edited, taking the caret with it. The registry is read
	 * through a ref rather than captured, because this is assembled before the editor exists and a
	 * property invented in a panel has to be offered here without leaving edit mode.
	 */
	const editorRef = useRef<Editor | null>(null)
	const textOptions = useMemo<TLTextOptions>(
		() => ({
			tipTapConfig: {
				extensions: [
					...tipTapDefaultExtensions,
					expressionSuggestExtension(() =>
						editorRef.current ? readPropertyRegistry(editorRef.current) : []
					),
					// Extensions' own additions, such as a box's `[[` links (node-kit, `textExtensions`).
					...getTextExtensions({ editor: () => editorRef.current }),
				],
			},
		}),
		[]
	)

	if (!restore.ready) return <OpeningBoard />
	if (restore.tooNew) {
		return (
			<div className="lb-board__loading" role="alert">
				<p>This board was made by a newer version of Lifeboard than this tab is running.</p>
				<button className="lb-btn" onClick={reloadToUpdate}>
					Reload to update
				</button>
			</div>
		)
	}

	const storeProps: TldrawEditorStoreProps = store
		? { store }
		: {
				persistenceKey: persistenceKeyForBoard(board.id),
				// A synced store was built with its assets already; this one is built by <Tldraw>.
				assets,
				...(restore.snapshot ? { snapshot: restore.snapshot as never } : {}),
				// Store-scoped migrations run *before* validation on every load path — the IndexedDB
				// read, the `snapshot` above, and the fixture tests. That ordering is the only reason a
				// shape type can be retired at all: an unregistered type is a validation failure, not a
				// stale record, so the repair has to happen before the check.
				migrations: STORE_MIGRATIONS,
			}

	return (
		// The tracing class rides the board's own container rather than the canvas, so the dim can be
		// one CSS rule over `.tl-shape` and the mode has somewhere to hang its other affordances.
		<div
			className={[
				'lb-board',
				tracing && 'lb-board--tracing',
				quickLook && 'lb-board--quick-look',
			]
				.filter(Boolean)
				.join(' ')}
		>
			<Tldraw
				// The schema version is part of the editor's identity: new node types mean new shape
				// utils, which `<Tldraw>` only reads on mount.
				key={`${board.id}:${schemaVersion}`}
				{...storeProps}
				shapeUtils={shapeUtils}
				tools={nodeTools}
				overrides={nodeUiOverrides}
				components={canvasComponents}
				/*
				 * What the board *draws*, as opposed to what it holds: this is where a hidden relation
				 * stops being drawn, and where the board's three-state relation view takes effect.
				 *
				 * A module-scope constant, not an inline arrow. The prop feeds the Editor constructor,
				 * so a fresh identity on each render would remount the editor — and a remount inside
				 * tldraw's persistence throttle discards the pending write along with the camera,
				 * selection and undo history (see DRAIN_MS in app/App.tsx).
				 */
				getShapeVisibility={getShapeVisibility}
				options={editorOptions}
				/*
				 * One TipTap config serves every text editor tldraw owns — sticky, text shape, geo
				 * label, arrow label — so the `{…}` helper reaches all four from here.
				 *
				 * Built once at module scope. Rebuilding the extension list on each render would tear
				 * down and recreate the editor inside every shape being edited, losing the caret.
				 */
				textOptions={textOptions}
				// Double-clicking empty canvas asks which kind of node to create instead of silently
				// making a text shape — in an app about typed nodes, the untyped one is a poor default.
				// Only the fallback for the frame before `onMount` reports this editor and app/App.tsx sets
				// its colour-scheme preference, which overrides this. It must stay a literal: the prop is in
				// the dependency array of the effect that *constructs* the Editor, so binding it to the
				// app's theme would remount every editor on a switch — and unmounting inside tldraw's
				// persistence throttle window discards the pending write (see DRAIN_MS in app/App.tsx),
				// along with the camera, selection and undo history.
				colorScheme="dark"
				maxAssetSize={MAX_IMPORT_BYTES}
				onMount={(editor) => {
					/** A second view of the board: only what belongs to the view, not to the board. */
					const mountCopy = (editor: Editor) => {
						setBoardOf(editor, board.id)
						copyOf!(editor)
						onEditor?.(editor)
						const stops = [
							deselectHiddenShapes(editor),
							followSelectionWhileTracing(editor),
							installPhoneMode(editor),
							trackToolKinds(editor),
						]
						return () => {
							editorRef.current = null
							if (w.editor === editor) delete w.editor
							onEditor?.(null)
							stops.forEach((stop) => stop())
							closeQuickLook(editor, { animate: false })
						}
					}
					// The pending snapshot has now been loaded and is being persisted by tldraw, so
					// drop it — otherwise reopening the board would replay the import.
					if (restore.snapshot) void clearPendingRestore(platform.kv, board.id)
					// Debug/test seam: lets the e2e suite assert on real store state instead of
					// scraping the DOM, and makes the console usable when diagnosing a board.
					// Cleared on unmount — leaving a disposed editor here is worse than leaving
					// nothing, because writes to it are silently dropped.
					editorRef.current = editor
					const w = window as unknown as { editor?: Editor }
					w.editor = editor
					// Shared with this account to view: it follows the board and changes nothing. The server
					// refuses its edits anyway; this stops them being made.
					if (board.role === 'view') editor.updateInstanceState({ isReadonly: true })
					setEditor(editor)
					if (copyOf) return mountCopy(editor)
					onEditor?.(editor)

					// Seed only a genuinely empty board: the demo route can be revisited (reload,
					// back button) and must not duplicate the demo content. After `onEditor`, which tells
					// the editor what the app's chrome covers, so the demo's zoom to fit frames clear of it.
					if (seedDemo && editor.getCurrentPageShapeIds().size === 0) seedDemoBoard(editor)

					// A server board's "last edited" is kept by the server, from the edits it receives.
					const stopTracking = store
						? () => {}
						: trackBoardActivity(editor, () => void touchBoard(platform.kv, board.id))
					// And its files are kept by the server too, so other devices can show them.
					const stopUploading = store ? uploadBoardAssets(editor, platform.blobs) : () => {}
					// Who made and last changed each shape, on a board others share (fork-parity S6).
					const stopAuthorship = store ? trackAuthorship(editor) : () => {}
					if (store) void loadBoardPeople(board.id)
					// Every extension's reactions, plus the core hook above. One installer, because they
					// all hang off the same two side effects.
					const stopHooks = installBoardHooks(editor)
					// A board just made as a kind (a Zettelkasten box) becomes one now that it has an editor,
					// before the hooks hear it open; and every board of a kind is held to its rules.
					const kindId = takePendingBoardKind(board.id)
					const kind = kindId ? getBoardKind(kindId) : undefined
					if (kind && editor.getCurrentPageShapeIds().size === 0) kind.create(editor)
					const stopHoldingToKind = holdBoardToKind(editor)
					// A saved layout marked Auto goes onto every card with exactly its properties, now and
					// later (node-kit's properties/layoutLibrary.ts).
					const stopAutoLayouts = installAutoLayouts(editor)
					fireBoardOpen({ editor, boardId: board.id })
					// A shape that stops being drawn must stop being selected with it — see
					// relationVisibility.ts.
					const stopDeselectingHidden = deselectHiddenShapes(editor)
					// While the lens is on, what you select is what it points at (see tracing.ts).
					const stopFollowingSelection = followSelectionWhileTracing(editor)
					// A relation must not outlive the shapes it joins — see node-kit's relations.ts.
					const stopCascadingDeletes = deleteRelationsWithShapes(editor)
					// A kanban arranges the real shapes that matched it: set a card's status anywhere on
					// the board and it joins the lane. See node-kit's views/placement.ts, where the rule
					// that keeps this from oscillating is also written down.
					const stopPlacingMembers = placeViewMembers(editor)
					// And the way back off a board: drag a card out of the lanes and its property goes
					// with it (node-kit's views/interaction.ts).
					const stopWatchingDragOut = watchViewDragOut(editor)
					// A server board opens where this device last looked at it (a local one has that from
					// tldraw's persistence). Before the entrance, which plays for the shapes on screen.
					const stopKeepingCamera = keepBoardCamera(editor, board.id, { restore: !!store })
					// The shapes on screen rise into place, the first time this board opens.
					const stopEntrance = playBoardEntrance(editor)
					// On a phone the board opens in Hand, and goes back to it (phoneMode.ts).
					const stopPhoneMode = installPhoneMode(editor)
					// The kind each tool was last left on, for a second press and the dock's icons.
					const stopTrackingKinds = trackToolKinds(editor)
					// A board just made with "New board" is deleted on the way out until something is done
					// to it (boards/untouchedBoards.ts). Last, so nothing the board does as it opens counts.
					const stopWatchingUntouched = watchUntouchedBoard(editor, board.id, platform.kv)

					return () => {
						// Guarded: while a board is draining (see DRAIN_MS in app/App.tsx) its editor
						// unmounts *after* the next one has mounted, so an unguarded delete here would
						// wipe the live editor's handle.
						editorRef.current = null
						if (w.editor === editor) delete w.editor
						onEditor?.(null)
						stopHooks()
						stopHoldingToKind()
						stopAutoLayouts()
						stopDeselectingHidden()
						stopFollowingSelection()
						stopCascadingDeletes()
						stopPlacingMembers()
						stopWatchingDragOut()
						stopEntrance()
						stopPhoneMode()
						stopTrackingKinds()
						stopWatchingUntouched()
						stopTracking()
						stopUploading()
						stopAuthorship()
						// Put the camera back, or the board reopens zoomed onto whatever was previewed.
						closeQuickLook(editor, { animate: false })
						// After that, so the view written last is the board's own.
						stopKeepingCamera()
						// Both are module-scope. The properties target is a bare shape id, so a stale one
						// would make the next board open a panel for a shape that isn't on it.
						closeProperties()
						closeLayoutEditor()
						// The lens survives *switching* boards — it is a way of working, like a chosen
						// tool, and an open tab keeps its editor mounted so this does not run. It does
						// not survive closing the board you were tracing, which is the one case where
						// what you were looking at has genuinely gone.
						stopTracing()
						// The presence store holds the editor an agent last touched, so a closed board
						// would be kept alive by a cursor nobody can see.
						clearAgentActivity()
						// NB: no thumbnail capture here. Exporting from the unmount path ran while the
						// board host was already hidden for the drain, and tldraw's exporter dropped every
						// node background and font — previews looked right for a second and then decayed
						// into serif text. It happens in `leave()` below, while the board is still visible.
					}
				}}
			>
				{/* Children of <Tldraw> render *inside* the editor context, so they may call
				    `useEditor`. The debug badge does — rendering it as a sibling threw
				    "useEditor must be used inside of <Tldraw />" and took the whole app down in
				    dev, where the badge is the only thing that renders it. */}
				{import.meta.env.DEV && <RollupDebugBadge />}
				{/* `?perf=1`: frame times, long tasks and the GPU layer's state (PerfMonitor.tsx). */}
				{import.meta.env.DEV && <PerfMonitor />}
				{/* Rendered inside <Tldraw> so it can portal into the editor's own container and track
				    the shape through pans and zooms. */}
				<PropertiesPanel />
				<LayoutEditorPanel />
				{/* Must be a child of <Tldraw>: it needs the toast context, and mounting after tldraw's
				    own handler registration is what lets it take over the `files` content type. */}
				<FileImportHandler />
				<TldrawUiBridge />
			</Tldraw>
			{/* The board's quiet statuses, side by side in its corner. */}
			<div className="lb-board-pills">
				{sync && <BoardSyncPill sync={sync} />}
				{editor && <BoardPreparingPill editor={editor} />}
			</div>
		</div>
	)
})

/**
 * Keeps the board index's `updatedAt` fresh without writing on every keystroke: the store fires
 * constantly while drawing, so writes are coalesced to at most one per interval. Closing the board
 * writes the edits the interval held back, and nothing if there were none: a board only looked at
 * hasn't changed, and its preview is still current (persistence/thumbnails.ts).
 */
function trackBoardActivity(editor: Editor, touch: () => void): () => void {
	const INTERVAL = 30_000
	let last = 0
	let held = false
	const unlisten = editor.store.listen(
		() => {
			const now = Date.now()
			held = now - last < INTERVAL
			if (held) return
			last = now
			touch()
		},
		{ scope: 'document', source: 'user' }
	)
	return () => {
		unlisten()
		if (held) touch()
	}
}
