import { getAssetBridge, keyedStore } from '@lifeboard/node-kit'
import type { ListFilter, ListInfo } from './format'
import { forgetItems, holdItems, ownItems } from './library'
import { fileOf, inFile, KINDS, randomId, readList, type KindId, type SavedList } from './model'
import { withItems, writeItems, type OwnItem } from './own'

/**
 * Every list, kept in the vault (the app saves it beside the backlogs). Unlike a backlog, a list belongs
 * to no board: it is what there is to choose from, the same wherever it is chosen from.
 */
export const savedLists = keyedStore<SavedList>('lifeboard:lists', readList, (l) => l.listId)

const save = (list: SavedList): SavedList => (savedLists.put(list.listId, list), list)

/** A name no other list has: "Films", then "Films 2". */
function freeName(name: string): string {
	const taken = new Set(Object.values(savedLists.get()).map((l) => l.name))
	let free = name
	for (let n = 2; taken.has(free); n++) free = `${name} ${n}`
	return free
}

/** A list of what the server keeps, with the filter it starts with. */
export function takeServerList({ id, name, kind }: ListInfo): SavedList {
	const { noun, one, creator, shape } = kind
	return save({ listId: randomId(), name: freeName(name), kind: { noun, one, creator, shape }, from: id })
}

/** Stores items as a file, holds them, and says where they are. */
async function store(items: readonly OwnItem[]): Promise<string> {
	const from = inFile(await getAssetBridge().store(writeItems(items)))
	holdItems(from, items)
	return from
}

/** A list of the person's own. */
export async function makeList(name: string, kind: KindId, items: readonly OwnItem[]): Promise<SavedList> {
	return save({ listId: randomId(), name: freeName(name.trim() || 'My list'), kind: KINDS[kind], from: await store(withItems([], items)) })
}

/** The same items under another name, with a filter of its own from here on. */
export function copyList(list: SavedList, name: string): SavedList {
	return save({ ...list, listId: randomId(), name: freeName(name.trim() || list.name) })
}

export function renameList(listId: string, name: string): void {
	const list = savedLists.one(listId)
	if (list && name.trim()) save({ ...list, name: name.trim() })
}

/** Filters a list, or with `undefined` puts back the filter its items start with. */
export function filterList(listId: string, filter: ListFilter | undefined): void {
	const list = savedLists.one(listId)
	if (!list) return
	const { filter: _, ...rest } = list
	save(filter ? { ...rest, filter } : rest)
}

/** Changes to a list's items, one after another: each starts from what the one before stored. */
let changing: Promise<unknown> = Promise.resolve()

/**
 * Changes what a list someone made holds. The items go to a new file, named by what is in it, and the
 * list then points there; the old file is cleared away once nothing uses it. `false` when the items
 * can't be read now, so nothing was changed.
 */
export function changeItems(listId: string, change: (items: readonly OwnItem[]) => readonly OwnItem[]): Promise<boolean> {
	const run = changing.then(async () => {
		const before = savedLists.one(listId)
		const items = before && fileOf(before.from) ? await ownItems(before.from) : null
		if (!before || !items) return false
		const from = await store(change(items))
		const list = savedLists.one(listId)
		if (!list) return false
		save({ ...list, from })
		if (from !== before.from && !Object.values(savedLists.get()).some((l) => l.from === before.from)) forgetItems(before.from)
		return true
	})
	changing = run.catch(() => {})
	return run
}

/** What a list's items are called and how they are drawn. */
export function setKind(listId: string, kind: KindId): void {
	const list = savedLists.one(listId)
	if (list) save({ ...list, kind: KINDS[kind] })
}
