import { Sparkles } from 'lucide-react'
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { choosePanel, closePanel, getBoardKind, getChosenPanel, getExtensionPage, getOpenWindows, panelOpenings, setAgentAsker, setBoardInFront, type CommandContext } from '@lifeboard/node-kit'
import { configureGpuSnapshotCache, getGpuScene, getGpuSnapshots, getRendererMode, msSinceInput, setRendererMode, useValue, type Editor } from '@lifeboard/canvas'
import { getBoard, markDemoSeeded, wasDemoSeeded, type BoardMeta } from '../boards/boardIndex'
import { markPendingBoardKind } from '../boards/pendingKind'
import { deleteIfUntouched, hasContent, markUntouched, snapshotHasContent } from '../boards/untouchedBoards'
import { Board, BoardCopy } from '../canvas/Board'
import { frontEditor } from '../canvas/frontEditor'
import { BoardLookHost } from './boardLook/BoardLookPicker'
import { assetUploadActivityAt } from '../persistence/assetStore'
import {
	adoptStoredThumbnail,
	areStoredThumbnailsCurrent,
	isThumbnailStale,
	notifyThumbnailSaved,
	onThumbnailDrawn,
	saveBoardThumbnail,
} from '../persistence/thumbnails'
import { isUnderWay, queueMoves, startMoves } from '../boards/moveQueue'
import { readKeptBoard } from '../server/boardUploads'
import { getServerBoard, uploadServerThumbnail } from '../server/serverVault'
import { readBoardSnapshotResult, TLDRAW_PERSIST_THROTTLE_MS } from '../persistence/tldrawLocalDb'
import { usePlatform } from '../platform/PlatformContext'
import { setAgentBoardApi } from '../agent/boardBridge'
import { watchBoard } from '../agent/boardContext'
import { setPageInView } from '../agent/lookingAt'
import { openChat, sendPrompt, setAgentEditorSource, startAgentBridge, startPanelBridge } from '../agent/bridge'
import { followManagedHost, getManagedHost, subscribeToManagedHost } from '../agent/managedHost'
import { getAgentPrefs, subscribeToAgentPrefs } from '../agent/prefs'
import { desktop, useDesktopCommands } from '../desktop/desktop'
import { useOpenedFiles } from '../desktop/openedFiles'
import { useQuickCapture } from '../desktop/quickCapture'
import { AgentPanel } from './AgentPanel'
import { useAgentProblem } from './AgentSetup'
import { useAgentPanelWidth } from './agentPanelWidth'
import { BoardSidePanel, togglePanelGroup, usePanelGroups, usePanelOpen } from './BoardSidePanel'
import { registerBoardKindCommands, setAppCommandApi } from './appCommands'
import { BoardList } from './BoardList'
import { ShareDialogHost } from './ShareDialog'
import { CommandPalette } from './CommandPalette'
import { useKeymap } from './useKeymap'
import { CanvasPrefsProvider, useCanvasPrefsState } from './canvasPrefs'
import { HelpPage } from './help/HelpPage'
import { SettingsPage } from './settings/SettingsPage'
import { AGENTS_TAB } from './settings/sections'
import { Sidebar, SidebarReopen } from './Sidebar'
import { TabStrip } from './TabStrip'
import { SplitDivider, paneStyle } from './SplitPanes'
import { startDrain } from './drainSchedule'
import { readBoards, useBoards, useMoves } from './useBoards'
import { useHashRoute } from './useHashRoute'
import { ExtensionPageView } from './ExtensionPage'
import { ExtensionWindows, useSideWindow } from './ExtensionWindows'
import { startExtensionFileSync } from './extensionFiles'
import { useTabs } from './useTabs'
import {
	activateTab,
	activeTab,
	boardIdOf,
	boardIds,
	closeTabs,
	followRoute,
	homeTabs,
	openBeside,
	openTab,
	paneRects,
	resizeSplit,
	splitOf,
	visibleTabs,
	tabAlong,
	touchRecent,
	withoutBoard,
	type OpenMode,
	type Tab,
} from './tabsModel'
import { useRates } from './useRates'
import { useTheme } from './useTheme'
import { BoardPill } from './BoardPill'
import { useKeyboardInset, usePhone } from './usePhone'
import { UpdateToast } from '../pwa/UpdateToast'
import { embeddableBoards, insertBoardEmbed, setEmbedHost, setOpenBoardStore } from '../canvas/boardEmbed'
import { focusedEditorOf, getEnteredEmbed } from '../canvas/boardEmbed/entered'

// The console/e2e handle on the renderer (docs/gpu-renderer-plan.md): the parity checks draw one
// board both ways by switching it.
;(window as unknown as { lifeboardRenderer?: unknown }).lifeboardRenderer = { get: getRendererMode, set: setRendererMode, scene: getGpuScene, snapshots: getGpuSnapshots }

// What the GPU layer read of each shape, kept between sessions for this build (docs/gpu-renderer-plan.md,
// phase 10). `localStorage['lifeboard:gpu-cache'] = 'off'` reads every board from the page, as the checks
// compare against.
if (globalThis.localStorage?.getItem('lifeboard:gpu-cache') !== 'off') {
	configureGpuSnapshotCache({ version: `${__APP_VERSION__}-${__BUILD_ID__}` })
}

/**
 * How long a closed tab's editor stays mounted after the tab goes away.
 *
 * tldraw writes to IndexedDB on a throttle. Before 5.5, unmounting inside the throttle window
 * discarded the pending write; tldraw now flushes on close, so the drain is a margin rather than the
 * only safeguard. It still matters for image uploads that finish after the tab closes, which write to
 * the store and need a live editor to land (see `MAX_DRAIN_MS`). Boards whose tab is still open never
 * unmount at all, which is what makes tab switching instant.
 */
// "New box" and its like. Here rather than in appCommands.ts's own module scope because the kinds come
// from the extensions, which Board's import above has registered by now.
registerBoardKindCommands()

const DRAIN_MS = TLDRAW_PERSIST_THROTTLE_MS + 400

/**
 * How many boards stay mounted at most: the ones most recently shown, as oritask and oribet-admin keep
 * their 8 most recent tabs. Each holds a tldraw editor and a sync client.
 */
const MAX_MOUNTED_BOARDS = 8

/**
 * Upper bound on a drain extended by a running image upload (see `drainSchedule.ts`), so a wedged
 * upload can't pin a hidden editor for the rest of the session. Past the cap the asset stays
 * half-written, which asset GC and backup export both detect and refuse to act on.
 *
 * A closed board's preview holds its editor for as long too, and is drawn only between the user's own
 * doings (persistence/thumbnails.ts): 45 s leaves it room on a busy board. One cut off by the cap is
 * drawn later by the home screen, from a hidden editor of its own.
 */
const MAX_DRAIN_MS = 45_000

/** How long without input before boards off screen get their changed previews redrawn. */
const THUMBNAIL_IDLE_MS = 1_500

/** How long without input before a board on screen may close for a moment to go up to the server. */
const MOVE_IDLE_MS = 3_000

const SIDEBAR_COLLAPSED_KEY = 'lifeboard:sidebar:collapsed'
const AGENT_PANEL_KEY = 'lifeboard:agentPanel:open'
const BOARD_PANEL_KEY = 'lifeboard:boardPanel:open'

/**
 * Remembered across reloads, and closed by default.
 *
 * Closed rather than open because the panel is only useful once an agent host is running, and a
 * permanent empty column beside the canvas for everyone who has not started one is a worse default
 * than a menu item.
 */
function loadAgentPanelOpen(): boolean {
	try {
		return localStorage.getItem(AGENT_PANEL_KEY) === 'true'
	} catch {
		return false
	}
}

// The panel left open at a board is open again after a reload.
try {
	choosePanel(localStorage.getItem(BOARD_PANEL_KEY) ?? '')
} catch {
	// None is.
}

/**
 * Below this width the sidebar and the agent panel float *over* the board instead of pushing the
 * dock, the tabs and the dice aside. Matches the 1023px media queries in styles.css.
 */
const WIDE_QUERY = '(min-width: 1024px)'

/** The chrome's fixed measures, mirrored from the `--fl-*` tokens in styles.css. */
const CHROME = {
	edge: 12,
	sidebar: 264,
	/** A panel at the right, as nobody has dragged it. */
	panel: 380,
	/** The folder labels' height, the active one's. */
	tabs: 42,
	/** The dock and the gap under it. */
	dock: 72,
}

/**
 * A narrow window always starts with the sidebar out of the way: there it covers the board rather
 * than sitting beside it.
 */
function loadSidebarCollapsed(): boolean {
	if (!window.matchMedia(WIDE_QUERY).matches) return true
	try {
		return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
	} catch {
		return false
	}
}

/** Only a wide window's choice is remembered: a narrow window's overlay is a passing thing. */
function saveSidebarCollapsed(collapsed: boolean): void {
	if (!window.matchMedia(WIDE_QUERY).matches) return
	try {
		localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed))
	} catch {
		// The toggle still works for this session when private storage rejects the write.
	}
}

function useWide(): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const query = window.matchMedia(WIDE_QUERY)
			query.addEventListener('change', onChange)
			return () => query.removeEventListener('change', onChange)
		},
		() => window.matchMedia(WIDE_QUERY).matches
	)
}

/**
 * A mounted board, drawn again only when something it reads has changed. The shell around it draws on
 * every tab switch, palette key and list refresh, and each time went through every shape of every board
 * open in a tab to find nothing to do: 60–90 ms per switch with eight boards of 1,000 shapes.
 *
 * Of its list entry a board reads the id, where it is kept and what this account may do to it; a new
 * name, look or edit time on an entry leaves it alone.
 */
const BoardSlot = memo(
	function BoardSlot({
		board,
		seedDemo,
		onEditor,
	}: {
		board: BoardMeta
		seedDemo: boolean
		onEditor: (board: BoardMeta, editor: Editor | null) => void
	}) {
		const report = useCallback((editor: Editor | null) => onEditor(board, editor), [board, onEditor])
		return <Board board={board} seedDemo={seedDemo} onEditor={report} />
	},
	(before, after) =>
		before.board.id === after.board.id &&
		before.board.vault === after.board.vault &&
		before.board.role === after.board.role &&
		before.seedDemo === after.seedDemo &&
		before.onEditor === after.onEditor
)

/** A board in a second tab (`BoardCopy`), drawn again on the same terms as `BoardSlot`. */
const CopySlot = memo(
	function CopySlot({
		board,
		tabId,
		onEditor,
	}: {
		board: BoardMeta
		tabId: string
		onEditor: (tabId: string, board: BoardMeta, editor: Editor | null) => void
	}) {
		const report = useCallback((editor: Editor | null) => onEditor(tabId, board, editor), [tabId, board, onEditor])
		return <BoardCopy board={board} onEditor={report} />
	},
	(before, after) =>
		before.board.id === after.board.id &&
		before.board.vault === after.board.vault &&
		before.board.role === after.board.role &&
		before.tabId === after.tabId &&
		before.onEditor === after.onEditor
)

/** An extension's page where a route says, moving within itself through the address. */
function PageOf({
	route,
	boards,
	go,
	onOpenBoard,
}: {
	route: { page: string; path: string }
	boards: readonly BoardMeta[]
	go: (page: string, path: string) => void
	onOpenBoard: (boardId: string) => void
}) {
	const { page } = route
	const onNavigate = useCallback((path: string) => go(page, path), [go, page])
	const onPage = useCallback((to: string) => go(to, ''), [go])
	return <ExtensionPageView page={page} path={route.path} boards={boards} onNavigate={onNavigate} onOpenBoard={onOpenBoard} onPage={onPage} />
}

/**
 * The app shell. The page runs edge to edge and every piece of chrome floats over it as its own
 * rounded surface: the sidebar on the left, the open boards as folder labels along the top (on a
 * board), the agent button or panel on the right.
 */
export function App() {
	const platform = usePlatform()
	// The pictures extensions keep outside any board (the journal's) reach the server whatever is on screen.
	useEffect(() => startExtensionFileSync(platform.blobs), [platform.blobs])
	const api = useBoards()
	const [route, navigate] = useHashRoute()
	const [tabs, setTabs] = useTabs(api.boards, api.loading)
	const [seeding, setSeeding] = useState(false)
	/**
	 * The palette's state is its *seed*, not a boolean: `null` is closed, and an open palette carries
	 * the text it was opened with (`''` for ⌘K, `'> '` for ⌘⇧K). Keeping the seed in the state is what
	 * lets the second key re-seed a palette that is already open — see `togglePalette` below.
	 */
	const [palette, setPalette] = useState<{ seed: string } | null>(null)
	const paletteOpen = palette !== null
	const [sidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarCollapsed)
	const [agentPanelOpen, setAgentPanelOpen] = useState(loadAgentPanelOpen)
	const { divider: agentDivider, resizing: agentResizing } = useAgentPanelWidth()
	const wide = useWide()
	// Below 768px the chrome is the phone's (docs/mobile-plan.md): a board pill for the tabs, and the
	// menu and the agent as floating cards.
	const phone = usePhone()
	/**
	 * The split on screen, when the tab in front is in one (docs/tabs-plan.md). Not on a phone, whose
	 * layout has room for one page. Its panes are all shown, the active tab being the focused one.
	 */
	const split = phone ? undefined : splitOf(tabs, tabs.activeId)
	/**
	 * The tab each board's own editor shows in. A board open in more tabs shows a copy in each of the
	 * others (`BoardCopy`), on that editor's store.
	 */
	const homesRef = useRef(new Map<string, string>())
	const homes = homeTabs(tabs, homesRef.current)
	homesRef.current = homes
	const isCopy = (tab: Tab) => {
		const id = boardIdOf(tab)
		return id !== null && homes.has(id) && homes.get(id) !== tab.id
	}
	const active = activeTab(tabs)
	/** The tab of the copy in front, when the board in front is shown by one. */
	const activeCopyTab =
		route.view === 'board' && active && boardIdOf(active) === route.boardId && isCopy(active) ? active.id : null
	/** The boards on screen, each by its own editor (`copyTab` null) or by a copy in a tab: the split's, or the route's. */
	const onScreen = split
		? visibleTabs(tabs).flatMap((tab) => {
				const boardId = boardIdOf(tab)
				return boardId ? [{ boardId, copyTab: isCopy(tab) ? tab.id : null }] : []
			})
		: route.view === 'board'
			? [{ boardId: route.boardId, copyTab: activeCopyTab }]
			: []
	/** The boards on screen, by whichever view. */
	const visibleBoardIds = [...new Set(onScreen.map((view) => view.boardId))]
	const visibleKey = visibleBoardIds.join(' ')
	const visibleBoardsRef = useRef(visibleBoardIds)
	visibleBoardsRef.current = visibleBoardIds
	/** The boards whose own editor is on screen, and the copies that are. */
	const shownOwn = onScreen.flatMap((view) => (view.copyTab ? [] : [view.boardId]))
	const shownOwnRef = useRef(shownOwn)
	shownOwnRef.current = shownOwn
	const shownCopies = onScreen.flatMap((view) => view.copyTab ?? [])
	const shownCopiesRef = useRef(shownCopies)
	shownCopiesRef.current = shownCopies
	const viewKey = onScreen.map((view) => view.copyTab ?? view.boardId).join(' ')
	/** The page area, which the split's divider measures; and the divider's share while it is dragged. */
	const contentRef = useRef<HTMLDivElement>(null)
	const [splitDraft, setSplitDraft] = useState<number | null>(null)
	useKeyboardInset()
	const agentSettings = route.view === 'settings' && route.tab === AGENTS_TAB
	/**
	 * The agent shows beside a board, or a page of an extension, which it is told about (agent/lookingAt.ts),
	 * and beside its own settings, where it helps write its skills; the open state is kept.
	 */
	const agentHere = route.view === 'board' || route.view === 'page' || agentSettings
	const agentShown = agentPanelOpen && agentHere
	const agentButton = useRef<HTMLButtonElement>(null)
	/** An extension's panel beside the board. The agent's opens over it, and closing that shows it again. */
	const panelGroups = usePanelGroups()
	const panelOpen = usePanelOpen()
	const panelShown = panelOpen && !agentShown
	const sideShown = agentShown || panelShown
	/** An extension's window at the right: a panel too, left of the other when both are open, and then no wider than it starts. */
	const sideWindow = useSideWindow()
	const sideWindowWidth = sideShown ? Math.min(agentDivider.width, CHROME.panel) : agentDivider.width
	const panelButtons = useRef(new Map<string, HTMLButtonElement>())
	const openings = useValue('lifeboard:panel-openings', panelOpenings, [])
	useLayoutEffect(() => {
		if (openings > 0) setAgentPanelOpen(false)
	}, [openings])
	const chosenPanel = useValue('lifeboard:panel-chosen', getChosenPanel, [])
	useEffect(() => {
		try {
			localStorage.setItem(BOARD_PANEL_KEY, chosenPanel)
		} catch {
			// As above.
		}
	}, [chosenPanel])
	const agentShownRef = useRef(agentShown)
	agentShownRef.current = agentShown
	const togglePanel = useCallback((groupId: string) => togglePanelGroup(groupId, !agentShownRef.current), [])
	const closeBoardPanel = () => {
		const group = panelGroups[0]?.id
		closePanel()
		// Once the button can take it.
		requestAnimationFrame(() => group && panelButtons.current.get(group)?.focus())
	}

	/**
	 * Toggled through the updater rather than off the rendered value, because the ⌘K command holds
	 * this closure via `setAppCommandApi` and would otherwise flip a stale one.
	 */
	const toggleAgentPanel = useCallback(() => {
		setAgentPanelOpen((open) => {
			const next = !open
			try {
				localStorage.setItem(AGENT_PANEL_KEY, String(next))
			} catch {
				// As above.
			}
			return next
		})
	}, [])

	/** With no room beside the panel it covers the windows, so one opened from it, a cited page say, takes its place. */
	const frontWindow = useValue('lifeboard:front-window', () => getOpenWindows().findLast((w) => !w.minimised), [])
	useEffect(() => {
		if (frontWindow && window.matchMedia('(max-width: 1023px)').matches) setAgentPanelOpen(false)
	}, [frontWindow])

	/** A button of an extension's asks the agent (`agentAsker`): it goes in the chat, with the panel open to see it. */
	const agentReady = useAgentProblem() === null
	useEffect(() => {
		setAgentAsker(
			agentReady
				? (text) => {
						setAgentPanelOpen(true)
						sendPrompt(text)
					}
				: null
		)
		return () => setAgentAsker(null)
	}, [agentReady])

	/** Something to ask the agent that the person still has to finish: it goes in the box, not in the chat. */
	const [agentDraft, setAgentDraft] = useState<{ text: string } | null>(null)
	const draftForAgent = useCallback((text: string) => {
		setAgentPanelOpen(true)
		setAgentDraft({ text })
	}, [])

	/** Closing from the panel's own button hands focus back to the button that opened it. */
	const closeAgentPanel = useCallback(() => {
		toggleAgentPanel()
		agentButton.current?.focus()
	}, [toggleAgentPanel])

	const updateSidebarCollapsed = useCallback((collapsed: boolean) => {
		setSidebarCollapsed(collapsed)
		saveSidebarCollapsed(collapsed)
	}, [])

	/**
	 * Wraps a sidebar action so that, where the sidebar covers the board (a narrow window), it gets out of
	 * the way after taking you somewhere. Beside the board it stays as it was.
	 */
	const leaveSidebar = (run: () => void) => () => {
		if (!window.matchMedia(WIDE_QUERY).matches) updateSidebarCollapsed(true)
		run()
	}

	// Through the updater for the same reason as the agent panel: the ⌘\ command holds this closure.
	const toggleSidebar = useCallback(() => {
		setSidebarCollapsed((collapsed) => {
			saveSidebarCollapsed(!collapsed)
			return !collapsed
		})
	}, [])

	/** Boards kept mounted purely to let a closed tab's pending write flush. */
	const [draining, setDraining] = useState<BoardMeta[]>([])
	const drainCancels = useRef(new Map<string, () => void>())

	/**
	 * Boards that have actually been activated this session. A reload can restore a dozen tabs, and
	 * mounting a dozen tldraw editors at startup would make launch cost scale with tab count — so an
	 * editor mounts the first time its tab is shown, then stays mounted while the tab is open.
	 */
	const warm = useRef(new Set<string>())
	/** Board ids, most recently shown first: past `MAX_MOUNTED_BOARDS` of them, a board unmounts. */
	const recentBoards = useRef<string[]>([])
	/** Re-renders once a board has been warmed without being shown (the bridge's `mount`). */
	const [, rewarm] = useState(0)

	/** Live editors by board id, for commands, moves and drawing previews of boards off screen. */
	const editors = useRef(new Map<string, Editor>())
	/** The editors of boards' second tabs, by tab id. */
	const copies = useRef(new Map<string, { boardId: string; editor: Editor }>())
	/** Copies' tabs shown this session: a copy mounts the first time its tab is, as a board does. */
	const warmCopies = useRef(new Set<string>())
	const allEditors = () => [...editors.current.values(), ...[...copies.current.values()].map((copy) => copy.editor)]

	/**
	 * The board the idle redraw below is exporting right now, so its drain waits for it, and so it draws
	 * one at a time. A theme change draws nothing: every preview is kept in both themes
	 * (persistence/thumbnails.ts).
	 */
	const drawingThumbnail = useRef<string | null>(null)
	/** Gives that drawing up: its board is coming on screen, or its editor is going away. */
	const stopDrawingThumbnail = useRef<(() => void) | null>(null)

	const { theme, setTheme } = useTheme()
	// Tops up the exchange rates aggregations read. Nothing waits on it.
	useRates()

	/**
	 * Tells the canvas which colour mode to use.
	 *
	 * A per-editor `updateUserPreferences` rather than the `colorScheme` prop on `<Tldraw>`: that prop is
	 * in the dependency array of the effect that *constructs* the Editor, so binding it to state would
	 * remount every editor on a theme change, losing the camera and undo history.
	 *
	 * Also deliberately not the module-level `setUserPreferences`: replacing the whole preferences object
	 * out from under mounted editors made their reactive store throw `AtomMap: key not found` on every
	 * update, which wedged navigation. This merges into the live value instead, which is what tldraw's
	 * own colour-scheme menu does.
	 *
	 * `theme` is passed through unresolved — tldraw understands `'system'` and tracks the OS itself.
	 *
	 * The ref is for editors that mount *later*: they are told on registration below, by which point
	 * this effect has already run.
	 */
	const themeRef = useRef(theme)
	themeRef.current = theme
	useEffect(() => {
		for (const editor of allEditors()) {
			editor.user.updateUserPreferences({ colorScheme: theme })
		}
	}, [theme])

	/**
	 * The board runs under the floating chrome, so framing a board (zoom to fit, quick look, panning a
	 * shape into view) is told what the chrome covers and centres in the rest. Pushed to every editor
	 * as it changes, and to an editor on registration, the same arrangement as the theme above.
	 */
	const safeInsets = {
		top: CHROME.tabs,
		right: wide ? (sideShown ? CHROME.edge + agentDivider.width : 0) + (sideWindow ? CHROME.edge + sideWindowWidth : 0) : 0,
		bottom: CHROME.dock,
		left: wide && !sidebarCollapsed ? CHROME.edge + CHROME.sidebar : 0,
	}
	const safeInsetsRef = useRef(safeInsets)
	safeInsetsRef.current = safeInsets
	/** A board in a split's pane is clear of the tabs and the sidebar already: only its own dock covers it. */
	const splitRef = useRef(split)
	splitRef.current = split
	const insetsOf = (inPane: boolean) =>
		splitRef.current && inPane ? { top: 0, right: 0, bottom: CHROME.dock, left: 0 } : safeInsetsRef.current
	const insetsFor = (boardId: string) => insetsOf(shownOwnRef.current.includes(boardId))
	const insetsForCopy = (tabId: string) => insetsOf(shownCopiesRef.current.includes(tabId))
	useEffect(() => {
		for (const [id, editor] of editors.current) editor.setSafeInsets(insetsFor(id))
		for (const [tabId, copy] of copies.current) copy.editor.setSafeInsets(insetsForCopy(tabId))
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [safeInsets.left, safeInsets.right, viewKey, !!split])

	/**
	 * Grid and snapping (see canvasPrefs.ts).
	 *
	 * `isGridMode` is used here purely as tldraw's *snapping* flag — the grid you see is drawn by
	 * CanvasBackground, and `Grid: null` keeps tldraw's own from rendering. Applied per editor for the
	 * same reason as the theme, and re-applied on registration below because this is app-wide while
	 * tldraw persists the flag per board: without it, a board would keep whatever it was last left with.
	 */
	const canvasPrefs = useCanvasPrefsState()
	const snapRef = useRef(canvasPrefs.snapToGrid)
	snapRef.current = canvasPrefs.snapToGrid
	useEffect(() => {
		for (const editor of allEditors()) {
			editor.updateInstanceState({ isGridMode: canvasPrefs.snapToGrid })
		}
	}, [canvasPrefs.snapToGrid])

	/**
	 * Only the board you can see may take input.
	 *
	 * Every open tab keeps its editor mounted, and tldraw's `autoFocus` defaults to true — so each one
	 * sets `isFocused` on its own instance and nothing ever clears it, because a hidden board is never
	 * blurred by anything. That flag is the single gate on tldraw's clipboard listeners, its keyboard
	 * shortcuts *and* its document events, all of which bind to the **document** rather than to a
	 * container. With three tabs open, one ⌘V pasted three times, one ⌘Z undid three boards, and Delete
	 * reached shapes nobody was looking at.
	 *
	 * `focus({ focusContainer: false })` sets the flag without taking DOM focus: stealing it on every
	 * tab switch would yank the caret out of the tab-rename box, and tldraw reads keys off the document
	 * anyway. The blur side keeps its default, which also calls `editor.complete()` — a board being
	 * hidden mid-gesture should not keep a half-drawn arrow live.
	 *
	 * Two exceptions keep the interaction: the palette (`keepEditing`), and the other panes of a split.
	 * Losing the flag completes the current interaction, which in the editing state means
	 * `setEditingShape(null)`. That is right for a board being hidden and wrong for one merely being
	 * talked over or worked beside: opening the palette, or clicking into the next pane, would end
	 * whatever was being edited, and a node whose editor is a whole surface (the book reader) would
	 * close. Only the flag gates tldraw's document listeners, so `keepInteraction` clears just that.
	 */
	const focusOnly = (activeEditor: Editor | null, keepEditing = false) => {
		// An embed being worked inside is left with its board, unless the palette is only open over it.
		const entered = getEnteredEmbed()
		if (entered && !keepEditing && entered.outer !== activeEditor) {
			entered.outer.setEditingShape(null)
		}
		if (activeEditor) frontEditor.set(activeEditor)
		const inView = new Set([
			...shownOwnRef.current.flatMap((id) => editors.current.get(id) ?? []),
			...shownCopiesRef.current.flatMap((id) => copies.current.get(id)?.editor ?? []),
		])
		for (const editor of allEditors()) {
			/*
			 * Inside an embed the keyboard is its board's (canvas/boardEmbed/LiveBoard.tsx). The board around
			 * it keeps its own flag: an editor that loses it completes what it was doing, and what it is
			 * doing is the embed being entered. Its keys stop at the embed's editor, which has them first.
			 */
			const focused = focusedEditorOf(editor)
			if (focused !== editor) {
				if (editor !== activeEditor || keepEditing) focused.updateInstanceState({ isFocused: false })
				else if (!focused.getIsFocused()) focused.focus({ focusContainer: false })
				continue
			}
			if (editor !== activeEditor) {
				if (keepEditing || inView.has(editor)) editor.blur({ blurContainer: false, keepInteraction: true })
				else editor.blur()
				continue
			}
			editor.focus({ focusContainer: false })
			// The console/e2e handle follows the board you are looking at, not whichever mounted last.
			// A board mounts asynchronously, so "last to mount" could be a tab restored behind this one
			// — and a handle pointing at an invisible board makes every command land where nobody sees
			// it. Left in place when you leave for the home screen: nothing has replaced it yet.
			;(window as unknown as { editor?: Editor }).editor = editor
		}
	}

	// Ask for durable storage once, at startup. Chrome grants it silently based on engagement;
	// Safari grants it to installed PWAs. Either way, asking early is free (§4.4).
	useEffect(() => {
		void platform.requestPersistentStorage()
	}, [platform])

	useEffect(() => {
		const cancels = drainCancels.current
		return () => cancels.forEach((cancel) => cancel())
	}, [])

	const beginDrain = useCallback((board: BoardMeta) => {
		if (drainCancels.current.has(board.id)) return
		setDraining((d) => [...d.filter((b) => b.id !== board.id), board])
		drainCancels.current.set(
			board.id,
			startDrain({
				drainMs: DRAIN_MS,
				maxMs: MAX_DRAIN_MS,
				// A closed board's last edits still need a preview, which waits for the user to be idle.
				lastActivityAt: () => {
					const editor = editors.current.get(board.id)
					const drawing = drawingThumbnail.current === board.id
					return drawing || (editor && isThumbnailStale(editor)) ? Date.now() : assetUploadActivityAt()
				},
				onDone: () => {
					drainCancels.current.delete(board.id)
					setDraining((d) => d.filter((b) => b.id !== board.id))
				},
			})
		)
	}, [])

	const cancelDrainFor = useCallback((id: string) => {
		const cancel = drainCancels.current.get(id)
		if (!cancel) return
		cancel()
		drainCancels.current.delete(id)
		setDraining((d) => d.filter((b) => b.id !== id))
	}, [])

	// A board reached by any route — a tab click, a pasted link, back/forward — gets a tab, and
	// reopening a board whose closed tab is still draining stops the countdown: the editor is about
	// to be the active one again, and its timer firing mid-session would unmount it under the user.
	// Again when the board turns up in the list: a link to one it hadn't seen yet (made since it loaded,
	// or just shared) has its tab dropped as unknown until the server has been asked.
	// An extension's page gets a tab too, and its tab goes back to the place in it last shown (the journal's
	// day), as a board's tab goes back to its board. Keyed on the route itself, not on every render: "+" makes its New tab
	// active before the address moves to the home screen, and following the old address in between would
	// turn the New tab into the board it was opened from.
	const routedBoardKnown = route.view === 'board' && api.boards.some((board) => board.id === route.boardId)
	useEffect(() => {
		setTabs((state) => followRoute(state, route))
		if (route.view === 'board') cancelDrainFor(route.boardId)
	}, [route, routedBoardKnown, setTabs, cancelDrainFor])

	// Activating an already-mounted tab needs two things onMount only does the first time: keyboard
	// focus back on that editor (or tool shortcuts go dead after a tab switch), and `window.editor`
	// (the debug/test seam) pointed at the *active* board rather than whichever mounted last.
	useEffect(() => {
		if (route.view !== 'board') return
		const editor = activeEditorNow()
		if (editor) {
			;(window as unknown as { editor?: Editor }).editor = editor
			editor.focus()
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [route, activeCopyTab])

	// First run with no boards at all → seed the demo board so the app explains itself.
	//
	// Guarded by a ref rather than by effect cleanup: seeding creates a board and then navigates,
	// and a cleanup-based cancellation would abort that sequence halfway the moment any unrelated
	// re-render happened, leaving a created-but-never-opened board behind.
	const seedAttempted = useRef(false)
	useEffect(() => {
		if (api.loading || seedAttempted.current) return
		if (api.boards.length > 0) return
		seedAttempted.current = true
		void (async () => {
			// Persisted so that deleting the demo board doesn't cause it to reappear on next launch.
			if (await wasDemoSeeded(platform.kv)) return
			setSeeding(true)
			try {
				await markDemoSeeded(platform.kv)
				const board = await api.create('Home office shopping')
				navigate({ view: 'board', boardId: board.id, seedDemo: true })
			} finally {
				setSeeding(false)
			}
		})()
	}, [api, platform, navigate])

	const openBoardById = useCallback(
		async (id: string) => {
			if (route.view === 'board' && route.boardId === id) return
			navigate({ view: 'board', boardId: id })
		},
		[route, navigate]
	)


	const openBoard = useCallback(
		async (board: BoardMeta) => openBoardById(board.id),
		[openBoardById]
	)

	// What the board embeds on every canvas read: the boards they can show, and how to open one.
	useEffect(() => {
		setEmbedHost({ boards: api.boards, loading: api.loading, open: (id) => void openBoardById(id) })
	}, [api.boards, api.loading, openBoardById])

	/**
	 * A tab let go over a board: that board gets an embed of the tab's board where it was dropped. The
	 * board under the pointer, not the active one, so either side of a split can take it. A hidden board
	 * is `visibility: hidden`, which `elementFromPoint` passes over.
	 */
	const embedTabAt = useCallback(
		(tab: Tab, x: number, y: number) => {
			if (tab.route.view !== 'board') return
			const embedded = tab.route.boardId
			const target = document.elementFromPoint(x, y)
			if (!target) return
			const views = [...editors.current, ...[...copies.current.values()].map((copy) => [copy.boardId, copy.editor] as const)]
			for (const [boardId, editor] of views) {
				if (!editor.getContainer().contains(target)) continue
				const current = api.boards.find((b) => b.id === boardId)
				if (embeddableBoards(api.boards, current).some((b) => b.id === embedded)) {
					insertBoardEmbed(editor, embedded, editor.screenToPage({ x, y }))
				}
				return
			}
		},
		[api.boards]
	)

	/**
	 * A board opened by a click with a modifier: ⌘ or the middle button opens its tab behind the one on
	 * screen; ⌥ opens it beside that tab, in a split, focused. With no tab on screen, or on a phone, ⌥ just
	 * opens it.
	 */
	const openBoardAs = useCallback(
		(board: BoardMeta, mode: OpenMode) => {
			const route = { view: 'board', boardId: board.id } as const
			if (mode === 'behind') return setTabs((state) => openTab(state, route, { background: true }))
			if (mode === 'beside' && !phone && tabs.activeId !== null) {
				setTabs((state) => (state.activeId ? openBeside(state, state.activeId, route) : state))
				navigate(route)
				return
			}
			void openBoard(board)
		},
		[setTabs, phone, tabs.activeId, navigate, openBoard]
	)

	// The pinned All Boards, not a New tab: none of the tabs is in front.
	const goHome = useCallback(async () => {
		setTabs((state) => activateTab(state, null))
		navigate({ view: 'list' })
		void api.refresh()
	}, [setTabs, navigate, api])

	/** "+": a New tab showing the home screen, which turns into the board picked there. */
	const newTab = useCallback(() => {
		setTabs((state) => openTab(state, { view: 'list' }))
		navigate({ view: 'list' })
		void api.refresh()
	}, [setTabs, navigate, api])

	const showTab = useCallback(
		(tab: Tab) => {
			// The tab in front stays as it is. Moving to its address again would refocus its board, which takes
			// the focus from the name field a double-click on its label opens.
			if (tab.id === tabs.activeId) return
			setTabs((state) => activateTab(state, tab.id))
			navigate(tab.route)
			if (tab.route.view === 'list') void api.refresh()
		},
		[tabs.activeId, setTabs, navigate, api]
	)

	// The tab is optional so "Open settings" keeps meaning the front of settings, while a command that
	// is *about* something (extensions) can land on it directly.
	const goSettings = useCallback(
		async (tab?: string, itemId?: string) => {
			navigate({ view: 'settings', ...(tab ? { tab } : {}), ...(itemId ? { itemId } : {}) })
		},
		[navigate]
	)

	const goHelp = useCallback(async () => {
		navigate({ view: 'help' })
	}, [navigate])

	const goPage = useCallback((page: string, path = '') => navigate({ view: 'page', page, path }), [navigate])

	const createAndOpen = useCallback(
		async (kindId?: string) => {
			const kind = kindId ? getBoardKind(kindId) : undefined
			const board = await api.create(kind?.newName)
			if (kind) {
				// Written into the board by its first open (boards/pendingKind.ts); the icon goes in the index
				// now, so the tab says what it is from the start.
				markPendingBoardKind(board.id, kind.id)
				if (kind.boardIcon) await api.setLook(board.id, { icon: kind.boardIcon })
			} else {
				// Deleted on the way out if nothing is done to it (boards/untouchedBoards.ts). A kind of board
				// arrives with its contents and its name, so it is kept like any board you made something on.
				await markUntouched(platform.kv, board.id)
			}
			await openBoard(board)
		},
		[api, platform, openBoard]
	)

	/**
	 * Closes tabs, a board's through the drain so its pending write can land. Closing the tab in front
	 * shows the one that takes its place, or the home screen when none is left.
	 */
	const closeTabsById = useCallback(
		(ids: readonly string[]) => {
			const kept = tabs.tabs.filter((tab) => !ids.includes(tab.id))
			for (const tab of tabs.tabs) {
				const id = boardIdOf(tab)
				if (!id || !ids.includes(tab.id)) continue
				warmCopies.current.delete(tab.id)
				// A board still open in another tab keeps its editor.
				if (kept.some((other) => boardIdOf(other) === id)) continue
				// Only a mounted editor can hold a pending write, so only warm tabs need the drain.
				const meta = api.boards.find((b) => b.id === id)
				if (meta && warm.current.has(id)) beginDrain(meta)
				warm.current.delete(id)
			}
			const next = closeTabs(tabs, ids)
			setTabs(next)
			if (tabs.activeId === null || !ids.includes(tabs.activeId)) return
			const shown = activeTab(next)
			navigate(shown ? shown.route : { view: 'list' })
			if (!shown || shown.route.view === 'list') void api.refresh()
		},
		[tabs, api, beginDrain, setTabs, navigate]
	)

	const tabOfPage = (id: string) => tabs.tabs.find((tab) => tab.route.view === 'page' && tab.route.page === id)

	/**
	 * Deleting a board that is still mounted would block its own delete: the editor holds an open
	 * connection to that database, so `deleteDatabase` never completes. Cancelling the drain and
	 * closing the tab first is safe precisely because we are about to throw the data away.
	 */
	const removeBoard = useCallback(
		async (id: string) => {
			cancelDrainFor(id)
			warm.current.delete(id)
			setTabs((state) => withoutBoard(state, id))
			// Give React a frame to commit the unmount so tldraw closes its connection.
			await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
			await api.remove(id)
		},
		[cancelDrainFor, setTabs, api]
	)

	/**
	 * Leaving a board made with "New board" that nothing was done to deletes it (DARK-12): for another
	 * tab, home, settings or help, by closing its tab or by making the next new board. Each of those is
	 * the board on screen changing, so this watches that rather than every way to leave.
	 */
	// In a split, moving the focus between panes leaves no board: one is left only once it is off screen.
	const lastVisibleBoards = useRef(visibleBoardIds)
	useEffect(() => {
		const before = lastVisibleBoards.current
		lastVisibleBoards.current = visibleKey ? visibleKey.split(' ') : []
		for (const left of before) if (!lastVisibleBoards.current.includes(left)) leaveBoard(left)
		// `leaveBoard` is this render's; the visible boards changing is what this watches.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visibleKey])
	function leaveBoard(left: string) {
		const listed = boardsRef.current.find((board) => board.id === left)
		const onServer = listed?.vault === 'server'
		void deleteIfUntouched(left, {
			kv: platform.kv,
			isEmpty: async () => {
				const editor = editors.current.get(left)
				if (editor) return !hasContent(editor)
				// One the server doesn't have yet has its content here and nowhere else.
				if (listed?.waiting) return !snapshotHasContent(await readKeptBoard(left))
				// A server board's content is the server's to check, which it does as it deletes.
				if (onServer) return true
				const stored = await readBoardSnapshotResult(left)
				if (stored.status === 'unreadable') throw new Error('The board could not be read.')
				return stored.status === 'absent' || !snapshotHasContent(stored.snapshot.store)
			},
			current: async () => {
				if (!onServer) return getBoard(platform.kv, left)
				return listed.waiting ? boardsRef.current.find((board) => board.id === left) : getServerBoard(left)
			},
			remove: async () => {
				if (!onServer) {
					await removeBoard(left)
					return true
				}
				// The server decides first; the tab closes only if the board went.
				const deleted = await api.removeUntouchedServerBoard(left)
				if (deleted) {
					cancelDrainFor(left)
					warm.current.delete(left)
					setTabs((state) => withoutBoard(state, left))
				}
				return deleted
			},
		}).catch((error) => console.error('Lifeboard: could not delete an untouched board.', error))
	}

	// Re-point the command table's app capability at this render's callbacks (see appCommands.ts for
	// why the commands themselves register at module scope instead of here). No dependency array on
	// purpose: the callbacks are recreated across renders, and a stale set would run dead closures.
	useEffect(() => {
		setAppCommandApi({
			createAndOpen,
			goHome,
			goSettings,
			goHelp,
			newTab,
			closeTab: () => {
				if (tabs.activeId) closeTabsById([tabs.activeId])
			},
			stepTab: (step) => {
				const tab = tabAlong(tabs, step)
				if (tab) showTab(tab)
			},
			tabCount: () => tabs.tabs.length,
			hasActiveTab: () => tabs.activeId !== null,
			setTheme,
			toggleAgentPanel,
			togglePanel,
			toggleSidebar,
			// Same seed twice is a toggle; a different seed re-seeds an open palette rather than
			// closing it, so ⌘⇧K over an open ⌘K palette types the `>` for you.
			togglePalette: (seed = '') =>
				setPalette((current) => (current && current.seed === seed ? null : { seed })),
			activeBoard: () => api.boards.find((b) => b.id === activeBoardIdRef.current),
			hasServer: () => api.hasServer,
		})
	})

	/**
	 * The same arrangement for the agent bridge's board capability (see agent/boardBridge.ts).
	 *
	 * `remove` is `removeBoard`, not `api.remove`: deleting a mounted board blocks its own delete,
	 * because the editor holds the database open. An agent must go through the same close-then-delete
	 * sequence the UI does.
	 */
	/**
	 * The agent connections, owned here rather than by the Settings panel that configures one of them:
	 * the panel unmounts the moment you navigate to a board, which is precisely when you want an agent
	 * still connected. Each restarts when a preference it depends on changes.
	 */
	const { enabled, port, token } = useSyncExternalStore(subscribeToAgentPrefs, getAgentPrefs)
	useEffect(() => (enabled ? startAgentBridge({ port, token }) : undefined), [enabled, port, token])

	const managedHost = useSyncExternalStore(subscribeToManagedHost, getManagedHost)
	useEffect(followManagedHost, [])
	useEffect(() => (managedHost?.state === 'ready' ? startPanelBridge(managedHost) : undefined), [managedHost])

	useEffect(() => {
		setAgentBoardApi({
			// Read through to the store rather than handing over `api.boards`: that array is one render
			// stale for the whole of any operation that just wrote to the index (see the interface's
			// doc comment — a `board.create` could not find the board it had just made).
			list: () => readBoards(platform.kv),
			create: api.create,
			rename: api.rename,
			remove: removeBoard,
			open: async (id) => {
				const known = await readBoards(platform.kv)
				if (!known.some((board) => board.id === id)) return false
				await openBoardById(id)
				return true
			},
			editorFor: (id) => editors.current.get(id) ?? null,
			// A tab behind the one on screen, warmed so its editor mounts there, and no navigation.
			mount: async (id) => {
				const known = await readBoards(platform.kv)
				if (!known.some((board) => board.id === id)) return false
				setTabs((state) => openTab(state, { view: 'board', boardId: id }, { background: true }))
				warm.current.add(id)
				recentBoards.current = touchRecent(recentBoards.current, id)
				rewarm((n) => n + 1)
				return true
			},
		})
	})


	const listApi = { ...api, remove: removeBoard }

	/*
	 * With a server, every board belongs on it. One only this browser has, made before there was a server
	 * or just imported, goes up by itself from a queue that outlives a reload (boards/moveQueue.ts). The
	 * board closes while it does, so nothing is done to it between being read and arriving, and one on
	 * screen waits until you have stopped working on it for a moment.
	 */
	const { hasServer, refresh: refreshBoards, localBoards } = api
	const [movesStarted, setMovesStarted] = useState(false)
	useEffect(() => {
		if (!hasServer) return setMovesStarted(false)
		void startMoves({
			platform,
			isBusy: (id) => {
				// Worked on in its tab, or inside an embed of it on another board.
				if (!visibleBoardsRef.current.includes(id) && !getEnteredEmbed()) return false
				return msSinceInput() < MOVE_IDLE_MS || !!editors.current.get(id)?.getEditingShapeId()
			},
			onMoved: refreshBoards,
		}).then(() => setMovesStarted(true))
	}, [hasServer, platform, refreshBoards])
	useEffect(() => {
		if (movesStarted) void queueMoves(platform.kv, localBoards)
	}, [movesStarted, localBoards, platform])
	const moves = useMoves()
	const goingUp = new Set(moves.filter(isUnderWay).map((job) => job.board.id))

	// A server board's preview goes to the server as this browser draws it, so every device has it. Its
	// card shows the new version once the server has it.
	const serverBoardIds = useRef(new Set<string>())
	serverBoardIds.current = new Set(api.boards.filter((board) => board.vault === 'server').map((board) => board.id))
	useEffect(
		() =>
			onThumbnailDrawn((id, theme, blob) => {
				if (!serverBoardIds.current.has(id)) return
				void uploadServerThumbnail(id, theme, blob).then((version) => {
					if (version !== null) notifyThumbnailSaved(id)
				})
			}),
		[]
	)

	const activeBoardId = route.view === 'board' ? route.boardId : null
	// A board mounting is asynchronous — it waits on its own restore — so registration below has to
	// apply this too, and needs the *current* active board rather than the one at its render.
	const activeBoardIdRef = useRef(activeBoardId)
	activeBoardIdRef.current = activeBoardId
	const activeCopyRef = useRef(activeCopyTab)
	activeCopyRef.current = activeCopyTab
	/** The editor of the board in front: its own, or the copy in its tab. */
	const activeEditorNow = (): Editor | null => {
		const boardId = activeBoardIdRef.current
		if (!boardId) return null
		const copyTab = activeCopyRef.current
		return (copyTab ? copies.current.get(copyTab)?.editor : editors.current.get(boardId)) ?? null
	}

	// The GPU layer follows the board on screen (docs/gpu-renderer-plan.md): the others, hidden behind
	// it, give their WebGL context back.
	useEffect(() => {
		for (const [id, editor] of editors.current) getGpuScene(editor).shown.set(shownOwnRef.current.includes(id))
		for (const [tabId, copy] of copies.current) getGpuScene(copy.editor).shown.set(shownCopiesRef.current.includes(tabId))
	}, [viewKey])

	/*
	 * Redraws the previews of boards that changed since their last one, one board at a time and never
	 * on the way out of a board: an export of a couple of hundred notes blocks the page for ~400 ms, and
	 * awaiting it made every tab switch lag by that much. It waits until the user has stopped for a
	 * moment, and leaves the board on screen alone until it isn't. The home screen waits too: drawing
	 * there at once held up the board you opened next until the export was done. Once started it draws
	 * a few shapes at a time and stops whenever the user does something (canvas-editor's
	 * `backgroundWork.ts`).
	 */
	useEffect(() => {
		const timer = setInterval(() => {
			if (drawingThumbnail.current) return
			if (msSinceInput() < THUMBNAIL_IDLE_MS) return
			const stale = [...editors.current].find(
				([id, editor]) => !visibleBoardsRef.current.includes(id) && isThumbnailStale(editor)
			)
			if (!stale) return
			const [id, editor] = stale
			const giveUp = new AbortController()
			drawingThumbnail.current = id
			stopDrawingThumbnail.current = () => giveUp.abort()
			void saveBoardThumbnail(platform.kv, id, editor, { signal: giveUp.signal }).finally(() => {
				drawingThumbnail.current = null
				stopDrawingThumbnail.current = null
			})
		}, 500)
		return () => clearInterval(timer)
	}, [platform])

	// A board coming on screen while its preview is being drawn is given back as it was, before it
	// paints: the drawing may have it in the other theme. In a layout effect for that reason.
	useLayoutEffect(() => {
		if (drawingThumbnail.current && visibleBoardsRef.current.includes(drawingThumbnail.current)) stopDrawingThumbnail.current?.()
	}, [visibleKey])

	// The board an operation acts on when it is given no boardId — read at invoke time through the
	// ref, never captured, for the same reason `getCommandContext` is a callback rather than a value.
	useEffect(() => {
		setAgentEditorSource(activeEditorNow)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	/**
	 * Tells the agent panel which board is in front of the user, so every turn can carry it and the
	 * user's selection without the agent having to ask for either.
	 *
	 * A *pushed* value rather than a getter like the one above, because the panel has to react — the
	 * selection chip appears the moment something is clicked. Called from the two events that can
	 * change the answer, for the same reason `focusOnly` is: the active tab changing, and a board's
	 * editor mounting. Neither implies the other — a board mounts long after its tab is selected, and
	 * a mounting background board must not steal the context from the one on screen.
	 */
	const boardsRef = useRef(api.boards)
	boardsRef.current = api.boards
	const syncAgentContext = useCallback(() => {
		const boardId = activeBoardIdRef.current
		const editor = activeEditorNow()
		if (!boardId || !editor) {
			watchBoard(null)
			return
		}
		watchBoard({
			boardId,
			name: boardsRef.current.find((board) => board.id === boardId)?.name ?? 'untitled',
			editor,
		})
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	useEffect(() => setPageInView(route.view === 'page' ? { id: route.page, path: route.path } : null), [route])
	// The tab-change half. The mount half is in `onEditor` below.
	useEffect(syncAgentContext, [activeBoardId, activeCopyTab, api.boards, syncAgentContext])

	useEffect(() => {
		// An open palette counts as "no board has focus", and this is the whole of the palette's focus
		// story: tldraw reads keys off the *document* and gates them on `isFocused`, so without the
		// blur every letter typed into the palette would also switch the canvas tool underneath it.
		// Closing restores focus by itself — this effect runs on every render, including that one.
		// `keepEditing`, because the palette is a thing you open *over* your work, not instead of it.
		focusOnly(paletteOpen ? null : activeEditorNow(), paletteOpen)
		// Leaving the board view for the home screen blurs everything, which is right: a keystroke
		// aimed at the board list must not reach a board that happens to still be mounted behind it.
	})
	for (const id of visibleBoardIds) warm.current.add(id)
	for (const id of shownCopies) warmCopies.current.add(id)
	for (const id of [...warmCopies.current]) if (!tabs.tabs.some((tab) => tab.id === id && isCopy(tab))) warmCopies.current.delete(id)

	// Only the boards most recently shown stay mounted. One past them unmounts as a closed tab does,
	// through the drain, and mounts again when its tab is shown.
	useEffect(() => {
		const visible = visibleBoardsRef.current
		if (visible.length === 0) return
		for (const id of visible) recentBoards.current = touchRecent(recentBoards.current, id)
		const kept = new Set(recentBoards.current.filter((id) => warm.current.has(id)).slice(0, MAX_MOUNTED_BOARDS))
		for (const id of [...warm.current]) {
			if (kept.has(id) || visible.includes(id)) continue
			warm.current.delete(id)
			const meta = boardsRef.current.find((board) => board.id === id)
			if (meta) beginDrain(meta)
		}
	}, [visibleKey, beginDrain])

	/**
	 * What a command runs against, read at the moment of invocation rather than captured — the
	 * editors map is a ref, so anything stored would be stale the next time a tab changed.
	 */
	const getCommandContext = useCallback(
		(): CommandContext => ({
			editor: focusedEditorOrNull(activeEditorNow() ?? undefined),
			view: route.view,
		}),
		[activeBoardId, route.view]
	)

	/*
	 * Every keyboard shortcut in the app, from the one table.
	 *
	 * ⌘K used to be a bespoke listener right here. It is now an ordinary row (`view.palette`), which
	 * is the whole point of the keymap: one dispatcher, one source for what a key does, and the
	 * palette's own key rebindable like everything else. The capture-phase reasoning that made the
	 * bespoke listener necessary still applies and now lives in `useKeymap.ts` — tldraw gates its
	 * shortcuts on `getIsFocused()`, and `focusOnly` blurs every editor outside the board view.
	 */
	useKeymap({ getContext: getCommandContext })
	useDesktopCommands(getCommandContext)
	useQuickCapture({
		boards: api.boards,
		hasTab: (id) => tabs.tabs.some((tab) => boardIdOf(tab) === id),
		closeTab: (id) => closeTabsById(tabs.tabs.filter((tab) => boardIdOf(tab) === id).map((tab) => tab.id)),
	})
	useOpenedFiles({
		ready: !api.loading,
		onBoard: route.view === 'board',
		editor: activeEditorNow,
		newBoard: createAndOpen,
	})

	const routedBoard = activeBoardId
		? api.boards.find((b) => b.id === activeBoardId)
		: undefined

	const front = useValue(frontEditor)
	const editorInFront = routedBoard && front && front === activeEditorNow() ? front : null
	useEffect(() => {
		setBoardInFront(routedBoard && editorInFront ? { id: routedBoard.id, name: routedBoard.name, editor: editorInFront } : null)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only these of its list entry
	}, [routedBoard?.id, routedBoard?.name, editorInFront])

	/**
	 * A link to a board this list hasn't seen: made since it loaded, by someone else in the vault, or
	 * just shared with you. The server is asked once before the board is called gone.
	 */
	const [checkedFor, setCheckedFor] = useState<string | null>(null)
	const { refresh: refreshList } = api
	useEffect(() => {
		if (!activeBoardId || routedBoard || api.loading || checkedFor === activeBoardId) return
		void refreshList().finally(() => setCheckedFor(activeBoardId))
	}, [activeBoardId, routedBoard, api.loading, checkedFor, refreshList])
	const lookingFor = !!activeBoardId && !routedBoard && checkedFor !== activeBoardId

	/**
	 * A board's editor arriving or leaving. The same function on every render, reading this render's
	 * state through the ref, so a board isn't drawn again for being handed a new one (`BoardSlot`).
	 */
	const onBoardEditorNow = useRef<(board: BoardMeta, editor: Editor | null) => void>(() => {})
	onBoardEditorNow.current = (board, editor) => {
		if (editor) {
			editors.current.set(board.id, editor)
			setOpenBoardStore(board.id, editor.store)
			// A board whose preview is current isn't drawn again when it closes, unless it
			// is changed.
			const listed = boardsRef.current.find((b) => b.id === board.id) ?? board
			void adoptStoredThumbnail(editor, areStoredThumbnailsCurrent(platform.kv, listed))
			// Only the board on screen may bring up a GPU layer: a tab open behind it is
			// hidden with `visibility`, keeps its size, and would hold a WebGL context.
			getGpuScene(editor).shown.set(shownOwnRef.current.includes(board.id))
			focusOnly(activeEditorNow())
			// The agent panel's context, for a board that mounted after its tab was
			// chosen. `syncAgentContext` ignores this when another board is on screen.
			syncAgentContext()
			// A board can mount long after these were chosen — on a restored tab, or the
			// first time an already-open tab is shown.
			editor.user.updateUserPreferences({ colorScheme: themeRef.current })
			editor.updateInstanceState({ isGridMode: snapRef.current })
			editor.setSafeInsets(insetsFor(board.id))
		} else {
			if (frontEditor.get() === editors.current.get(board.id)) frontEditor.set(null)
			editors.current.delete(board.id)
			setOpenBoardStore(board.id, null)
			if (drawingThumbnail.current === board.id) stopDrawingThumbnail.current?.()
			syncAgentContext()
		}
	}
	const onBoardEditor = useCallback((board: BoardMeta, editor: Editor | null) => onBoardEditorNow.current(board, editor), [])

	/** A copy's editor arriving or leaving, told the same things as a board's own. */
	const onCopyEditorNow = useRef<(tabId: string, board: BoardMeta, editor: Editor | null) => void>(() => {})
	onCopyEditorNow.current = (tabId, board, editor) => {
		if (editor) {
			copies.current.set(tabId, { boardId: board.id, editor })
			getGpuScene(editor).shown.set(shownCopiesRef.current.includes(tabId))
			focusOnly(activeEditorNow())
			syncAgentContext()
			editor.user.updateUserPreferences({ colorScheme: themeRef.current })
			editor.updateInstanceState({ isGridMode: snapRef.current })
			editor.setSafeInsets(insetsForCopy(tabId))
		} else {
			if (frontEditor.get() === copies.current.get(tabId)?.editor) frontEditor.set(null)
			copies.current.delete(tabId)
			syncAgentContext()
		}
	}
	const onCopyEditor = useCallback(
		(tabId: string, board: BoardMeta, editor: Editor | null) => onCopyEditorNow.current(tabId, board, editor),
		[]
	)

	// Everything that must stay mounted: open tabs that have been shown at least once, plus closed
	// tabs still draining. Keys are board ids, so a board moving between the two groups keeps its
	// editor instance — remounting would create a fresh sync client and lose the pending write.
	const byId = new Map(api.boards.map((b) => [b.id, b]))
	const mounted: BoardMeta[] = []
	const seen = new Set<string>()
	for (const id of boardIds(tabs)) {
		if (!warm.current.has(id) || seen.has(id)) continue
		const meta = byId.get(id)
		if (meta) {
			mounted.push(meta)
			seen.add(id)
		}
	}
	for (const board of draining) if (!seen.has(board.id)) mounted.push(board)

	// The split's panes: where each tab sits, and the tab each visible board is shown in.
	const rects = split ? paneRects(split, splitDraft ?? split.size) : null
	const paneTabs = split ? visibleTabs(tabs) : []
	const paneOfBoard = new Map(paneTabs.flatMap((tab) => (boardIdOf(tab) && !isCopy(tab) ? [[boardIdOf(tab)!, tab] as const] : [])))
	/** A press or the focus going into a pane makes its tab the focused one. */
	const paneProps = (tab: Tab) => ({
		style: paneStyle(rects!.get(tab.id)!),
		onPointerDownCapture: () => showTab(tab),
		onFocusCapture: () => showTab(tab),
	})
	const paneClass = (tab: Tab) => (tab.id === tabs.activeId ? 'lb-pane lb-pane--focused' : 'lb-pane')

	return (
		<CanvasPrefsProvider value={canvasPrefs}>
			<ShareDialogHost />
			<BoardLookHost boards={api.boards} onChange={api.setLook} />
			<CommandPalette
				open={paletteOpen}
				initialQuery={palette?.seed ?? ''}
				onClose={() => setPalette(null)}
				getContext={getCommandContext}
				boards={api.boards}
				onOpenBoard={(board) => void openBoard(board)}
			/>
			<div
				className={[
					'lb-shell',
					route.view === 'board' ? 'lb-shell--board' : 'lb-shell--page',
					route.view === 'list' ? 'lb-shell--home' : '',
					sidebarCollapsed ? 'lb-shell--sidebar-collapsed' : '',
					sideShown ? 'lb-shell--side-open' : '',
					sideWindow ? 'lb-shell--window-open' : '',
					agentShown ? 'lb-shell--agent-open' : '',
					agentResizing ? 'lb-shell--resizing' : '',
					split ? 'lb-shell--split' : '',
				]
					.filter(Boolean)
					.join(' ')}
				/* The dragged width reaches every surface that moves aside for the panel — the tabs, the
				   dock, the dice, the sync pill — as one custom property. */
				style={{ '--lb-agent-width': `${agentDivider.width}px`, '--lb-window-width': `${sideWindowWidth}px`, '--lb-side-buttons': (agentHere ? 1 : 0) + panelGroups.length - (sideShown ? 1 : 0) } as CSSProperties}
			>
				{/* First, so what floats over it can take its place back (styles.css). */}
				{desktop && <div className="lb-window-drag" aria-hidden="true" />}
				<div className="lb-shell__content" ref={contentRef}>
					{mounted.map((board) => {
						const pane = paneOfBoard.get(board.id)
						return (
						<div
							key={board.id}
							className={pane ? `lb-board-host ${paneClass(pane)}` : 'lb-board-host'}
							{...(pane ? paneProps(pane) : {})}
							{...(shownOwn.includes(board.id) ? {} : { 'data-hidden': 'true' })}
						>
							{goingUp.has(board.id) && board.vault !== 'server' ? (
								<div className="lb-board__loading" role="status">
									Uploading this board to your server…
								</div>
							) : (
								<BoardSlot
									board={board}
									seedDemo={
										route.view === 'board' &&
										route.boardId === board.id &&
										route.seedDemo === true
									}
									onEditor={onBoardEditor}
								/>
							)}
						</div>
						)
					})}

					{/* Boards' second tabs, each a copy of its board's own editor. */}
					{tabs.tabs.map((tab) => {
						const meta = isCopy(tab) && warmCopies.current.has(tab.id) ? byId.get(boardIdOf(tab)!) : undefined
						if (!meta) return null
						const pane = rects?.has(tab.id) ? tab : undefined
						return (
							<div
								key={`copy:${tab.id}`}
								className={pane ? `lb-board-host ${paneClass(pane)}` : 'lb-board-host'}
								{...(pane ? paneProps(pane) : {})}
								{...(shownCopies.includes(tab.id) ? {} : { 'data-hidden': 'true' })}
							>
								<CopySlot board={meta} tabId={tab.id} onEditor={onCopyEditor} />
							</div>
						)
					})}

					{/* The split's other pages, each in its pane and from its own tab's route. */}
					{paneTabs.map((tab) =>
						tab.route.view === 'list' ? (
							<div key={tab.id} className={`${paneClass(tab)} lb-pane--page`} {...paneProps(tab)}>
								<BoardList
									api={listApi}
									onOpen={openBoardAs}
									onNew={() => void createAndOpen()}
									onNewKind={(kindId) => void createAndOpen(kindId)}
									mountedIds={mounted.map((board) => board.id)}
								/>
							</div>
						) : tab.route.view === 'page' ? (
							<div key={tab.id} className={`${paneClass(tab)} lb-pane--page`} {...paneProps(tab)}>
								<PageOf route={tab.route} boards={api.boards} go={goPage} onOpenBoard={openBoardById} />
							</div>
						) : null
					)}
					{split && (
						<SplitDivider
							size={splitDraft ?? split.size}
							containerRef={contentRef}
							onDrag={setSplitDraft}
							onCommit={(size) => {
								setSplitDraft(null)
								setTabs((state) => resizeSplit(state, split.tabs[0]!, size))
							}}
						/>
					)}

					{route.view === 'board' &&
						(api.loading || lookingFor ? (
							<div className="lb-board__loading">Loading…</div>
						) : !routedBoard ? (
							// A stale hash (deleted board, or an old link) should land somewhere useful.
							<div className="lb-list__empty">
								<p>That board no longer exists.</p>
								<button className="lb-btn" onClick={() => void goHome()}>
									Back to all boards
								</button>
							</div>
						) : null)}

					{route.view === 'list' &&
						!split &&
						(seeding ? (
							// Without this, first run would flash the "No boards yet" empty state between
							// the index loading and the demo board being created.
							<div className="lb-board__loading">Setting up your first board…</div>
						) : (
							<BoardList
								api={listApi}
								onOpen={openBoardAs}
								onNew={() => void createAndOpen()}
								onNewKind={(kindId) => void createAndOpen(kindId)}
								mountedIds={mounted.map((board) => board.id)}
							/>
						))}

					{/* Settings and Help own their layout and scrolling, unlike the other views: their rail
					    has to stay put while the page beside it scrolls. */}
					{route.view === 'settings' && (
						<SettingsPage
							tab={route.tab}
							itemId={route.itemId}
							onTab={(tab) => navigate({ view: 'settings', tab })}
							onItem={(tab, itemId) => navigate({ view: 'settings', tab, ...(itemId ? { itemId } : {}) })}
							onDraft={draftForAgent}
							onChat={(sessionId) => {
								setAgentPanelOpen(true)
								openChat(sessionId)
							}}
							theme={theme}
							onThemeChange={setTheme}
							canvas={canvasPrefs}
							api={api}
							onImported={() => void goHome()}
						/>
					)}

					{route.view === 'page' && !split && <PageOf route={route} boards={api.boards} go={goPage} onOpenBoard={openBoardById} />}

					{route.view === 'help' && (
						<HelpPage
							section={route.section}
							onSection={(section) => navigate({ view: 'help', section })}
						/>
					)}
				</div>

				{/* The chrome, floating over the content. Painted after it, so it stacks above the board. */}
				{/* On every screen, so the open boards and All Boards are one click away from anywhere. */}
				{phone ? (
					<BoardPill
						boards={api.boards}
						tabs={[...new Set(boardIds(tabs))]}
						pages={tabs.tabs.flatMap((tab) => (tab.route.view === 'page' ? [tab.route.page] : []))}
						home={route.view === 'list'}
						activePage={route.view === 'page' ? route.page : null}
						activeBoardId={activeBoardId}
						onSelect={(board) => void openBoard(board)}
						onPage={(id) => {
							const tab = tabOfPage(id)
							if (tab) showTab(tab)
						}}
						onClosePage={(id) => {
							const tab = tabOfPage(id)
							if (tab) closeTabsById([tab.id])
						}}
						onClose={(id) => {
							const tab = tabs.tabs.find((one) => boardIdOf(one) === id)
							if (tab) closeTabsById([tab.id])
						}}
						onNew={() => void createAndOpen()}
						onAllBoards={() => void goHome()}
						onRename={(id, name) => void api.rename(id, name)}
					/>
				) : (
					<TabStrip
						boards={api.boards}
						tabs={tabs}
						homeActive={route.view === 'list' && tabs.activeId === null}
						onHome={() => void goHome()}
						onSelect={showTab}
						onClose={closeTabsById}
						onChange={setTabs}
						onNew={newTab}
						onRename={(id, name) => void api.rename(id, name)}
						onDropOnBoard={embedTabAt}
					/>
				)}

				{(phone || sidebarCollapsed) && <UpdateToast />}

				<button
					type="button"
					className="lb-sidebar__scrim"
					onClick={() => updateSidebarCollapsed(true)}
					aria-label="Collapse sidebar"
					tabIndex={-1}
				/>
				<Sidebar
					view={route.view}
					activePage={route.view === 'page' ? route.page : null}
					activeBoardId={activeBoardId}
					boards={api.boards}
					collapsed={sidebarCollapsed}
					onToggleCollapsed={() => updateSidebarCollapsed(!sidebarCollapsed)}
					onAllBoards={leaveSidebar(() => void goHome())}
					onSettings={leaveSidebar(() => void goSettings())}
					onHelp={leaveSidebar(() => void goHelp())}
					onPage={(id) => leaveSidebar(() => goPage(id))()}
					onStorage={leaveSidebar(() => void goSettings('storage'))}
					onOpenBoard={(board, mode) => (mode === 'behind' ? openBoardAs(board, mode) : leaveSidebar(() => openBoardAs(board, mode))())}
					onNewBoard={leaveSidebar(() => void createAndOpen())}
					onSearch={leaveSidebar(() => setPalette({ seed: '' }))}
				/>
				<SidebarReopen collapsed={sidebarCollapsed} onExpand={() => updateSidebarCollapsed(false)} />

				<ExtensionWindows {...(agentHere && !agentPanelOpen ? { onAsk: toggleAgentPanel } : {})} {...(sideShown ? {} : { divider: agentDivider })} />

				{/* A panel and its button take turns: one is always hidden, and inert while it is. */}
				{agentHere && (
					<div className="lb-side-buttons">
						<button
							ref={agentButton}
							type="button"
							className="lb-side-button lb-agent-fab lb-float"
							onClick={toggleAgentPanel}
							inert={agentPanelOpen}
							aria-label="Open agent panel"
							title="Open agent panel  ⌘⇧A"
						>
							<Sparkles size={20} strokeWidth={1.75} aria-hidden="true" />
						</button>
						{panelGroups.map((group) => (
							<button
								key={group.id}
								ref={(button) => {
									if (button) panelButtons.current.set(group.id, button)
									else panelButtons.current.delete(group.id)
								}}
								type="button"
								className="lb-side-button lb-float"
								onClick={() => togglePanel(group.id)}
								inert={panelShown}
								aria-label={`Open ${group.label} panel`}
								title={group.id === 'learning' ? 'Open Learning panel  ⌘⇧L' : `Open ${group.label} panel`}
							>
								<group.icon size={20} strokeWidth={1.75} aria-hidden="true" />
							</button>
						))}
					</div>
				)}
				{/* On a phone the agent is a card over the board, which dims behind it like the menu's. */}
				{phone && agentShown && (
					<button
						type="button"
						className="lb-agent-scrim"
						onClick={closeAgentPanel}
						aria-label="Close agent panel"
						tabIndex={-1}
					/>
				)}
				{phone && panelShown && <button type="button" className="lb-agent-scrim lb-board-scrim" onClick={closeBoardPanel} aria-label="Close panel" tabIndex={-1} />}
				{panelShown && <BoardSidePanel divider={agentDivider} onClose={closeBoardPanel} />}
				<AgentPanel
					open={agentShown}
					onClose={closeAgentPanel}
					subject={route.view === 'board' ? routedBoard?.name : route.view === 'page' ? getExtensionPage(route.page)?.page.label : agentSettings ? 'its own settings' : undefined}
					draft={agentDraft}
					divider={agentDivider}
				/>
			</div>
		</CanvasPrefsProvider>
	)
}

/** The editor commands act on for a board: an entered embed's, or the board's own. */
function focusedEditorOrNull(editor: Editor | undefined): Editor | null {
	return editor ? focusedEditorOf(editor) : null
}
