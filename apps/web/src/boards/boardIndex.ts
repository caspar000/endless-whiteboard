import type { KvStore } from '../platform/PlatformAdapter'

/**
 * The board index: a small store of board metadata, deliberately separate from canvas content
 * (§4.4). That separation is what lets the index become the workspace/membership model under future
 * sync without touching board content, and it means listing boards never loads a single shape.
 */
export interface BoardMeta {
	id: string
	name: string
	createdAt: number
	updatedAt: number
	/** Pinned to the Favourites section of the home sidebar. */
	favorite?: boolean
	/** The board's chosen colour, `#rrggbb`. Absent means the gradient picked from its id (`boardTint`). */
	color?: string
	/** The board's chosen icon, by its name in `app/boardIcons.ts`. */
	icon?: string
	/**
	 * Where the board lives. Absent means this browser's IndexedDB, which is every board written before
	 * servers existed; `'server'` means the server vault, synced live (see `server/serverVault.ts`).
	 */
	vault?: 'server'
	/**
	 * A server board's standing with this account: in its vault (`member`, or absent), or shared with
	 * it from another vault to edit or only to view.
	 */
	role?: 'member' | 'edit' | 'view'
	/** The vault a shared board is from. */
	sharedBy?: string
	/**
	 * A server board's previews, by theme: when each was drawn, on the server's clock. That time is also
	 * the preview's version (`serverPreviewVersion`).
	 */
	previews?: Partial<Record<'light' | 'dark', number>>
	/** A server board made on this device that the server doesn't have yet (`serverBoards.ts`). */
	waiting?: true
	/** Why the server refused it. */
	uploadError?: string
}

/** A server board shared with this account from another vault: it can follow it, not rename or move it. */
export const isSharedWithMe = (board: Pick<BoardMeta, 'role'>): boolean => board.role === 'edit' || board.role === 'view'

const INDEX_KEY = 'boards'
const LAST_BACKUP_KEY = 'lastBackupAt'
const LAST_SERVER_BACKUP_KEY = 'lastServerBackupAt'
const DEMO_SEEDED_KEY = 'demoSeeded'

export function newBoardId(): string {
	return crypto.randomUUID()
}

function sortBoards(boards: BoardMeta[]): BoardMeta[] {
	return [...boards].sort((a, b) => b.updatedAt - a.updatedAt)
}

function isBoardMeta(value: unknown): value is BoardMeta {
	if (!value || typeof value !== 'object') return false
	const b = value as Partial<BoardMeta>
	// `favorite` is intentionally not required: entries written before it existed must still load.
	return (
		typeof b.id === 'string' &&
		typeof b.name === 'string' &&
		typeof b.createdAt === 'number' &&
		typeof b.updatedAt === 'number'
	)
}

export async function listBoards(kv: KvStore): Promise<BoardMeta[]> {
	const raw = await kv.get<unknown>(INDEX_KEY)
	if (!Array.isArray(raw)) return []
	// Defensive filter: the index survives app upgrades and hand-edited backups, so a malformed
	// entry must not take down the board list.
	return sortBoards(raw.filter(isBoardMeta))
}

/** Each store's last pending change to the index, so the next one starts from what it wrote. */
const pending = new WeakMap<KvStore, Promise<unknown>>()

/**
 * Every change to the index goes through here: read it, change it, write it back, one change at a
 * time. The index is one value, so two changes that both read before either writes lose the first
 * one's write. That is how a deleted board came back: deleting an open board unmounts its editor,
 * whose last "edited at" read the index before the delete and wrote it, deleted board and all, after.
 */
function updateBoards(kv: KvStore, change: (boards: BoardMeta[]) => BoardMeta[]): Promise<void> {
	const run = (pending.get(kv) ?? Promise.resolve()).then(async () => {
		await kv.set(INDEX_KEY, sortBoards(change(await listBoards(kv))))
	})
	// A failed change fails its own caller and does not stop the ones after it.
	pending.set(kv, run.catch(() => {}))
	return run
}

/** The name "New board" gives. */
export const UNTITLED_BOARD = 'Untitled board'

export async function createBoard(kv: KvStore, name = UNTITLED_BOARD): Promise<BoardMeta> {
	const now = Date.now()
	const board: BoardMeta = { id: newBoardId(), name, createdAt: now, updatedAt: now }
	await updateBoards(kv, (boards) => [...boards, board])
	return board
}

/** Adds a board that already has an id — used by backup import's restore-as-copy. */
export function addBoard(kv: KvStore, board: BoardMeta): Promise<void> {
	return updateBoards(kv, (boards) => [...boards.filter((b) => b.id !== board.id), board])
}

export function renameBoard(kv: KvStore, id: string, name: string): Promise<void> {
	return updateBoards(kv, (boards) => boards.map((b) => (b.id === id ? { ...b, name, updatedAt: Date.now() } : b)))
}

export function setBoardFavorite(kv: KvStore, id: string, favorite: boolean): Promise<void> {
	// Deliberately does not touch `updatedAt`: favouriting is not editing, and bumping it would
	// reshuffle the "recently edited" ordering the home screen relies on.
	return updateBoards(kv, (boards) => boards.map((b) => (b.id === id ? { ...b, favorite } : b)))
}

/** A board colour as stored: `#rrggbb`. The server checks the same. */
export const isBoardColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/** A change to a board's colour or icon; `null` clears one, a missing key leaves it alone. */
export interface BoardLookPatch {
	color?: string | null
	icon?: string | null
}

/** The board with `patch` applied: a cleared colour or icon is removed, not stored as `null`. */
export function withLook<T extends BoardMeta>(board: T, patch: BoardLookPatch): T {
	const next = { ...board }
	for (const key of ['color', 'icon'] as const) {
		const value = patch[key]
		if (value === null) delete next[key]
		else if (value !== undefined) next[key] = value
	}
	return next
}

export function setBoardLook(kv: KvStore, id: string, patch: BoardLookPatch): Promise<void> {
	// Leaves `updatedAt` alone, like a star: how a board looks in the list is not an edit to it.
	return updateBoards(kv, (boards) => boards.map((b) => (b.id === id ? withLook(b, patch) : b)))
}

export function touchBoard(kv: KvStore, id: string): Promise<void> {
	return updateBoards(kv, (boards) => boards.map((b) => (b.id === id ? { ...b, updatedAt: Date.now() } : b)))
}

/** Removes the index entry only. Canvas data and asset GC are the caller's job — see `deleteBoard`
 * in `boards/deleteBoard.ts`, which sequences all three. */
export function removeBoardFromIndex(kv: KvStore, id: string): Promise<void> {
	return updateBoards(kv, (boards) => boards.filter((b) => b.id !== id))
}

export async function getBoard(kv: KvStore, id: string): Promise<BoardMeta | undefined> {
	return (await listBoards(kv)).find((b) => b.id === id)
}

// --- backup bookkeeping (drives the "last backup N days ago" nag, §4.4) ---

export async function getLastBackupAt(kv: KvStore): Promise<number | null> {
	return (await kv.get<number>(LAST_BACKUP_KEY)) ?? null
}

export async function setLastBackupAt(kv: KvStore, at = Date.now()): Promise<void> {
	await kv.set(LAST_BACKUP_KEY, at)
}

/**
 * The server vault's backups are counted apart: exporting this device's boards says nothing about
 * whether the server's are saved anywhere but the server.
 */
export async function getLastServerBackupAt(kv: KvStore): Promise<number | null> {
	return (await kv.get<number>(LAST_SERVER_BACKUP_KEY)) ?? null
}

export async function setLastServerBackupAt(kv: KvStore, at = Date.now()): Promise<void> {
	await kv.set(LAST_SERVER_BACKUP_KEY, at)
}

export async function wasDemoSeeded(kv: KvStore): Promise<boolean> {
	return (await kv.get<boolean>(DEMO_SEEDED_KEY)) === true
}

export async function markDemoSeeded(kv: KvStore): Promise<void> {
	await kv.set(DEMO_SEEDED_KEY, true)
}
