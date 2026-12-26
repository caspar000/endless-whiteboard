import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { MAX_DISPLAY_NAME, USERNAME, type Accounts, type BoardRole, type ShareRole, type User, type VaultRole } from './accounts.ts'
import { isAssetHash, type AssetFiles } from './assets.ts'
import { MIN_PASSWORD, startSession } from './auth.ts'
import { boardWriteRule, presenceIdentity } from './boardWrites.ts'
import { deadLinkPage } from './loginPage.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { exportVault } from './exportZip.ts'
import type { Rooms } from './rooms.ts'
import { THEMES, type Theme, type Thumbnails } from './thumbnails.ts'
import type { ServerBoard, Vault } from './vault.ts'

/** Board ids become file names, so only what a UUID can contain. */
const BOARD_ID = /^[A-Za-z0-9-]{1,64}$/
const MAX_NAME = 200
/**
 * The largest file a board can hold here. Above the app's own limit for most files dropped on a board
 * (`MAX_IMPORT_BYTES`, 64 MB), because books run past 100 MB: a dropped book may be this large
 * (`bookFileImport.maxBytes`), and so are a Freeform board's books (apps/freeform-import).
 */
const MAX_ASSET_BYTES = 200 * 1024 * 1024
/** A board's records without its files; the largest real board is well under this. */
const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024
/** A card's preview: 600 px on its long edge, as WebP. Far under this. */
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024
/**
 * The largest vault setting sent whole. Fastify's default (1 MiB) is below a big syllabus: /mu/core
 * with the /mu/ Essential Charts is about 6 MB of items. Changes to it go by PATCH, a few entries at a
 * time; only the first save after an import, or a vault seeded from a device, sends it all.
 */
const MAX_SETTING_BYTES = 32 * 1024 * 1024
/** Enough for every asset on a large board in one question. */
const MAX_HASHES_PER_QUERY = 5000

/** The name the app's "New board" gives. */
const UNTITLED_BOARD = 'Untitled board'
/** The records that are a board's content, whoever made them: the app keeps the same list. */
const CONTENT = new Set(['shape', 'binding', 'asset', 'comment-thread', 'comment', 'comment-reaction'])

const isTheme = (value: string): value is Theme => (THEMES as readonly string[]).includes(value)

const isName = (value: unknown): value is string =>
	typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_NAME

/** A board's colour: `#rrggbb`. */
const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
/** A board's icon: a name in the app's catalogue, which the server does not keep a copy of. */
const isIcon = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value)

const isSnapshot = (value: unknown): value is { store: Record<string, unknown>; schema: unknown } =>
	!!value &&
	typeof value === 'object' &&
	!!(value as { store?: unknown }).store &&
	typeof (value as { store?: unknown }).store === 'object' &&
	!!(value as { schema?: unknown }).schema

/** A board's own date, kept when it moves here: a time in the past, give or take a clock's drift. */
const isPastTime = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < Date.now() + 24 * 60 * 60 * 1000

const isStringArray = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === 'string')

/**
 * The settings that follow the vault rather than the device, and what each must look like. Anything
 * else is refused: the client applies these straight into its registries.
 */
/** An object of entries that each name themselves by a string `key`: the outline every keyed setting has. */
function keyedBy(value: unknown, key: string): boolean {
	return (
		!!value &&
		typeof value === 'object' &&
		!Array.isArray(value) &&
		Object.values(value).every((entry) => !!entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>)[key] === 'string')
	)
}

/**
 * The settings stored as entries keyed by id, each entry naming its id in this field: these can be
 * changed a few entries at a time (PATCH), as well as sent whole.
 */
const KEYED_SETTINGS: Record<string, string> = {
	syllabusItems: 'itemId',
	syllabusTracks: 'trackId',
	syllabusEvidence: 'itemId',
	syllabusTreePlans: 'treeId',
	feedSources: 'sourceId',
	feedCategories: 'categoryId',
	feedWatched: 'itemId',
	rankings: 'rankingId',
	backlogs: 'backlogId',
	lists: 'listId',
	randomizerStamped: 'key',
	dailyPages: 'date',
	dailyWeeks: 'week',
	dailyMonths: 'month',
	journalSheets: 'sheet',
	journalQuests: 'questId',
	journalErrands: 'errandId',
	skillTrees: 'treeId',
}

/**
 * The records an extension names in its manifest (`Extension.stores`), whichever extension it is:
 * `ext.practice.log`. Every record is keyed by its `id`, so no list of them is needed here.
 */
const EXTENSION_STORE = /^ext\.[a-z0-9-]+\.[a-z0-9-]+$/

/** The field a keyed setting's entries name themselves by, or undefined for one that isn't kept so. */
const keyFieldOf = (key: string): string | undefined =>
	EXTENSION_STORE.test(key) ? 'id' : Object.hasOwn(KEYED_SETTINGS, key) ? KEYED_SETTINGS[key] : undefined

/** What a setting's value must look like, or undefined for a key the vault doesn't keep. */
const validatorOf = (key: string): ((value: unknown) => boolean) | undefined =>
	// `hasOwn`, or `constructor` and friends would arrive from the prototype as validators.
	EXTENSION_STORE.test(key) ? (value) => keyedBy(value, 'id') : Object.hasOwn(VAULT_SETTINGS, key) ? VAULT_SETTINGS[key] : undefined

const VAULT_SETTINGS: Record<string, (value: unknown) => boolean> = {
	disabledExtensions: isStringArray,
	savedQueries: (value) =>
		Array.isArray(value) &&
		value.every(
			(q) => q && typeof q === 'object' && typeof q.name === 'string' && typeof q.body === 'string'
		),
	// Saved card layouts. Only the outline is checked here; the client parses each layout on the way in
	// and drops what it can't read.
	cardLayouts: (value) =>
		Array.isArray(value) &&
		value.every(
			(entry) =>
				entry &&
				typeof entry === 'object' &&
				typeof entry.name === 'string' &&
				entry.layout &&
				typeof entry.layout === 'object' &&
				Array.isArray(entry.layout.rows)
		),
	// The syllabus index (docs/skill-tree-plan.md): entries keyed by item id. Only the outline is
	// checked; the client parses each entry and drops what it can't read.
	skillIndex: (value) =>
		!!value &&
		typeof value === 'object' &&
		!Array.isArray(value) &&
		Object.values(value).every(
			(entry) => !!entry && typeof entry === 'object' && typeof (entry as { itemId?: unknown }).itemId === 'string'
		),
	// The track index beside it, keyed by track id.
	skillTracks: (value) =>
		!!value &&
		typeof value === 'object' &&
		!Array.isArray(value) &&
		Object.values(value).every(
			(entry) => !!entry && typeof entry === 'object' && typeof (entry as { trackId?: unknown }).trackId === 'string'
		),
	// The syllabus: items and tracks keyed by id (the only copy of them), and the write-ups boards found.
	syllabusItems: (value) => keyedBy(value, KEYED_SETTINGS.syllabusItems!),
	syllabusTracks: (value) => keyedBy(value, KEYED_SETTINGS.syllabusTracks!),
	syllabusEvidence: (value) => keyedBy(value, KEYED_SETTINGS.syllabusEvidence!),
	// The tree each syllabus file came with, kept unused until a tree is made from the syllabus, keyed by tree id.
	syllabusTreePlans: (value) => keyedBy(value, KEYED_SETTINGS.syllabusTreePlans!),
	// Feeds: the sources and categories (the only copy of them) and the posts marked watched, keyed by id.
	feedSources: (value) => keyedBy(value, KEYED_SETTINGS.feedSources!),
	feedCategories: (value) => keyedBy(value, KEYED_SETTINGS.feedCategories!),
	feedWatched: (value) => keyedBy(value, KEYED_SETTINGS.feedWatched!),
	// Rankings, backlogs and lists (the only copy of them), and everything stamped on a randomizer, keyed by id.
	rankings: (value) => keyedBy(value, KEYED_SETTINGS.rankings!),
	backlogs: (value) => keyedBy(value, KEYED_SETTINGS.backlogs!),
	lists: (value) => keyedBy(value, KEYED_SETTINGS.lists!),
	randomizerStamped: (value) => keyedBy(value, KEYED_SETTINGS.randomizerStamped!),
	// The journal (DARK-17): its setup (areas, cycles, templates, layouts), and a page per day, a plan
	// per week and one per month, keyed by date. Only the outline is checked; the client reads each and
	// drops what it can't. A vault that has never been set up sends no setup (`null`).
	dailySetup: (value) => value === null || (!!value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { areas?: unknown }).areas)),
	dailyPages: (value) => keyedBy(value, KEYED_SETTINGS.dailyPages!),
	dailyWeeks: (value) => keyedBy(value, KEYED_SETTINGS.dailyWeeks!),
	dailyMonths: (value) => keyedBy(value, KEYED_SETTINGS.dailyMonths!),
	// The notebook's layouts, kept apart from the setup's older ones. `null` until a page is laid out.
	journalLayouts: (value) => value === null || (!!value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { daily?: unknown }).daily)),
	// What is written, taped and drawn on the notebook's paper, a record per sheet.
	journalSheets: (value) => keyedBy(value, KEYED_SETTINGS.journalSheets!),
	journalQuests: (value) => keyedBy(value, KEYED_SETTINGS.journalQuests!),
	journalErrands: (value) => keyedBy(value, KEYED_SETTINGS.journalErrands!),
	// The skill tree definitions, keyed by tree id. Unlike the indexes these are the only copy of a tree.
	skillTrees: (value) =>
		!!value &&
		typeof value === 'object' &&
		!Array.isArray(value) &&
		Object.values(value).every(
			(entry) =>
				!!entry &&
				typeof entry === 'object' &&
				typeof (entry as { treeId?: unknown }).treeId === 'string' &&
				Array.isArray((entry as { nodes?: unknown }).nodes)
		),
}

/**
 * The API, per account: its vault's boards and settings, the boards shared with it, its invites and
 * links, and the sync socket for each board it may open (`accounts.ts` has the model).
 */
export function registerApi(
	app: FastifyInstance,
	{
		vault,
		accounts,
		rooms,
		assets,
		thumbnails,
		appVersion,
		secureCookies,
	}: {
		vault: Vault
		accounts: Accounts
		rooms: Rooms
		assets: AssetFiles
		thumbnails: Thumbnails
		appVersion: string
		secureCookies: boolean
	}
): void {
	/** The account on the request; the auth hook has turned away anyone without one. */
	const me = (request: FastifyRequest): User => request.user!

	/** A board this account may open, and how; or a 404 sent (a board you can't open doesn't exist to you). */
	const access = (request: FastifyRequest, reply: FastifyReply, id: string, need: 'view' | 'edit' | 'member' = 'view') => {
		const board = BOARD_ID.test(id) ? vault.get(id) : undefined
		const role = board ? accounts.roleFor(me(request), board.id, board.vaultId) : null
		if (!board || !role) {
			void reply.code(404).send({ error: 'No such board.' })
			return null
		}
		if ((need === 'edit' && role === 'view') || (need === 'member' && role !== 'member')) {
			void reply.code(403).send({ error: need === 'member' ? 'Only its vault can do that.' : 'This board is shared with you to view.' })
			return null
		}
		return { board, role }
	}

	/**
	 * A board as the app lists it: with this person's star, how it's shared with them if it is, and when
	 * each of its previews was drawn.
	 */
	const listed = (user: User, board: ServerBoard, role: BoardRole, favorites: Set<string>) => ({
		id: board.id,
		name: board.name,
		createdAt: board.createdAt,
		updatedAt: board.updatedAt,
		...(board.color ? { color: board.color } : {}),
		...(board.icon ? { icon: board.icon } : {}),
		favorite: favorites.has(board.id),
		role,
		...(role === 'member' ? {} : { sharedBy: accounts.vault(board.vaultId)?.name ?? 'another vault' }),
		previews: thumbnails.versions(board.id),
	})

	const publicUser = (user: User) => ({ id: user.id, username: user.username, displayName: user.displayName })

	/* ------------------------------------------------------------------------------------ account */

	app.get('/api/me', async (request) => {
		const user = me(request)
		return { ...publicUser(user), isAdmin: user.isAdmin, vaultRole: user.vaultRole, vault: accounts.vault(user.vaultId) }
	})

	app.patch<{ Body: { username?: unknown; displayName?: unknown } }>('/api/me', async (request, reply) => {
		const { username, displayName } = request.body ?? {}
		if (displayName !== undefined && (typeof displayName !== 'string' || !displayName.trim() || displayName.length > MAX_DISPLAY_NAME)) {
			return reply.code(400).send({ error: 'A name is 1 to 60 characters.' })
		}
		if (username !== undefined) {
			if (typeof username !== 'string' || !USERNAME.test(username)) {
				return reply.code(400).send({ error: 'A username is 2 to 32 letters, digits, dots, dashes or underscores.' })
			}
			const taken = accounts.userByName(username)
			if (taken && taken.id !== me(request).id) return reply.code(409).send({ error: 'That username is taken.' })
		}
		const user = accounts.updateUser(me(request).id, {
			...(typeof username === 'string' ? { username } : {}),
			...(typeof displayName === 'string' ? { displayName: displayName.trim() } : {}),
		})!
		return publicUser(user)
	})

	/** A new password ends every other session; this one carries on, with a fresh cookie. */
	app.post<{ Body: { current?: unknown; next?: unknown } }>('/api/me/password', async (request, reply) => {
		const { current, next } = request.body ?? {}
		if (typeof current !== 'string' || !(await verifyPassword(current, me(request).passwordHash))) {
			return reply.code(403).send({ error: 'That isn’t your current password.' })
		}
		if (typeof next !== 'string' || next.length < MIN_PASSWORD) {
			return reply.code(400).send({ error: `A password is ${MIN_PASSWORD} characters or more.` })
		}
		const user = accounts.updateUser(me(request).id, { passwordHash: await hashPassword(next) })!
		startSession(reply, user, secureCookies)
		return reply.code(204).send()
	})

	/* -------------------------------------------------------------------------------------- vault */

	app.get('/api/vault', async (request) => {
		const user = me(request)
		return {
			...accounts.vault(user.vaultId),
			members: accounts.members(user.vaultId).map((member) => ({ ...publicUser(member), role: member.vaultRole })),
		}
	})

	/** The vault's owner, or a 403 sent. */
	const owner = (request: FastifyRequest, reply: FastifyReply): User | null => {
		const user = me(request)
		if (user.vaultRole === 'owner') return user
		void reply.code(403).send({ error: 'Only an owner of the vault can do that.' })
		return null
	}

	/** Someone else in the owner's vault, or a 404 sent. */
	const memberOf = (user: User, reply: FastifyReply, id: string): User | null => {
		const member = accounts.user(id)
		if (member && member.vaultId === user.vaultId) return member
		void reply.code(404).send({ error: 'No such person in this vault.' })
		return null
	}

	/** An owner makes an account in the vault, with a password the person replaces when they first log in. */
	app.post<{ Body: { username?: unknown; displayName?: unknown; password?: unknown } }>('/api/vault/members', async (request, reply) => {
		const user = owner(request, reply)
		if (!user) return reply
		const { username, displayName, password } = request.body ?? {}
		if (typeof displayName !== 'string' || !displayName.trim() || displayName.length > MAX_DISPLAY_NAME) {
			return reply.code(400).send({ error: 'A name is 1 to 60 characters.' })
		}
		if (typeof username !== 'string' || !USERNAME.test(username)) {
			return reply.code(400).send({ error: 'A username is 2 to 32 letters, digits, dots, dashes or underscores.' })
		}
		if (accounts.userByName(username)) return reply.code(409).send({ error: 'That username is taken.' })
		if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
			return reply.code(400).send({ error: `A password is ${MIN_PASSWORD} characters or more.` })
		}
		const made = accounts.createUser({
			username,
			displayName: displayName.trim(),
			passwordHash: await hashPassword(password),
			vaultId: user.vaultId,
			vaultRole: 'member',
			mustChangePassword: true,
		})
		return reply.code(201).send({ ...publicUser(made), role: made.vaultRole })
	})

	/** Owner or member. A vault always keeps an owner. */
	app.patch<{ Params: { id: string }; Body: { role?: unknown } }>('/api/vault/members/:id', async (request, reply) => {
		const user = owner(request, reply)
		const member = user && memberOf(user, reply, request.params.id)
		if (!member) return reply
		const role = request.body?.role
		if (role !== 'owner' && role !== 'member') return reply.code(400).send({ error: '`role` is owner or member.' })
		if (role === 'member' && member.vaultRole === 'owner' && accounts.countOwners(member.vaultId) <= 1) {
			return reply.code(409).send({ error: 'A vault keeps at least one owner.' })
		}
		const changed = accounts.updateUser(member.id, { vaultRole: role satisfies VaultRole })!
		return { ...publicUser(changed), role: changed.vaultRole }
	})

	/** Removing someone from the vault ends their account: an account lives in its vault. */
	app.delete<{ Params: { id: string } }>('/api/vault/members/:id', async (request, reply) => {
		const user = owner(request, reply)
		const member = user && memberOf(user, reply, request.params.id)
		if (!member) return reply
		if (member.id === user.id) return reply.code(400).send({ error: 'You can’t remove yourself.' })
		accounts.deleteUser(member.id)
		rooms.disconnectUser(member.id)
		return reply.code(204).send()
	})

	app.patch<{ Body: { name?: unknown } }>('/api/vault', async (request, reply) => {
		if (!owner(request, reply)) return reply
		const { name } = request.body ?? {}
		if (!isName(name)) return reply.code(400).send({ error: 'A vault needs a name.' })
		accounts.renameVault(me(request).vaultId, name.trim())
		return accounts.vault(me(request).vaultId)
	})

	/** Invites this account made that are still open. */
	app.get('/api/invites', async (request) =>
		accounts.invitesBy(me(request).id).map(({ token, kind, createdAt, expiresAt }) => ({ token, kind, createdAt, expiresAt }))
	)

	/** An invite into this vault; or, from an admin, to a vault of the invitee's own. */
	app.post<{ Body: { kind?: unknown } }>('/api/invites', async (request, reply) => {
		const user = me(request)
		const kind = request.body?.kind ?? 'join'
		if (kind !== 'join' && kind !== 'new-vault') return reply.code(400).send({ error: '`kind` is join or new-vault.' })
		if (kind === 'new-vault' && !user.isAdmin) return reply.code(403).send({ error: 'Only an admin can invite someone to a vault of their own.' })
		const { token, createdAt, expiresAt } = accounts.createInvite({ kind, vaultId: kind === 'join' ? user.vaultId : null, createdBy: user.id })
		return reply.code(201).send({ token, kind, createdAt, expiresAt })
	})

	app.delete<{ Params: { token: string } }>('/api/invites/:token', async (request, reply) => {
		if (!accounts.withdrawInvite(request.params.token, me(request).id)) return reply.code(404).send({ error: 'No such invite.' })
		return reply.code(204).send()
	})

	/* ------------------------------------------------------------------------------------- boards */

	/** This vault's boards, then the ones shared with this account from others. */
	app.get('/api/boards', async (request) => {
		const user = me(request)
		const favorites = accounts.favorites(user.id)
		const own = vault.list(user.vaultId).map((board) => listed(user, board, 'member', favorites))
		const shared = accounts.sharedWith(user.id).flatMap(({ boardId, role }) => {
			const board = vault.get(boardId)
			return board && board.vaultId !== user.vaultId ? [listed(user, board, role, favorites)] : []
		})
		return [...own, ...shared]
	})

	/**
	 * A new board in this vault, empty or — when it arrives from a local vault — with `snapshot` as its
	 * content (`{ store, schema }`, already migrated to the current schema by the app).
	 */
	app.post<{
		Body: {
			id?: unknown
			name?: unknown
			favorite?: unknown
			snapshot?: unknown
			createdAt?: unknown
			updatedAt?: unknown
			color?: unknown
			icon?: unknown
		}
	}>(
		'/api/boards',
		{ bodyLimit: MAX_SNAPSHOT_BYTES },
		async (request, reply) => {
			const user = me(request)
			const { id, name, favorite, snapshot, createdAt, updatedAt, color, icon } = request.body ?? {}
			if (!isName(name)) return reply.code(400).send({ error: 'A board needs a name.' })
			if (color !== undefined && !isColor(color)) return reply.code(400).send({ error: '`color` is #rrggbb.' })
			if (icon !== undefined && !isIcon(icon)) return reply.code(400).send({ error: 'Not an icon name.' })
			if (id !== undefined && (typeof id !== 'string' || !BOARD_ID.test(id))) {
				return reply.code(400).send({ error: 'Not a valid board id.' })
			}
			if (snapshot !== undefined && !isSnapshot(snapshot)) {
				return reply.code(400).send({ error: '`snapshot` is { store, schema }.' })
			}
			for (const date of [createdAt, updatedAt]) {
				if (date !== undefined && !isPastTime(date)) return reply.code(400).send({ error: 'Dates are milliseconds, in the past.' })
			}
			// Ids are unique across vaults: a board's content is filed under its id alone.
			if (typeof id === 'string' && vault.get(id)) return reply.code(409).send({ error: 'That board already exists.' })
			const board = vault.create({
				vaultId: user.vaultId,
				...(typeof id === 'string' ? { id } : {}),
				name,
				...(typeof createdAt === 'number' ? { createdAt } : {}),
				...(typeof updatedAt === 'number' ? { updatedAt } : {}),
				...(typeof color === 'string' ? { color } : {}),
				...(typeof icon === 'string' ? { icon } : {}),
			})
			if (snapshot) {
				try {
					rooms.seed(board.id, snapshot)
				} catch (error) {
					vault.delete(board.id)
					rooms.delete(board.id)
					return reply.code(400).send({ error: `That board's content could not be stored: ${String(error)}` })
				}
			}
			if (favorite === true) accounts.setFavorite(user.id, board.id, true)
			return reply.code(201).send(listed(user, board, 'member', accounts.favorites(user.id)))
		}
	)

	/** A board's content as it is now, for moving it to a local vault. */
	app.get<{ Params: { id: string } }>('/api/boards/:id/snapshot', async (request, reply) => {
		if (!access(request, reply, request.params.id)) return reply
		// A board nobody has opened yet has no records; an empty store loads as an empty board.
		return rooms.readSnapshot(request.params.id) ?? { store: {}, schema: null }
	})

	/** Renaming and the board's colour and icon are the vault's; a star is anyone's own. */
	app.patch<{ Params: { id: string }; Body: { name?: unknown; favorite?: unknown; color?: unknown; icon?: unknown } }>(
		'/api/boards/:id',
		async (request, reply) => {
			const { name, favorite, color, icon } = request.body ?? {}
			if (name !== undefined && !isName(name)) return reply.code(400).send({ error: 'A board needs a name.' })
			if (favorite !== undefined && typeof favorite !== 'boolean') {
				return reply.code(400).send({ error: '`favorite` is true or false.' })
			}
			if (color !== undefined && color !== null && !isColor(color)) {
				return reply.code(400).send({ error: '`color` is #rrggbb, or null.' })
			}
			if (icon !== undefined && icon !== null && !isIcon(icon)) {
				return reply.code(400).send({ error: '`icon` is an icon name, or null.' })
			}
			const vaults = name !== undefined || color !== undefined || icon !== undefined
			const found = access(request, reply, request.params.id, vaults ? 'member' : 'view')
			if (!found) return reply
			let board = name !== undefined ? vault.rename(found.board.id, name)! : found.board
			if (color !== undefined || icon !== undefined) {
				board = vault.setLook(board.id, {
					...(color !== undefined ? { color: color as string | null } : {}),
					...(icon !== undefined ? { icon: icon as string | null } : {}),
				})!
			}
			if (favorite !== undefined) accounts.setFavorite(me(request).id, board.id, favorite)
			return listed(me(request), board, found.role, accounts.favorites(me(request).id))
		}
	)

	/**
	 * Whether a board is still as "New board" made it: never renamed and never changed by any device
	 * (`updated_at` still its `created_at`, so an edit put back counts), its name, no colour or icon, and
	 * nothing on it as the room has it now. A board that can't be read isn't.
	 */
	const isUntouched = (board: ServerBoard): boolean => {
		if (board.updatedAt !== board.createdAt) return false
		if (board.name !== UNTITLED_BOARD || board.color || board.icon) return false
		try {
			const snapshot = rooms.readSnapshot(board.id)
			return !snapshot || !Object.values(snapshot.store).some((record) => CONTENT.has((record as { typeName?: string }).typeName ?? ''))
		} catch {
			return false
		}
	}

	/**
	 * `?ifUntouched` is the app deleting an untitled board left untouched (DARK-12): it goes only while it
	 * still is, checked and deleted in one step, so an edit another device sent meanwhile keeps it (409).
	 */
	app.delete<{ Params: { id: string }; Querystring: { ifUntouched?: string } }>('/api/boards/:id', async (request, reply) => {
		const found = access(request, reply, request.params.id, 'member')
		if (!found) return reply
		if (request.query.ifUntouched !== undefined && !isUntouched(found.board)) {
			return reply.code(409).send({ error: 'The board has been changed.' })
		}
		vault.delete(request.params.id)
		accounts.forgetBoard(request.params.id)
		rooms.delete(request.params.id)
		thumbnails.delete(request.params.id)
		return reply.code(204).send()
	})

	/* ------------------------------------------------------------------------------------- shares */

	const shareView = (share: { id: string; token: string; role: ShareRole; createdAt: number }) => ({
		id: share.id,
		token: share.token,
		role: share.role,
		createdAt: share.createdAt,
	})

	/**
	 * Everyone who can open a board, by account id: its vault, whoever it's shared with, and the
	 * vault's former members. For the names on cursors, comments and "edited by" (phase 5).
	 */
	app.get<{ Params: { id: string } }>('/api/boards/:id/people', async (request, reply) => {
		const found = access(request, reply, request.params.id)
		if (!found) return reply
		const members = accounts.members(found.board.vaultId).map(publicUser)
		const shared = accounts.grantsOf(found.board.id).map(({ userId, username, displayName }) => ({ id: userId, username, displayName }))
		const former = accounts.formerMembers(found.board.vaultId).map((id) => ({ id, username: '', displayName: 'a former member' }))
		return [...members, ...shared, ...former]
	})

	/** A board's links, and who came in through them. */
	app.get<{ Params: { id: string } }>('/api/boards/:id/shares', async (request, reply) => {
		if (!access(request, reply, request.params.id, 'member')) return reply
		return {
			links: accounts.sharesOf(request.params.id).map(shareView),
			people: accounts.grantsOf(request.params.id).map(({ userId, displayName, username, role, addedAt }) => ({
				id: userId,
				displayName,
				username,
				role,
				addedAt,
			})),
		}
	})

	app.post<{ Params: { id: string }; Body: { role?: unknown } }>('/api/boards/:id/shares', async (request, reply) => {
		const found = access(request, reply, request.params.id, 'member')
		if (!found) return reply
		const role = request.body?.role
		if (role !== 'view' && role !== 'edit') return reply.code(400).send({ error: '`role` is view or edit.' })
		const share = accounts.createShare({ boardId: found.board.id, vaultId: found.board.vaultId, role, createdBy: me(request).id })
		return reply.code(201).send(shareView(share))
	})

	/** Withdraws a link: whoever came in through it loses the board. */
	app.delete<{ Params: { id: string } }>('/api/shares/:id', async (request, reply) => {
		const share = accounts.share(request.params.id)
		if (!share || share.revokedAt || share.vaultId !== me(request).vaultId) return reply.code(404).send({ error: 'No such link.' })
		accounts.revokeShare(share.id)
		return reply.code(204).send()
	})

	/** Takes someone off a board: the vault removing a person, or anyone leaving a board shared with them. */
	app.delete<{ Params: { id: string; userId: string } }>('/api/boards/:id/access/:userId', async (request, reply) => {
		const self = request.params.userId === 'me' || request.params.userId === me(request).id
		if (!access(request, reply, request.params.id, self ? 'view' : 'member')) return reply
		accounts.removeAccess(self ? me(request).id : request.params.userId, request.params.id)
		return reply.code(204).send()
	})

	/** Following a share link: the board joins this account's list, and opens. */
	app.get<{ Params: { token: string } }>('/share/:token', async (request, reply) => {
		const share = accounts.shareByToken(request.params.token)
		const board = share && vault.get(share.boardId)
		if (!share || !board) {
			return reply
				.code(404)
				.type('text/html; charset=utf-8')
				.send(deadLinkPage('This link no longer works: it was withdrawn, or the board was deleted.'))
		}
		if (me(request).vaultId !== board.vaultId) accounts.grant(me(request).id, share)
		return reply.redirect(`/#/board/${encodeURIComponent(board.id)}`)
	})

	/* --------------------------------------------------------------------------------- previews */

	app.addContentTypeParser('image/webp', { parseAs: 'buffer', bodyLimit: MAX_THUMBNAIL_BYTES }, (_request, body, done) =>
		done(null, body)
	)

	/**
	 * A board's preview in one theme, as whichever device last drew one sent it. `x-drawn-at` says when,
	 * against the board's `updatedAt`, both by this server's clock.
	 *
	 * Asked for by version (`?v=`, the drawn-at time the board list gives), the answer never changes, so
	 * the browser keeps it for good and the home screen shows it without asking again. A new drawing is a
	 * new version, so a new address. Asked for any other way, it is checked every time.
	 */
	app.get<{ Params: { id: string; theme: string }; Querystring: { v?: string } }>(
		'/api/boards/:id/thumbnail/:theme',
		async (request, reply) => {
			const { id, theme } = request.params
			if (!access(request, reply, id)) return reply
			const found = isTheme(theme) ? thumbnails.read(id, theme) : null
			if (!found) return reply.code(404).send({ error: 'No preview yet.' })
			const current = request.query.v === String(found.drawnAt)
			return reply
				.header('content-type', 'image/webp')
				.header('cache-control', current ? 'private, max-age=31536000, immutable' : 'no-cache')
				.header('x-drawn-at', String(found.drawnAt))
				.send(found.bytes)
		}
	)

	app.put<{ Params: { id: string; theme: string }; Body: Buffer }>('/api/boards/:id/thumbnail/:theme', async (request, reply) => {
		const { id, theme } = request.params
		if (!isTheme(theme)) return reply.code(404).send({ error: 'Previews are light or dark.' })
		if (!access(request, reply, id, 'edit')) return reply
		const body = request.body
		// WebP files start "RIFF....WEBP": anything else is not a preview this app drew.
		if (!Buffer.isBuffer(body) || body.subarray(0, 4).toString() !== 'RIFF' || body.subarray(8, 12).toString() !== 'WEBP') {
			return reply.code(400).send({ error: 'A preview is a WebP image.' })
		}
		return { drawnAt: thumbnails.write(id, theme, body) }
	})

	/* -------------------------------------------------------------------------------------- files */

	app.addContentTypeParser(
		'application/octet-stream',
		{ parseAs: 'buffer', bodyLimit: MAX_ASSET_BYTES },
		(_request, body, done) => done(null, body)
	)

	/**
	 * Files are stored by the hash of their bytes, shared by every vault: knowing a hash is knowing the
	 * file, so a logged-in account may read any it can name, and a file is uploaded once however many
	 * boards use it.
	 */
	app.post<{ Body: { hashes?: unknown } }>('/api/assets/missing', async (request, reply) => {
		const hashes = request.body?.hashes
		if (!Array.isArray(hashes) || hashes.length > MAX_HASHES_PER_QUERY || !hashes.every((h) => typeof h === 'string' && isAssetHash(h))) {
			return reply.code(400).send({ error: '`hashes` is a list of SHA-256 hex strings.' })
		}
		return { missing: hashes.filter((hash) => !assets.has(hash)) }
	})

	app.put<{ Params: { hash: string }; Body: Buffer }>('/api/assets/:hash', async (request, reply) => {
		const { hash } = request.params
		if (!isAssetHash(hash)) return reply.code(400).send({ error: 'Not an asset hash.' })
		if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'Send the bytes as application/octet-stream.' })
		if (!assets.put(hash, request.body)) return reply.code(422).send({ error: 'The bytes do not match that hash.' })
		return reply.code(204).send()
	})

	app.get<{ Params: { hash: string } }>('/api/assets/:hash', async (request, reply) => {
		const { hash } = request.params
		if (!isAssetHash(hash) || !assets.has(hash)) return reply.code(404).send({ error: 'No such asset.' })
		return reply
			// Content-addressed: the bytes behind this URL can never change.
			.header('cache-control', 'private, max-age=31536000, immutable')
			// Opaque bytes, never rendered by the browser as a page: an uploaded SVG or HTML file must not
			// run as this origin. The app reads these through fetch and makes its own object URLs.
			.header('content-type', 'application/octet-stream')
			.header('x-content-type-options', 'nosniff')
			.header('content-disposition', 'attachment')
			.header('content-length', assets.size(hash))
			.send(assets.read(hash))
	})

	/** This vault's boards and their files, as a backup. Boards shared with you are their vault's to keep. */
	app.get('/api/export', async (request, reply) => {
		const user = me(request)
		const date = new Date().toISOString().slice(0, 10)
		return reply
			.header('content-type', 'application/zip')
			.header('content-disposition', `attachment; filename="lifeboard-server-${date}.zip"`)
			.send(exportVault(vault, rooms, assets, appVersion, { vaultId: user.vaultId, favorites: accounts.favorites(user.id) }))
	})

	app.get('/api/vault/settings', async (request) => vault.settings(me(request).vaultId))

	app.put<{ Params: { key: string }; Body: { value?: unknown } }>(
		'/api/vault/settings/:key',
		{ bodyLimit: MAX_SETTING_BYTES },
		async (request, reply) => {
			const valid = validatorOf(request.params.key)
			if (!valid) return reply.code(404).send({ error: 'No such setting.' })
			if (!valid(request.body?.value)) return reply.code(400).send({ error: 'Not a valid value for that setting.' })
			vault.setSetting(me(request).vaultId, request.params.key, request.body!.value)
			return reply.code(204).send()
		}
	)

	/**
	 * Some entries of a keyed setting changed: `set` puts entries by id, `delete` removes ids. Sending
	 * the whole of a big syllabus on every tick would be megabytes; this is the tick. Node runs the
	 * read, merge and write without a break, so two requests can't interleave.
	 */
	app.patch<{ Params: { key: string }; Body: { set?: unknown; delete?: unknown } }>(
		'/api/vault/settings/:key',
		{ bodyLimit: MAX_SETTING_BYTES },
		async (request, reply) => {
			const { key } = request.params
			const valid = keyFieldOf(key) ? validatorOf(key) : undefined
			if (!valid) return reply.code(404).send({ error: 'No such setting, or not one kept by id.' })
			const set = request.body?.set ?? {}
			const remove = request.body?.delete ?? []
			if (!valid(set) || !isStringArray(remove)) return reply.code(400).send({ error: 'Not a valid change for that setting.' })
			const { vaultId } = me(request)
			const stored = vault.setting(vaultId, key)
			const gone = new Set(remove)
			// fromEntries defines plain properties: an id of "__proto__" stays an id, not a prototype.
			const next = Object.fromEntries([
				...Object.entries(stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}).filter(([id]) => !gone.has(id)),
				...Object.entries(set as Record<string, unknown>),
			])
			vault.setSetting(vaultId, key, next)
			return reply.code(204).send()
		}
	)

	/** A board's live content. Someone it's shared with to view gets the changes and may make none. */
	app.get<{ Params: { id: string } }>('/api/sync/:id', { websocket: true }, (socket, request) => {
		const { id } = request.params
		const board = BOARD_ID.test(id) ? vault.get(id) : undefined
		const role = board ? accounts.roleFor(me(request), board.id, board.vaultId) : null
		// 4404 rather than an HTTP 404: the upgrade has already happened by the time a handler runs.
		if (!board || !role) return socket.close(4404, 'No such board.')
		const user = me(request)
		rooms.connect(id, socket, {
			identity: presenceIdentity(user),
			readOnly: role === 'view',
			mayWrite: boardWriteRule(user, role),
		}, user.id)
	})
}
