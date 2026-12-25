import { clearSyncCache } from '@lifeboard/canvas-sync'
import type { KvStore } from '../platform/PlatformAdapter'
import { currentAccount, loadCurrentAccount } from '../server/accounts'
import {
	createServerBoard,
	deleteServerBoard,
	deleteUntouchedServerBoard,
	fetchServerBoards,
	forgetServerBoardList,
	hasEverHadServer,
	lastServerBoards,
	leaveServerBoard,
	rememberServerBoards,
	ServerError,
	updateServerBoard,
} from '../server/serverVault'
import { newBoardId, withLook, type BoardLookPatch, type BoardMeta } from './boardIndex'

/**
 * The server's boards as this device shows them: the server's list with this device's own changes laid
 * over it (docs/desktop-plan.md, phase 1). Making, renaming, starring, colouring or deleting a board is
 * written here first, shows at once, and goes to the server when it answers. A board made offline is
 * a server board from the start, waiting to be uploaded.
 *
 * Changes are kept in this device's store, one key per board, so they outlive a reload and two windows
 * can't write over each other's. Sending one twice does no harm: a board the server already has counts
 * as made, and one it no longer has counts as deleted.
 */
export interface BoardChange {
	id: string
	/** The vault it was made in. Another vault's changes are neither shown nor sent. */
	vaultId: string | null
	/** Counts the edits to this change, to tell whether it moved on while it was being sent. */
	rev: number
	/** Made on this device, and not on the server yet. */
	create?: { name: string; createdAt: number }
	patch: BoardPatch
	/** `ifUntouched` leaves the board if the server finds something was done to it. */
	remove?: 'delete' | 'ifUntouched' | 'leave'
	/** Why the server refused to make the board. */
	error?: string
}

export type BoardPatch = BoardLookPatch & { name?: string; favorite?: boolean }

export interface ServerBoards {
	/** `null` when this browser has never had a server. */
	boards: BoardMeta[] | null
	/** Whether the server answered the last time it was asked. */
	online: boolean
	/** This account's changes the server hasn't taken yet. */
	unsent: number
}

const PREFIX = 'boardChange:'
const keyOf = (id: string) => `${PREFIX}${id}`

let listed: BoardMeta[] | null = null
let online = false
let changes: ReadonlyMap<string, BoardChange> = new Map()
let state: ServerBoards = { boards: null, online: false, unsent: 0 }
const listeners = new Set<() => void>()

export const getServerBoards = (): ServerBoards => state

export function subscribeToServerBoards(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Whether this board was made here and the server doesn't have it yet. */
export function isWaitingBoard(id: string): boolean {
	const change = changes.get(id)
	return !!change?.create && !change.remove
}

const isMine = (change: BoardChange) => change.vaultId === null || change.vaultId === currentAccount.get()?.vault.id

function publish(): void {
	const mine = [...changes.values()].filter(isMine)
	state = { boards: listed && withChanges(listed, mine), online, unsent: mine.length }
	for (const listener of listeners) listener()
}

function withChanges(boards: readonly BoardMeta[], mine: readonly BoardChange[]): BoardMeta[] {
	const shown = new Map(boards.map((board) => [board.id, board]))
	for (const { id, create, patch, remove, error } of mine) {
		const board: BoardMeta | undefined =
			shown.get(id) ??
			(create && {
				id,
				name: create.name,
				createdAt: create.createdAt,
				updatedAt: create.createdAt,
				vault: 'server',
				waiting: true,
				...(error ? { uploadError: error } : {}),
			})
		if (remove || !board) {
			shown.delete(id)
			continue
		}
		const { name, favorite, ...look } = patch
		shown.set(id, {
			...withLook(board, look),
			...(name !== undefined ? { name } : {}),
			...(favorite !== undefined ? { favorite } : {}),
		})
	}
	return [...shown.values()]
}

/** One after another; a failure is its own caller's and doesn't stop the next. */
function queue() {
	let last: Promise<unknown> = Promise.resolve()
	return <T>(run: () => Promise<T>): Promise<T> => {
		const next = last.then(run)
		last = next.catch(() => {})
		return next
	}
}

/** Every read-then-write of a stored change. */
const inStore = queue()

/**
 * Everything that changes which boards the server has, and every reading of its list. A list asked for
 * before a board was made and read after it would otherwise take that board off the screen.
 */
export const inServerOrder = queue()

function setChange(id: string, change: BoardChange | null): void {
	const next = new Map(changes)
	if (change) next.set(id, change)
	else next.delete(id)
	changes = next
	publish()
}

function edit(kv: KvStore, id: string, next: (change: BoardChange) => BoardChange): Promise<void> {
	return inStore(async () => {
		const before = await kv.get<BoardChange>(keyOf(id))
		const change = next(before ?? { id, vaultId: currentAccount.get()?.vault.id ?? null, rev: 0, patch: {} })
		const stored = { ...change, rev: change.rev + 1 }
		await kv.set(keyOf(id), stored)
		setChange(id, stored)
	})
}

/** The changes as stored, another window's included. */
const readChanges = (kv: KvStore) =>
	inStore(async () => {
		const next = new Map<string, BoardChange>()
		for (const key of await kv.keys()) {
			if (!key.startsWith(PREFIX)) continue
			const change = await kv.get<BoardChange>(key)
			if (change) next.set(change.id, change)
		}
		changes = next
	})

let refreshing: Promise<void> | null = null

/** Reads the server's list, or the last one seen when it can't be reached, then sends what is waiting. */
export function refreshServerBoards(kv: KvStore): Promise<void> {
	refreshing ??= inServerOrder(async () => {
		refreshing = null
		let fresh: BoardMeta[] | null = null
		try {
			fresh = await fetchServerBoards()
		} catch (error) {
			// A server that answered and then failed: keep the boards we last saw rather than hide them.
			console.error('Lifeboard: could not read the server vault.', error)
		}
		const last = listed ?? (hasEverHadServer() ? await lastServerBoards(kv).catch(() => undefined) : undefined) ?? null
		if (fresh) {
			await rememberServerBoards(kv, fresh)
			await forgetGone(last ?? [], fresh)
		}
		await readChanges(kv)
		listed = fresh ?? last
		online = fresh !== null
		publish()
		if (!listed) return
		await loadCurrentAccount(kv, online)
		publish()
		if (online) await send(kv)
	})
	return refreshing
}

/**
 * Drops this device's copies of boards the server had and no longer has. Only those: a board the server
 * has never listed is one still waiting here.
 */
async function forgetGone(before: readonly BoardMeta[], now: readonly BoardMeta[]): Promise<void> {
	const kept = new Set(now.map((board) => board.id))
	for (const board of before) {
		if (kept.has(board.id)) continue
		await clearSyncCache(board.id).catch((error: unknown) => {
			console.error('Lifeboard: could not tidy the boards kept on this device.', error)
		})
	}
}

/** Sends this account's waiting changes, if the server is there. */
export const sendBoardChanges = (kv: KvStore) => inServerOrder(async () => (online ? send(kv) : undefined))

/** A refusal of the request itself, which asking again won't change. The rest are worth another try. */
const isFinal = (error: ServerError) => error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)

async function send(kv: KvStore): Promise<void> {
	for (const id of [...changes.values()].filter(isMine).map((change) => change.id)) {
		// Read again: another window may have sent it already.
		const change = await kv.get<BoardChange>(keyOf(id))
		if (!change) {
			setChange(id, null)
			continue
		}
		try {
			await settle(kv, change, await sendOne(change))
		} catch (error) {
			if (!(error instanceof ServerError)) {
				online = false
				publish()
				return
			}
			if (!isFinal(error)) continue
			if (change.create && !change.remove) {
				// The only copy there is: it stays, and says why.
				await edit(kv, id, (now) => ({ ...now, error: error.message }))
			} else {
				// The board is gone, or no longer this account's to change.
				console.warn(`Lifeboard: the server refused a change to a board (${error.message}).`)
				await settle(kv, change, undefined)
			}
		}
	}
}

/** The board as the server has it afterwards: `null` when it's gone, `undefined` when it didn't say. */
async function sendOne({ id, create, patch, remove }: BoardChange): Promise<BoardMeta | null | undefined> {
	if (remove) {
		try {
			if (remove === 'ifUntouched') return (await deleteUntouchedServerBoard(id)) ? null : undefined
			await (remove === 'leave' ? leaveServerBoard(id) : deleteServerBoard(id))
		} catch (error) {
			if (!(error instanceof ServerError && (error.status === 404 || error.status === 403))) throw error
		}
		return null
	}
	if (!create) return updateServerBoard(id, patch)
	const { color, icon, ...rest } = patch
	const values = { name: create.name, ...rest, ...(color ? { color } : {}), ...(icon ? { icon } : {}) }
	try {
		return await createServerBoard(values.name, id, { ...values, createdAt: create.createdAt, updatedAt: create.createdAt })
	} catch (error) {
		// Made already, by a request whose answer never arrived.
		if (error instanceof ServerError && error.status === 409) return updateServerBoard(id, values)
		throw error
	}
}

/** The server took `sent`: its answer goes into the list, and the change goes unless it has moved on since. */
async function settle(kv: KvStore, sent: BoardChange, board: BoardMeta | null | undefined): Promise<void> {
	if (board !== undefined) await setListed(kv, sent.id, board)
	await inStore(async () => {
		const now = await kv.get<BoardChange>(keyOf(sent.id))
		if (!now || now.rev === sent.rev) {
			await kv.delete(keyOf(sent.id))
			setChange(sent.id, null)
			return
		}
		const { create: _create, error: _error, ...rest } = now
		await kv.set(keyOf(sent.id), rest)
		setChange(sent.id, rest)
	})
}

async function setListed(kv: KvStore, id: string, board: BoardMeta | null): Promise<void> {
	listed = [...(listed ?? []).filter((other) => other.id !== id), ...(board ? [board] : [])]
	await rememberServerBoards(kv, listed)
}

/** A board that reached the server another way (boards/moveBoard.ts). Called within `inServerOrder`. */
export async function noteServerBoard(kv: KvStore, board: BoardMeta): Promise<void> {
	await setListed(kv, board.id, board)
	publish()
}

/** How long a new board waits for the server before it opens as one waiting to be uploaded. */
const CREATE_WAIT_MS = 5_000

/** A new board, on the server if it answers in a moment, and otherwise waiting here until it does. */
export async function makeServerBoard(kv: KvStore, name: string): Promise<BoardMeta> {
	const id = newBoardId()
	const createdAt = Date.now()
	await edit(kv, id, (change) => ({ ...change, create: { name, createdAt } }))
	if (online) {
		await Promise.race([sendBoardChanges(kv), new Promise((resolve) => setTimeout(resolve, CREATE_WAIT_MS))])
	}
	const made = state.boards?.find((board) => board.id === id)
	return made ?? { id, name, createdAt, updatedAt: createdAt, vault: 'server' }
}

export async function changeServerBoard(kv: KvStore, id: string, patch: BoardPatch): Promise<void> {
	await edit(kv, id, (change) => ({ ...change, patch: { ...change.patch, ...patch } }))
	void sendBoardChanges(kv)
}

/** Takes the board off this device now, and off the server when it answers. */
export async function removeServerBoard(kv: KvStore, id: string, how: NonNullable<BoardChange['remove']>): Promise<void> {
	await edit(kv, id, (change) => ({ ...change, remove: how }))
	await clearSyncCache(id).catch(() => {})
	void sendBoardChanges(kv)
}

/**
 * Deletes a board the server has, if it finds nothing was ever done to it. Resolves whether it went, and
 * throws when the server can't be asked.
 */
export const removeUntouchedBoard = (kv: KvStore, id: string): Promise<boolean> =>
	inServerOrder(async () => {
		const deleted = await deleteUntouchedServerBoard(id)
		if (deleted) {
			await setListed(kv, id, null)
			publish()
		}
		return deleted
	})

/** Logging out: this account's list and changes go. Another vault's stay for whoever they belong to. */
export async function forgetServerBoards(kv: KvStore): Promise<void> {
	for (const change of [...changes.values()].filter(isMine)) await kv.delete(keyOf(change.id))
	await forgetServerBoardList(kv)
}

/** The boards this account has changes to that the server hasn't taken. */
export const unsentBoardChanges = (): string[] => [...changes.values()].filter(isMine).map((change) => change.id)

/** Boards another account left waiting on this device. */
export const othersWaitingBoards = (): string[] => [...changes.values()].filter((change) => !isMine(change)).map((change) => change.id)
