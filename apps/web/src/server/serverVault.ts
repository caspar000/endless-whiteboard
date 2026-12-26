import { clearSyncCache } from '@lifeboard/canvas-sync'
import type { ExtensionStore } from '@lifeboard/node-kit'
import type { BoardMeta } from '../boards/boardIndex'
import type { ResolvedTheme } from '../app/useTheme'
import type { KvStore } from '../platform/PlatformAdapter'

/**
 * The server vault, as the app sees it: the board index over REST, each board's content over its own
 * sync socket. Same origin always — in production the server serves the app, and in development
 * `vite dev` proxies `/api` to it (`LIFEBOARD_SERVER_URL`, see vite.config.ts).
 *
 * Without a server (`pnpm dev` alone, or a build opened from disk) every call here reports "no server"
 * and the app is the local-only app it always was.
 */

const SEEN_KEY = 'lifeboard:serverSeen'

/** Whether the server answered in this session; vault settings are only pushed while it does. */
let available = false

/** Whether the server answered this session: a picture taken now can be sent to it. */
export const isServerAvailable = (): boolean => available

/**
 * Whether this browser has ever had a server vault. Remembered rather than checked live, because the
 * question is asked by local asset GC (`boards/deleteBoard.ts`): server boards keep their images in
 * this browser's blob store until assets sync, and an offline session must not sweep them.
 */
export function hasEverHadServer(): boolean {
	try {
		return localStorage.getItem(SEEN_KEY) === '1'
	} catch {
		// Can't tell, so assume the worst: skipping a sweep costs disk, a wrong sweep costs photos.
		return true
	}
}

function markServerSeen(): void {
	try {
		localStorage.setItem(SEEN_KEY, '1')
	} catch {
		// Private-mode Safari; `hasEverHadServer` already answers true when storage throws.
	}
}

/** The server answered, with a refusal. A request that never got an answer throws what `fetch` threw. */
export class ServerError extends Error {
	readonly status: number

	constructor(status: number, message: string) {
		super(message)
		this.name = 'ServerError'
		this.status = status
	}
}

/** A request to the server's API, for the other server modules (`accounts.ts`). Throws on failure. */
export const serverApi = (path: string, init?: RequestInit) => api(path, init)

/** `accept`: statuses that are an answer rather than a failure, handed back to the caller. */
async function api(path: string, init?: RequestInit, accept: readonly number[] = []): Promise<Response> {
	const response = await fetch(`/api${path}`, {
		...init,
		headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...init?.headers },
		cache: 'no-store',
	})
	if (response.status === 401) {
		// The session ran out while the service worker kept serving the app from its cache. The login
		// page sends us back here.
		window.location.assign(`/login?next=${encodeURIComponent(location.pathname + location.hash)}`)
		throw new ServerError(401, 'Not logged in.')
	}
	if (!response.ok && !accept.includes(response.status)) {
		const body = (await response.json().catch(() => null)) as { error?: string; choosePassword?: boolean } | null
		if (body?.choosePassword) {
			// Someone else set this account's password: the server wants a new one before anything else.
			// A 401 to callers: it refuses the session, not what was asked.
			window.location.assign(`/password?next=${encodeURIComponent(location.pathname + location.hash)}`)
			throw new ServerError(401, body.error ?? 'Choose a new password first.')
		}
		throw new ServerError(response.status, body?.error ?? `The server answered ${response.status}.`)
	}
	return response
}

interface ServerBoard {
	id: string
	name: string
	createdAt: number
	updatedAt: number
	favorite: boolean
	color?: string
	icon?: string
	/** In this account's vault, or shared with it from another to edit or to view. */
	role: 'member' | 'edit' | 'view'
	/** The vault a shared board is from. */
	sharedBy?: string
	previews?: Partial<Record<ResolvedTheme, number>>
}

const toMeta = (board: ServerBoard): BoardMeta => ({ ...board, vault: 'server' })

/** How long the server has to answer a small request before it counts as out of reach. */
const ANSWER_MS = 15_000

/** The server's board list as last seen, for opening its boards offline (docs/fork-parity.md S5). */
const LIST_KEY = 'serverBoards'

/** Forgets that list: logging out. */
export const forgetServerBoardList = (kv: KvStore) => kv.delete(LIST_KEY)

/** The board list as this device last saw it, or `undefined` if it never has. */
export const lastServerBoards = (kv: KvStore) => kv.get<BoardMeta[]>(LIST_KEY)

export const rememberServerBoards = (kv: KvStore, boards: readonly BoardMeta[]) => kv.set(LIST_KEY, boards)

/**
 * The server's boards, or `null` when it can't be reached or there is none. A server that answers and
 * then fails throws instead, an error worth showing.
 */
export async function fetchServerBoards(): Promise<BoardMeta[] | null> {
	let status: Response
	try {
		status = await fetch('/api/status', { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) })
	} catch {
		available = false
		return null
	}
	const body = status.ok ? ((await status.json().catch(() => null)) as { ok?: boolean } | null) : null
	available = body?.ok === true
	if (!available) return null
	markServerSeen()
	return ((await (await api('/boards', { signal: AbortSignal.timeout(ANSWER_MS) })).json()) as ServerBoard[]).map(toMeta)
}

/**
 * A new server board — empty, or (moving from this device) with its id, star, content and dates, so it
 * keeps its place in the list.
 */
export async function createServerBoard(
	name: string,
	id?: string,
	moved?: { snapshot?: unknown; favorite?: boolean; createdAt: number; updatedAt: number; color?: string; icon?: string }
): Promise<BoardMeta> {
	const response = await api('/boards', {
		method: 'POST',
		body: JSON.stringify({ name, ...(id ? { id } : {}), ...moved }),
		// A board with its content can take a while on a slow line; an empty one can't.
		...(moved?.snapshot ? {} : { signal: AbortSignal.timeout(ANSWER_MS) }),
	})
	return toMeta((await response.json()) as ServerBoard)
}

/** A server board's content as it is now, in the shape local boards and backups use. */
export async function readServerBoard(id: string): Promise<{ store: Record<string, unknown>; schema: unknown }> {
	return (await api(`/boards/${id}/snapshot`)).json() as Promise<{ store: Record<string, unknown>; schema: unknown }>
}

export async function updateServerBoard(
	id: string,
	patch: { name?: string; favorite?: boolean; color?: string | null; icon?: string | null }
): Promise<BoardMeta> {
	const response = await api(`/boards/${id}`, { method: 'PATCH', body: JSON.stringify(patch), signal: AbortSignal.timeout(ANSWER_MS) })
	return toMeta((await response.json()) as ServerBoard)
}

export async function deleteServerBoard(id: string): Promise<void> {
	await api(`/boards/${id}`, { method: 'DELETE', signal: AbortSignal.timeout(ANSWER_MS) })
}

/** Takes a board shared with this account off its list. */
export async function leaveServerBoard(id: string): Promise<void> {
	await api(`/boards/${encodeURIComponent(id)}/access/me`, { method: 'DELETE', signal: AbortSignal.timeout(ANSWER_MS) })
}

/**
 * Deletes a board left untouched (DARK-12), if the server finds it still is: as "New board" made it, and
 * with nothing on it from any device. Resolves whether it went.
 */
export async function deleteUntouchedServerBoard(id: string): Promise<boolean> {
	const response = await api(`/boards/${id}?ifUntouched=1`, { method: 'DELETE', signal: AbortSignal.timeout(ANSWER_MS) }, [409])
	if (response.status === 409) return false
	await clearSyncCache(id).catch(() => {})
	return true
}

/** The board as the server has it now, or `undefined` when it has none. Throws when it can't be asked. */
export async function getServerBoard(id: string): Promise<BoardMeta | undefined> {
	const board = ((await (await api('/boards')).json()) as ServerBoard[]).find((b) => b.id === id)
	return board && toMeta(board)
}

/** A server board's current preview in one theme, as whichever device last drew one sent it; `null` if none has. */
export async function fetchServerThumbnail(id: string, theme: ResolvedTheme): Promise<Blob | null> {
	try {
		const response = await fetch(`/api/boards/${id}/thumbnail/${theme}`, { cache: 'no-store' })
		return response.ok ? await response.blob() : null
	} catch {
		return null
	}
}

/**
 * Versions of previews this browser sent, newer than the board list it last fetched: the card asks for
 * the new picture straight away rather than at the next refresh of the list.
 */
const sentPreviews = new Map<string, number>()

/**
 * Which version of a server board's preview is current, by when it was drawn on the server's clock
 * (compare with the board's `updatedAt`); `undefined` if it has none in that theme.
 */
export function serverPreviewVersion(board: BoardMeta, theme: ResolvedTheme): number | undefined {
	const listed = board.previews?.[theme]
	const sent = sentPreviews.get(`${theme}:${board.id}`)
	return listed === undefined || (sent ?? 0) > listed ? sent : listed
}

/**
 * Where a version of a preview is. The server lets the browser keep it for good, since a new drawing is
 * a new version, so an unchanged preview shows without a request, online or offline.
 */
export const serverThumbnailUrl = (id: string, theme: ResolvedTheme, version: number) =>
	`/api/boards/${id}/thumbnail/${theme}?v=${version}`

/**
 * Sends a server board's preview, so every device shows it, and returns its new version. Best effort: a
 * preview is decoration, so a failure returns `null` rather than throwing.
 */
export async function uploadServerThumbnail(id: string, theme: ResolvedTheme, blob: Blob): Promise<number | null> {
	if (blob.type !== 'image/webp') return null
	try {
		const response = await fetch(`/api/boards/${id}/thumbnail/${theme}`, {
			method: 'PUT',
			headers: { 'content-type': 'image/webp' },
			body: blob,
		})
		if (!response.ok) return null
		const { drawnAt } = (await response.json()) as { drawnAt: number }
		sentPreviews.set(`${theme}:${id}`, drawnAt)
		return drawnAt
	} catch {
		return null
	}
}

/** Settings that follow the vault rather than the device. See `app/vaultSettings.ts`. */
export type VaultSettingKey =
	| 'savedQueries'
	| 'disabledExtensions'
	| 'cardLayouts'
	| 'skillIndex'
	| 'skillTracks'
	| 'skillTrees'
	| 'syllabusItems'
	| 'syllabusTracks'
	| 'syllabusEvidence'
	| 'syllabusTreePlans'
	| 'feedSources'
	| 'feedCategories'
	| 'feedWatched'
	| 'rankings'
	| 'backlogs'
	| 'lists'
	| 'randomizerStamped'
	| 'dailySetup'
	| 'dailyPages'
	| 'dailyWeeks'
	| 'dailyMonths'
	| 'journalLayouts'
	| 'journalSheets'
	| 'journalQuests'
	| 'journalErrands'
	| ExtensionStore['key']

export async function getVaultSettings(): Promise<Partial<Record<VaultSettingKey, unknown>>> {
	return (await (await api('/vault/settings')).json()) as Partial<Record<VaultSettingKey, unknown>>
}

/**
 * Fire and forget: the local copy is already saved, so a failed push costs only the other devices.
 * Resolves to whether the server took it, for a caller that keeps unsent edits to send again
 * (`feeds.ts`); without a server, `false`. Never rejects.
 */
export function pushVaultSetting(key: VaultSettingKey, value: unknown): Promise<boolean> {
	if (!available) return Promise.resolve(false)
	return api(`/vault/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) }).then(
		() => true,
		(error) => {
			console.error(`Lifeboard: could not save ${key} to the server.`, error)
			return false
		}
	)
}

/**
 * Some entries of a setting kept by id changed (`syllabusItems` and the like): sends just those, so a
 * tick on a syllabus of thousands of items is one entry, not the whole of it. Like `pushVaultSetting`,
 * resolves to whether the server took it and never rejects.
 */
export function patchVaultSetting(key: VaultSettingKey, change: { set: Record<string, unknown>; delete: string[] }): Promise<boolean> {
	if (!available) return Promise.resolve(false)
	return api(`/vault/settings/${key}`, { method: 'PATCH', body: JSON.stringify(change) }).then(
		() => true,
		(error) => {
			console.error(`Lifeboard: could not save ${key} to the server.`, error)
			return false
		}
	)
}

const downloads = new Map<string, Promise<Blob | null>>()

/**
 * Retries a 404 a few times: the record pointing at a blob reaches other devices through the sync
 * room before the device that added it has finished uploading the bytes.
 */
async function download(hash: string): Promise<Blob | null> {
	for (const wait of [0, 1000, 2000, 4000]) {
		if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
		try {
			const response = await fetch(`/api/assets/${hash}`)
			if (response.ok) return await response.blob()
			if (response.status !== 404) return null
		} catch {
			return null
		}
	}
	return null
}

/**
 * A blob this browser doesn't have, from the server vault — or `null` without a server, or if it lacks
 * it too. One request per hash however many shapes ask at once.
 */
export function fetchServerAsset(hash: string): Promise<Blob | null> {
	if (!available) return Promise.resolve(null)
	let pending = downloads.get(hash)
	if (!pending) {
		pending = download(hash).finally(() => downloads.delete(hash))
		downloads.set(hash, pending)
	}
	return pending
}

/** What a link card shows, as the server read it from the page (`apps/server/src/linkPreview.ts`). */
export interface ServerLinkPreview {
	title: string
	description: string
	siteName: string
	image: string
	favicon: string
}

/**
 * The page's name, picture and icon, read by the server: a browser can't read another site's page.
 * `null` without a server, or when the page couldn't be read — the card then goes by its domain.
 */
export async function fetchLinkPreview(url: string): Promise<ServerLinkPreview | null> {
	if (!available) return null
	try {
		const response = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`, { cache: 'no-store' })
		if (!response.ok) return null
		const body = (await response.json()) as Partial<ServerLinkPreview> | null
		const text = (value: unknown) => (typeof value === 'string' ? value : '')
		return {
			title: text(body?.title),
			description: text(body?.description),
			siteName: text(body?.siteName),
			image: text(body?.image),
			favicon: text(body?.favicon),
		}
	} catch {
		return null
	}
}

/** A picture on the web, fetched by the server for the board to keep. `null` as above. */
export async function fetchLinkPreviewImage(url: string): Promise<Blob | null> {
	if (!available || !url) return null
	try {
		const response = await fetch(`/api/link-preview/image?url=${encodeURIComponent(url)}`)
		if (!response.ok) return null
		const blob = await response.blob()
		return blob.size > 0 ? blob : null
	} catch {
		return null
	}
}

/** Of these hashes, the ones the server has no file for. */
export async function missingServerAssets(hashes: string[]): Promise<string[]> {
	const response = await api('/assets/missing', { method: 'POST', body: JSON.stringify({ hashes }) })
	return ((await response.json()) as { missing: string[] }).missing
}

/**
 * Sends a file. `false` when the server refuses it because its bytes don't hash to the name it is
 * stored under: a damaged file, which no device could load by that name anyway.
 */
export async function uploadServerAsset(hash: string, blob: Blob): Promise<boolean> {
	try {
		await api(`/assets/${hash}`, { method: 'PUT', body: blob, headers: { 'content-type': 'application/octet-stream' } })
		return true
	} catch (error) {
		if (error instanceof Error && /do not match/.test(error.message)) return false
		throw error
	}
}

/**
 * Starts the download of every board in this account's vault and the files they use, in the app's own
 * backup format (importable as copies).
 *
 * A download the browser runs itself, not a fetch: a vault with its pictures and books is hundreds of
 * megabytes, which a fetch would hold in the page, with no progress, until the last byte, and lose to
 * a reload. The browser's own shows progress, writes to disk as it goes, and outlives the page.
 *
 * The session is checked first, so an expired one goes to the login page rather than downloading an
 * error as the backup.
 */
export async function startServerBackupDownload(): Promise<void> {
	await api('/me')
	const anchor = document.createElement('a')
	anchor.href = '/api/export'
	anchor.download = ''
	anchor.rel = 'noopener'
	document.body.append(anchor)
	anchor.click()
	anchor.remove()
}

export function syncUri(boardId: string): string {
	const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
	return `${scheme}://${location.host}/api/sync/${boardId}`
}
