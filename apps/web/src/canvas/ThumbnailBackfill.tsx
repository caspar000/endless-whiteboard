import {
	createTLStore,
	defaultBindingUtils,
	loadSnapshot,
	Tldraw,
	whenQuiet,
	type Editor,
	type TLStoreSnapshot,
} from '@lifeboard/canvas'
import { setBoardOf } from '@lifeboard/node-kit'
import { STORE_MIGRATIONS } from '@lifeboard/schema'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BoardMeta } from '../boards/boardIndex'
import { moveFor } from '../boards/moveQueue'
import { createLifeboardAssetStore } from '../persistence/assetStore'
import { takePendingRestore } from '../persistence/pendingRestore'
import { loadTheme } from '../app/useTheme'
import { areStoredThumbnailsCurrent, forgetUnthemedThumbnails, saveBoardThumbnail, THEMES } from '../persistence/thumbnails'
import { readBoardSnapshotResult } from '../persistence/tldrawLocalDb'
import { usePlatform } from '../platform/PlatformContext'
import type { PlatformAdapter } from '../platform/PlatformAdapter'
import { fetchServerAsset, readServerBoard, serverPreviewVersion } from '../server/serverVault'
import { buildBoardShapeUtils, buildStoreShapeUtils } from './boardShapeUtils'
import { canReadSnapshot } from './snapshotVersion'
import { CanvasBackground } from './CanvasBackground'
import { getShapeVisibility } from './relationVisibility'

/** What a board draws under its shapes and is part of its picture (a skill tree's hexagons). Constant: the canvas takes it as a prop. */
const UNDER = { Background: CanvasBackground }

/**
 * Draws previews for boards that have none, or one older than the board's last edit, in either theme,
 * so every card on the home screen has a current picture of its board without the board being opened
 * first: boards moved from another device, imported, made by an agent, or drawn before both themes were.
 *
 * One board at a time, in a hidden editor off screen that never takes focus: the board's own node
 * types, visibility rules and files, so the picture is what opening it would show. The preview is
 * saved like any other (persistence/thumbnails.ts), and a server board's goes on to the server for
 * every other device (app/App.tsx). A server board's preview drawn before its last edit, likely on
 * another device, is drawn again once that device has had time to (`LEAVE_TO_EDITOR_MS`). Each board is
 * tried once a session per change; an empty one keeps its placeholder.
 */
export function ThumbnailBackfill({ boards }: { boards: readonly BoardMeta[] }) {
	const platform = usePlatform()
	const [current, setCurrent] = useState<{ board: BoardMeta; snapshot: TLStoreSnapshot } | null>(null)
	const next = useCallback(() => setCurrent(null), [])

	useEffect(() => {
		void forgetUnthemedThumbnails(platform.kv)
	}, [platform])

	useEffect(() => {
		if (current) return
		let cancelled = false
		void (async () => {
			for (const board of boards) {
				// A moving board is between two homes; it gets its turn once it arrives.
				const attempt = `${board.id}:${board.updatedAt}`
				if (tried.has(attempt) || moveFor(board.id)) continue
				// A board counts as tried only once a pass still current has decided about it. The list
				// changes on every refresh and each change starts a new pass; one overtaken mid-board
				// leaves that board to the pass that overtook it.
				try {
					// The server has nothing of it to draw yet.
					if (board.waiting) continue
					const verdict = await shouldDraw(platform, board)
					if (cancelled) return
					// Not tried yet: a later pass looks again.
					if (verdict === 'later') continue
					const snapshot = verdict === 'draw' ? await readBoard(platform, board) : undefined
					if (cancelled) return
					tried.add(attempt)
					if (!snapshot || Object.keys(snapshot.store).length === 0) continue
					// From a newer version than this tab runs: its preview waits for that version.
					if (!canReadSnapshot(snapshot, buildStoreShapeUtils(buildBoardShapeUtils()))) continue
					// A whole editor mounts for it, off screen: when the user has stopped for a moment, not
					// under the click that opens a board.
					await whenQuiet(QUIET_BEFORE_MOUNT_MS)
					if (cancelled) return
					setCurrent({ board, snapshot })
					return
				} catch (error) {
					tried.add(attempt)
					console.warn(`Lifeboard: could not draw a preview of “${board.name}”`, error)
				}
			}
		})()
		return () => {
			cancelled = true
		}
	}, [boards, current, platform])

	if (!current) return null
	return (
		<OffscreenBoard
			key={current.board.id}
			board={current.board}
			snapshot={current.snapshot}
			onDone={next}
		/>
	)
}

/**
 * Boards already decided about, by the board's `updatedAt`, for the whole session: the home
 * screen unmounts whenever a board opens, and checking every board again on each return cost a request
 * per server board. A board that changes since gets a new key, and is looked at again.
 */
const tried = new Set<string>()

/**
 * How long a server board's out-of-date preview is left for the device that changed the board, which
 * draws it once the board is closed there. Until then the old picture is shown.
 */
const LEAVE_TO_EDITOR_MS = 5 * 60_000

/**
 * Whether to draw the board's previews now, `later`, or not at all (`no`, both themes' are current). A
 * server board's list entry says when its previews were drawn, so this asks nothing of the server.
 */
async function shouldDraw(platform: PlatformAdapter, board: BoardMeta): Promise<'draw' | 'later' | 'no'> {
	if (await areStoredThumbnailsCurrent(platform.kv, board)) return 'no'
	const recent = Date.now() - board.updatedAt < LEAVE_TO_EDITOR_MS
	const pictured = THEMES.every((theme) => serverPreviewVersion(board, theme) !== undefined)
	return board.vault === 'server' && recent && pictured ? 'later' : 'draw'
}

/** The board's records as they are stored: on the server, on disk, or still waiting as an import. */
async function readBoard(platform: PlatformAdapter, board: BoardMeta): Promise<TLStoreSnapshot | undefined> {
	if (board.vault === 'server') return (await readServerBoard(board.id)) as unknown as TLStoreSnapshot
	const result = await readBoardSnapshotResult(board.id)
	if (result.status === 'ok') return result.snapshot as unknown as TLStoreSnapshot
	return (await takePendingRestore(platform.kv, board.id)) as unknown as TLStoreSnapshot | undefined
}

/** Long enough for nodes that render after mount (markdown, tables, fonts) to settle before the picture. */
const SETTLE_MS = 600
/** How long the user must have done nothing before a board is mounted off screen for its preview. */
const QUIET_BEFORE_MOUNT_MS = 1_500
/** How long one board's drawing may take, waiting for the user included, before the next has its turn. */
const DRAW_TIMEOUT_MS = 60_000

function OffscreenBoard({
	board,
	snapshot,
	onDone,
}: {
	board: BoardMeta
	snapshot: TLStoreSnapshot
	onDone: () => void
}) {
	const platform = usePlatform()
	const shapeUtils = useMemo(buildBoardShapeUtils, [])
	const store = useMemo(() => {
		const store = createTLStore({
			shapeUtils: buildStoreShapeUtils(shapeUtils),
			bindingUtils: defaultBindingUtils,
			migrations: STORE_MIGRATIONS,
			assets: createLifeboardAssetStore(platform.blobs, fetchServerAsset),
		})
		loadSnapshot(store, snapshot)
		return store
	}, [platform, shapeUtils, snapshot])

	const finished = useRef(false)
	// Gives the drawing up when this editor goes away under it: timed out, or the home screen left.
	const giveUp = useMemo(() => new AbortController(), [])
	const draw = async (editor: Editor) => {
		await document.fonts.ready
		await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
		if (finished.current || giveUp.signal.aborted) return
		await saveBoardThumbnail(platform.kv, board.id, editor, { signal: giveUp.signal })
		if (finished.current || giveUp.signal.aborted) return
		finished.current = true
		onDone()
	}
	// The drawing's own timeout: a board that never settles must not hold up the rest. Long enough for
	// a drawing that waits while the user is busy on the home screen.
	useEffect(() => {
		const timer = setTimeout(() => {
			if (!finished.current) {
				finished.current = true
				onDone()
			}
		}, DRAW_TIMEOUT_MS)
		return () => {
			clearTimeout(timer)
			giveUp.abort()
		}
	}, [onDone, giveUp])

	return createPortal(
		<div className="lb-offscreen-board" aria-hidden="true">
			<Tldraw
				store={store}
				shapeUtils={shapeUtils}
				getShapeVisibility={getShapeVisibility}
				components={UNDER}
				hideUi
				autoFocus={false}
				onMount={(editor) => {
					// Its board, so cards that show a board's own things (DARK-14: feeds, rankings, stamps)
					// draw that board's. No hook hears it open: nothing may change a board drawn for a preview.
					setBoardOf(editor, board.id)
					// The app's theme, so the preview matches the cards around it. The canvas keeps its own
					// colour preference, shared by every editor, which only follows the app once a board has
					// been open (App tells mounted editors); until then it can be anything.
					editor.user.updateUserPreferences({ colorScheme: loadTheme() })
					editor.zoomToFit({ animation: { duration: 0 } })
					void draw(editor)
				}}
			/>
		</div>,
		document.body
	)
}
