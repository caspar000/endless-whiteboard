import { atom, getUserPreferences, setUserPreferences } from '@lifeboard/canvas'
import { clearSyncCache, listSyncCacheRooms } from '@lifeboard/canvas-sync'
import { forgetFeeds } from '../app/feeds'
import { forgetCollections } from '../app/collections'
import { forgetJournal } from '../app/journal'
import { forgetExtensionStores } from '../app/extensionStores'
import type { KvStore } from '../platform/PlatformAdapter'
import { forgetServerBoardList, serverApi } from './serverVault'

/**
 * The account side of the server vault (apps/server/src/accounts.ts): who is logged in, their vault and
 * its members (owners manage them), the invites they've made, and the links a board is shared through.
 */

export interface Me {
	id: string
	username: string
	displayName: string
	isAdmin: boolean
	vaultRole: VaultRole
	vault: { id: string; name: string }
}

export type VaultRole = 'owner' | 'member'

export interface Person {
	id: string
	username: string
	displayName: string
}

/** Someone in your vault, and whether they own it. */
export interface Member extends Person {
	role: VaultRole
}

export interface Invite {
	token: string
	kind: 'join' | 'new-vault'
	createdAt: number
	expiresAt: number
}

export type ShareRole = 'view' | 'edit'

export interface ShareLink {
	id: string
	token: string
	role: ShareRole
	createdAt: number
}

export interface SharedPerson extends Person {
	role: ShareRole
	addedAt: number
}

const json = async <T>(response: Response) => (await response.json()) as T
const body = (value: unknown): RequestInit => ({ body: JSON.stringify(value) })

export const getMe = async () => json<Me>(await serverApi('/me'))

const ME_KEY = 'me'

/**
 * Who is logged in to the server, for what this device writes and shows as theirs: comments, cursors,
 * "edited by" (phase 5). Remembered, so a board opened offline still knows; `null` without a server.
 */
export const currentAccount = atom<Me | null>('lifeboard:current-account', null)

/** Reads it from the server when it answers, and from this device when it doesn't. */
export async function loadCurrentAccount(kv: KvStore, online: boolean): Promise<void> {
	if (online) {
		try {
			const me = await getMe()
			setAccount(me)
			await kv.set(ME_KEY, me)
			return
		} catch {
			// Fall back to the one remembered.
		}
	}
	setAccount((await kv.get<Me>(ME_KEY).catch(() => undefined)) ?? null)
}

/**
 * The editor's own user is the account, so its other tabs and devices on a board aren't drawn as
 * someone else's cursor (the editor leaves out presences with its own user id).
 */
function setAccount(me: Me | null): void {
	currentAccount.set(me)
	const id = me ? `user:${me.id}` : null
	const prefs = getUserPreferences()
	if (me && id && (prefs.id !== id || prefs.name !== me.displayName)) {
		setUserPreferences({ ...prefs, id, name: me.displayName })
	}
}

export const updateMe = async (patch: { username?: string; displayName?: string }) =>
	json<Person>(await serverApi('/me', { method: 'PATCH', ...body(patch) }))

export async function changePassword(current: string, next: string): Promise<void> {
	await serverApi('/me/password', { method: 'POST', ...body({ current, next }) })
}

export const getVault = async () => json<{ id: string; name: string; members: Member[] }>(await serverApi('/vault'))

/** An owner makes an account in their vault; its first login asks for a password of its own. */
export const createMember = async (member: { username: string; displayName: string; password: string }) =>
	json<Member>(await serverApi('/vault/members', { method: 'POST', ...body(member) }))

export async function setMemberRole(id: string, role: VaultRole): Promise<void> {
	await serverApi(`/vault/members/${encodeURIComponent(id)}`, { method: 'PATCH', ...body({ role }) })
}

/** Removing someone from the vault deletes their account. */
export async function removeMember(id: string): Promise<void> {
	await serverApi(`/vault/members/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function renameVault(name: string): Promise<void> {
	await serverApi('/vault', { method: 'PATCH', ...body({ name }) })
}

export const listInvites = async () => json<Invite[]>(await serverApi('/invites'))

export const createInvite = async (kind: Invite['kind']) =>
	json<Invite>(await serverApi('/invites', { method: 'POST', ...body({ kind }) }))

export async function withdrawInvite(token: string): Promise<void> {
	await serverApi(`/invites/${encodeURIComponent(token)}`, { method: 'DELETE' })
}

/* ------------------------------------------------------------------- Settings → Server (admins) */

export interface AdminAccount extends Person {
	vaultId: string
	role: VaultRole
	isAdmin: boolean
	createdAt: number
}

export interface AdminVault {
	id: string
	name: string
	members: number
	boards: number
}

export const adminAccounts = async () => json<AdminAccount[]>(await serverApi('/admin/accounts'))
export const adminVaults = async () => json<AdminVault[]>(await serverApi('/admin/vaults'))

/** In an existing vault (`vaultId`) or a new one (`newVault`, its name). */
export const adminCreateAccount = async (account: {
	username: string
	displayName: string
	password: string
	role: VaultRole
	isAdmin: boolean
	vaultId?: string
	newVault?: string
}) => json<AdminAccount>(await serverApi('/admin/accounts', { method: 'POST', ...body(account) }))

/** A `password` logs them out, and they replace it at their next login. */
export async function adminUpdateAccount(
	id: string,
	patch: { username?: string; displayName?: string; role?: VaultRole; isAdmin?: boolean; password?: string }
): Promise<void> {
	await serverApi(`/admin/accounts/${encodeURIComponent(id)}`, { method: 'PATCH', ...body(patch) })
}

/** `newOwner` when they're the last owner of a vault others are in; `deleteVault` when they're its last person. */
export async function adminDeleteAccount(id: string, options: { newOwner?: string; deleteVault?: boolean } = {}): Promise<void> {
	const query = new URLSearchParams({
		...(options.newOwner ? { newOwner: options.newOwner } : {}),
		...(options.deleteVault ? { deleteVault: '1' } : {}),
	}).toString()
	await serverApi(`/admin/accounts/${encodeURIComponent(id)}${query ? `?${query}` : ''}`, { method: 'DELETE' })
}

export async function adminRenameVault(id: string, name: string): Promise<void> {
	await serverApi(`/admin/vaults/${encodeURIComponent(id)}`, { method: 'PATCH', ...body({ name }) })
}

/** The vault, its boards, and every account in it. */
export async function adminDeleteVault(id: string): Promise<void> {
	await serverApi(`/admin/vaults/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export const inviteUrl = (token: string) => `${location.origin}/invite/${token}`
export const shareUrl = (token: string) => `${location.origin}/share/${token}`

export const getShares = async (boardId: string) =>
	json<{ links: ShareLink[]; people: SharedPerson[] }>(await serverApi(`/boards/${encodeURIComponent(boardId)}/shares`))

export const createShare = async (boardId: string, role: ShareRole) =>
	json<ShareLink>(await serverApi(`/boards/${encodeURIComponent(boardId)}/shares`, { method: 'POST', ...body({ role }) }))

export async function revokeShare(shareId: string): Promise<void> {
	await serverApi(`/shares/${encodeURIComponent(shareId)}`, { method: 'DELETE' })
}

/** Takes someone off a shared board; `'me'` leaves a board shared with you. */
export async function removeBoardAccess(boardId: string, userId: string | 'me'): Promise<void> {
	await serverApi(`/boards/${encodeURIComponent(boardId)}/access/${encodeURIComponent(userId)}`, { method: 'DELETE' })
	if (userId === 'me') await clearSyncCache(boardId).catch(() => {})
}

/**
 * Logs out, and leaves nothing of the account's boards on this device: the copies kept for offline
 * use, the remembered board list, the feeds' sources and categories, the rankings and backlogs, and the daily pages.
 * The next person to use this browser starts clean.
 */
export async function logOut(kv: KvStore): Promise<void> {
	try {
		forgetFeeds()
		forgetCollections()
		forgetJournal()
		forgetExtensionStores()
		for (const room of await listSyncCacheRooms()) await clearSyncCache(room)
		await forgetServerBoardList(kv)
		await kv.delete(ME_KEY)
	} finally {
		await fetch('/logout', { method: 'POST' }).catch(() => {})
		location.assign('/login')
	}
}
