import {
	ChevronDown,
	CircleHelp,
	Clock,
	CloudUpload,
	HardDrive,
	LayoutGrid,
	LoaderCircle,
	MonitorDown,
	PanelLeftClose,
	PanelLeftOpen,
	Plus,
	RefreshCw,
	Search,
	Settings,
	Star,
	TriangleAlert,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { BoardMeta } from '../boards/boardIndex'
import { getMoveBatch } from '../boards/moveQueue'
import { getImportProgress, importDetail, importShare, subscribeToImportProgress } from '../persistence/importProgress'
import { usePlatform } from '../platform/PlatformContext'
import { desktop, DESKTOP_DOWNLOAD, desktopIsTooOld } from '../desktop/desktop'
import { useDesktopUpdate } from '../desktop/updates'
import { isUpdateReady, reloadToUpdate, subscribeToUpdate } from '../pwa/registerServiceWorker'
import { BoardBadgeButton } from './boardLook/BoardBadge'
import { formatBytes } from './settings/StoragePanel'
import { useExtensionPages } from './ExtensionPage'
import { openModeOf, type OpenMode } from './tabsModel'
import { useMoves } from './useBoards'

/** How many recently edited boards the sidebar lists. */
const RECENT_COUNT = 5

type SectionId = 'favourites' | 'recents' | 'allBoards'

/** `allBoards` keeps the key it had before the sections could all fold. */
const SECTION_KEYS: Record<SectionId, string> = {
	favourites: 'lifeboard:sidebar:favouritesExpanded',
	recents: 'lifeboard:sidebar:recentsExpanded',
	allBoards: 'lifeboard:sidebar:allBoardsExpanded',
}

function loadExpanded(id: SectionId): boolean {
	try {
		return localStorage.getItem(SECTION_KEYS[id]) !== 'false'
	} catch {
		return true
	}
}

function useSectionExpanded(id: SectionId): [boolean, (expanded: boolean) => void] {
	const [expanded, setExpanded] = useState(() => loadExpanded(id))
	const update = (next: boolean) => {
		setExpanded(next)
		try {
			localStorage.setItem(SECTION_KEYS[id], String(next))
		} catch {
			// A private-mode storage failure should not make the disclosure unusable.
		}
	}
	return [expanded, update]
}

/** What this browser holds, for the Storage row. Re-read when the number of boards changes. */
function useStorageUsage(boardCount: number): number | null {
	const platform = usePlatform()
	const [usage, setUsage] = useState<number | null>(null)
	useEffect(() => {
		let live = true
		void platform.estimateStorage().then((estimate) => {
			if (live) setUsage(estimate.usage)
		})
		return () => {
			live = false
		}
	}, [platform, boardCount])
	return usage
}

/**
 * The shell's left navigation, floating over the board.
 *
 * The library rows at the top are the ways into the boards: everything, what was edited lately, what
 * is starred, and how much room they take. Below them the same groups are listed board by board, each
 * folding on its own. Collapsed, the panel slides away entirely and a round button takes its place
 * (`SidebarReopen`).
 */
export function Sidebar({
	view,
	activePage,
	activeBoardId,
	boards,
	collapsed,
	onToggleCollapsed,
	onAllBoards,
	onSettings,
	onHelp,
	onPage,
	onStorage,
	onOpenBoard,
	onNewBoard,
	onSearch,
}: {
	view: 'list' | 'settings' | 'help' | 'board' | 'page'
	/** The extension's page on screen, when `view` is `page`. */
	activePage: string | null
	activeBoardId: string | null
	boards: BoardMeta[]
	collapsed: boolean
	onToggleCollapsed: () => void
	onAllBoards: () => void
	onSettings: () => void
	onHelp: () => void
	/** A page an extension adds, such as the journal. */
	onPage: (id: string) => void
	onStorage: () => void
	/** `mode`: ⌘-click or middle-click opens the board behind the tab on screen, ⌥-click beside it. */
	onOpenBoard: (board: BoardMeta, mode: OpenMode) => void
	onNewBoard: () => void
	/** Opens the palette: on a phone, the only way to it without a keyboard. */
	onSearch: () => void
}) {
	const favorites = boards.filter((board) => board.favorite)
	// Starred boards already have their own section, so the recent list leaves them out.
	const recents = [...boards]
		.filter((board) => !board.favorite)
		.sort((a, b) => b.updatedAt - a.updatedAt)
		.slice(0, RECENT_COUNT)
	const usage = useStorageUsage(boards.length)

	const [favouritesOpen, setFavouritesOpen] = useSectionExpanded('favourites')
	const pages = useExtensionPages()
	const activeGroup = pages.find((p) => p.id === activePage)?.group?.id
	/** A group is one row, which goes to the page of it you were last on. */
	const lastOfGroup = useRef(new Map<string, string>())
	if (activeGroup && activePage) lastOfGroup.current.set(activeGroup, activePage)
	const [recentsOpen, setRecentsOpen] = useSectionExpanded('recents')
	const [allBoardsOpen, setAllBoardsOpen] = useSectionExpanded('allBoards')
	const favouritesRef = useRef<HTMLElement>(null)
	const recentsRef = useRef<HTMLElement>(null)

	/** The library's Recents and Favourites rows unfold their section and bring it into view. */
	const reveal = (section: React.RefObject<HTMLElement | null>, open: (expanded: boolean) => void) => {
		open(true)
		requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
	}

	const row = (board: BoardMeta) => (
		<BoardLink
			key={board.id}
			board={board}
			active={view === 'board' && board.id === activeBoardId}
			onOpen={onOpenBoard}
		/>
	)

	return (
		<aside
			className={collapsed ? 'lb-sidebar lb-float lb-sidebar--collapsed' : 'lb-sidebar lb-float'}
			// Off screen while collapsed, so it must not be reachable with Tab either.
			inert={collapsed}
			aria-label="Boards sidebar"
		>
			<div className="lb-sidebar__brand">
				<span className="lb-sidebar__mark" aria-hidden="true">
					<LayoutGrid size={16} />
				</span>
				<span className="lb-sidebar__name">Lifeboard</span>
				<button
					type="button"
					className="lb-icon-btn lb-sidebar__search"
					onClick={onSearch}
					aria-label="Search boards and commands"
					title="Search  ⌘K"
				>
					<Search size={18} strokeWidth={1.75} aria-hidden="true" />
				</button>
				<button
					type="button"
					className="lb-icon-btn lb-sidebar__collapse"
					onClick={onToggleCollapsed}
					aria-label="Collapse sidebar"
					title="Collapse sidebar  ⌘\"
				>
					<PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />
				</button>
			</div>

			<button type="button" className="lb-sidebar__new" onClick={onNewBoard}>
				<Plus size={18} strokeWidth={1.75} aria-hidden="true" />
				New board
			</button>

			<div className="lb-sidebar__sections lb-sidebar__nav">
				<nav className="lb-sidebar__library" aria-label="Library">
					<LibraryRow
						icon={<LayoutGrid size={18} strokeWidth={1.75} />}
						label="All Boards"
						count={boards.length}
						active={view === 'list'}
						onClick={onAllBoards}
					/>
					<LibraryRow
						icon={<Clock size={18} strokeWidth={1.75} />}
						label="Recents"
						count={recents.length}
						onClick={() => reveal(recentsRef, setRecentsOpen)}
					/>
					<LibraryRow
						icon={<Star size={18} strokeWidth={1.75} />}
						label="Favourites"
						count={favorites.length}
						onClick={() => reveal(favouritesRef, setFavouritesOpen)}
					/>
					{pages.map((page, i) => {
						const { group } = page
						if (group && pages.findIndex((p) => p.group?.id === group.id) !== i) return null
						const Icon = (group ?? page).icon
						return (
							<LibraryRow
								key={page.id}
								icon={<Icon size={18} strokeWidth={1.75} />}
								label={(group ?? page).label}
								count={group ? '' : (page.count?.() ?? '')}
								active={view === 'page' && (group ? activeGroup === group.id : activePage === page.id)}
								onClick={() => {
									const last = group && lastOfGroup.current.get(group.id)
									onPage(last && pages.some((p) => p.id === last) ? last : page.id)
								}}
							/>
						)
					})}
					<LibraryRow
						icon={<HardDrive size={18} strokeWidth={1.75} />}
						label="Storage"
						count={usage === null ? '' : formatBytes(usage)}
						onClick={onStorage}
					/>
				</nav>

				<Section
					sectionRef={favouritesRef}
					title="Favourites"
					className="lb-sidebar__favorites"
					expanded={favouritesOpen}
					onToggle={() => setFavouritesOpen(!favouritesOpen)}
				>
					{favorites.length === 0 ? (
						<p className="lb-sidebar__empty">Star a board to keep it here.</p>
					) : (
						favorites.map(row)
					)}
				</Section>

				{recents.length > 0 && (
					<Section
						sectionRef={recentsRef}
						title="Recent boards"
						expanded={recentsOpen}
						onToggle={() => setRecentsOpen(!recentsOpen)}
					>
						{recents.map(row)}
					</Section>
				)}

				<Section
					title="All Boards"
					listLabel="Boards"
					expanded={allBoardsOpen}
					onToggle={() => setAllBoardsOpen(!allBoardsOpen)}
				>
					{boards.length === 0 ? <p className="lb-sidebar__empty">No boards yet.</p> : boards.map(row)}
				</Section>
			</div>

			<UpdateStatus />
			<DesktopStatus />
			<ImportStatus />
			<MoveStatus onShow={onAllBoards} />

			<nav className="lb-sidebar__footer" aria-label="Application">
				<button
					type="button"
					className={view === 'help' ? 'lb-sidebar__item lb-sidebar__item--active' : 'lb-sidebar__item'}
					onClick={onHelp}
					aria-current={view === 'help' ? 'page' : undefined}
				>
					<CircleHelp size={18} strokeWidth={1.75} aria-hidden="true" />
					<span className="lb-sidebar__label">Help</span>
				</button>
				<button
					type="button"
					className={view === 'settings' ? 'lb-sidebar__item lb-sidebar__item--active' : 'lb-sidebar__item'}
					onClick={onSettings}
					aria-current={view === 'settings' ? 'page' : undefined}
				>
					<Settings size={18} strokeWidth={1.75} aria-hidden="true" />
					<span className="lb-sidebar__label">Settings</span>
				</button>
			</nav>
		</aside>
	)
}

/** The round button that stands in for the collapsed sidebar, top left. */
export function SidebarReopen({ collapsed, onExpand }: { collapsed: boolean; onExpand: () => void }) {
	return (
		<button
			type="button"
			className="lb-sidebar-reopen lb-float"
			onClick={onExpand}
			inert={!collapsed}
			aria-label="Expand sidebar"
			title="Expand sidebar  ⌘\"
		>
			<PanelLeftOpen size={20} strokeWidth={1.75} aria-hidden="true" />
		</button>
	)
}

function LibraryRow({
	icon,
	label,
	count,
	active = false,
	onClick,
}: {
	icon: ReactNode
	label: string
	count: number | string
	active?: boolean
	onClick: () => void
}) {
	return (
		<button
			type="button"
			className={active ? 'lb-sidebar__item lb-sidebar__item--active' : 'lb-sidebar__item'}
			onClick={onClick}
			aria-current={active ? 'page' : undefined}
			aria-label={count === '' ? label : `${label} ${count}`}
		>
			<span className="lb-sidebar__icon" aria-hidden="true">
				{icon}
			</span>
			<span className="lb-sidebar__label">{label}</span>
			<span className="lb-sidebar__count">{count}</span>
		</button>
	)
}

/** A folding group of board rows, under an uppercase header with a turning chevron. */
function Section({
	title,
	listLabel = title,
	className,
	expanded,
	onToggle,
	sectionRef,
	children,
}: {
	title: string
	/** The list's accessible name, when it should differ from the header. */
	listLabel?: string
	className?: string
	expanded: boolean
	onToggle: () => void
	sectionRef?: React.Ref<HTMLElement>
	children: ReactNode
}) {
	return (
		<section ref={sectionRef} className={className ? `lb-sidebar__section ${className}` : 'lb-sidebar__section'}>
			<button
				type="button"
				className="lb-sidebar__section-title"
				onClick={onToggle}
				aria-expanded={expanded}
				aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
			>
				<ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
				{title}
			</button>
			{expanded && (
				<nav className="lb-sidebar__board-list lb-stagger" aria-label={listLabel}>
					{children}
				</nav>
			)}
		</section>
	)
}

function BoardLink({
	board,
	active,
	onOpen,
}: {
	board: BoardMeta
	active: boolean
	onOpen: (board: BoardMeta, mode: OpenMode) => void
}) {
	// The badge is its own button, laid over the row's first column rather than inside the row: buttons
	// cannot nest, and the rest of the row still opens the board.
	return (
		<div className="lb-sidebar__board">
			<button
				type="button"
				className={active ? 'lb-sidebar__item lb-sidebar__item--board lb-sidebar__item--active' : 'lb-sidebar__item lb-sidebar__item--board'}
				onClick={(e) => onOpen(board, openModeOf(e))}
				// Pressing the wheel would otherwise start the browser's autoscroll.
				onMouseDown={(e) => {
					if (e.button === 1) e.preventDefault()
				}}
				onAuxClick={(e) => {
					if (e.button === 1) onOpen(board, 'behind')
				}}
				aria-current={active ? 'page' : undefined}
				aria-label={board.name}
				title={board.waiting ? `${board.name}: waiting to upload` : undefined}
			>
				<span aria-hidden="true" />
				<span className="lb-sidebar__label">{board.name}</span>
				{board.favorite ? (
					<Star className="lb-sidebar__star" size={14} fill="currentColor" aria-hidden="true" />
				) : board.waiting ? (
					<CloudUpload className="lb-sidebar__device" size={14} strokeWidth={1.75} aria-hidden="true" />
				) : null}
			</button>
			<BoardBadgeButton board={board} className="lb-sidebar__thumb" />
		</div>
	)
}

/** A new version of the app is waiting; one click moves to it (pwa/registerServiceWorker.ts). */
function UpdateStatus() {
	const ready = useSyncExternalStore(subscribeToUpdate, isUpdateReady)
	if (!ready) return null
	return (
		<button type="button" className="lb-sidebar__moves lb-sidebar__moves--still" onClick={reloadToUpdate}>
			<span className="lb-sidebar__moves-icon" aria-hidden="true">
				<RefreshCw size={16} />
			</span>
			<span className="lb-sidebar__moves-text" role="status" aria-live="polite">
				<span className="lb-sidebar__moves-title">A new version is ready</span>
				<span className="lb-sidebar__moves-detail">Reload to use it</span>
			</span>
		</button>
	)
}

/** A newer desktop app: one click downloads it, and another restarts into it. */
function DesktopStatus() {
	const update = useDesktopUpdate()
	if (update.state === 'downloading') {
		return (
			<div className="lb-sidebar__moves">
				<span className="lb-sidebar__moves-icon" aria-hidden="true">
					<LoaderCircle size={16} />
				</span>
				<span className="lb-sidebar__moves-text">
					<span className="lb-sidebar__moves-title">Downloading Lifeboard {update.version}</span>
					<span className="lb-sidebar__moves-detail">{Math.round(update.share * 100)}%</span>
					<span className="lb-progress" aria-hidden="true">
						<span className="lb-progress__bar" style={{ width: `${update.share * 100}%` }} />
					</span>
				</span>
			</div>
		)
	}
	if (update.state === 'available' || update.state === 'ready' || update.state === 'failed') {
		const [title, detail] = {
			available: [`Update to Lifeboard ${update.version}`, 'A new Mac app is out'],
			ready: ['Restart to update', `Lifeboard ${update.version} is ready`],
			failed: ['The update didn’t work. Try again', update.state === 'failed' ? update.reason : ''],
		}[update.state]
		return (
			<button
				type="button"
				className={`lb-sidebar__moves lb-sidebar__moves--still${update.state === 'failed' ? ' lb-sidebar__moves--failed' : ''}`}
				onClick={() => (update.state === 'ready' ? desktop?.updates?.restart() : desktop?.updates?.download())}
			>
				<span className="lb-sidebar__moves-icon" aria-hidden="true">
					{update.state === 'ready' ? <RefreshCw size={16} /> : <MonitorDown size={16} />}
				</span>
				<span className="lb-sidebar__moves-text">
					<span className="lb-sidebar__moves-title">{title}</span>
					<span className="lb-sidebar__moves-detail lb-sidebar__moves-detail--whole">{detail}</span>
				</span>
			</button>
		)
	}
	// Before 0.5.0 it couldn't update itself, so it can be left behind by the page the server sends it.
	if (!desktopIsTooOld) return null
	return (
		<a className="lb-sidebar__moves lb-sidebar__moves--still" href={DESKTOP_DOWNLOAD} target="_blank" rel="noreferrer">
			<span className="lb-sidebar__moves-icon" aria-hidden="true">
				<MonitorDown size={16} />
			</span>
			<span className="lb-sidebar__moves-text" role="status">
				<span className="lb-sidebar__moves-title">The desktop app is out of date</span>
				<span className="lb-sidebar__moves-detail">Download the new one</span>
			</span>
		</a>
	)
}

/** A backup being imported, on every screen: the import carries on if you leave Settings. */
function ImportStatus() {
	const progress = useSyncExternalStore(subscribeToImportProgress, getImportProgress)
	if (!progress) return null
	return (
		<div className="lb-sidebar__moves" data-testid="lb.import-status">
			<span className="lb-sidebar__moves-icon" aria-hidden="true">
				<LoaderCircle size={16} />
			</span>
			<span className="lb-sidebar__moves-text" role="status" aria-live="polite">
				<span className="lb-sidebar__moves-title">Importing a backup</span>
				<span className="lb-sidebar__moves-detail">{importDetail(progress)}</span>
				<span className="lb-progress" aria-hidden="true">
					<span className="lb-progress__bar" style={{ width: `${Math.round(importShare(progress) * 100)}%` }} />
				</span>
			</span>
		</div>
	)
}

/**
 * Boards on their way from this browser to the server, on every screen: how many of how many, and the
 * one under way. The queue outlives a reload (boards/moveQueue.ts), so this shows again after one.
 * Clicking goes to All Boards, where each such card shows its own progress.
 */
function MoveStatus({ onShow }: { onShow: () => void }) {
	const jobs = useMoves()
	if (!jobs.length) return null
	const { done, total } = getMoveBatch()
	const failed = jobs.filter((job) => job.error).length
	const current = jobs.find((job) => !job.error)
	const title = current
		? `Uploading ${done + 1} of ${total} to your server`
		: `${failed} ${failed === 1 ? 'board' : 'boards'} couldn’t upload`
	const detail = current
		? current.stage === 'files' && current.filesTotal
			? `${current.board.name} · files ${current.filesDone} of ${current.filesTotal}`
			: current.board.name
		: 'Open All Boards to retry'
	return (
		<button
			type="button"
			className={failed && !current ? 'lb-sidebar__moves lb-sidebar__moves--failed' : 'lb-sidebar__moves'}
			onClick={onShow}
			title={`${title}: ${detail}`}
		>
			<span className="lb-sidebar__moves-icon" aria-hidden="true">
				{current ? <LoaderCircle size={16} /> : <TriangleAlert size={16} />}
			</span>
			<span className="lb-sidebar__moves-text" role="status" aria-live="polite">
				<span className="lb-sidebar__moves-title">{title}</span>
				<span className="lb-sidebar__moves-detail">{detail}</span>
				{current && (
					<span className="lb-progress" aria-hidden="true">
						<span
							className="lb-progress__bar"
							style={{ width: `${Math.round(((done + 0.5) / Math.max(total, 1)) * 100)}%` }}
						/>
					</span>
				)}
			</span>
		</button>
	)
}
