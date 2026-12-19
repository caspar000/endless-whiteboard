import { keyedStore } from '@lifeboard/node-kit'
import { isDay, type Day } from './model'

/**
 * What is put on the paper itself: writing, pictures and drawings. One record per sheet of the notebook,
 * apart from the sheet's own data (a day's page, a week's plan, a quest), so a device still on a version
 * without it can't drop it. The pictures and the drawings are files in the asset store; the record has
 * their hashes.
 *
 * Places and sizes are in a page's own pixels, from its top left corner (`PAGE` in Book.tsx).
 */

/** The distance between two dots of the paper. Writing sits on it; pictures move by half. */
export const PITCH = 16

interface ItemPlace {
	id: string
	/** Which of the sheet's pages it is on, from 0. */
	page: number
	x: number
	y: number
	w: number
}
export interface TextItem extends ItemPlace {
	kind: 'text'
	text: string
}
export interface PhotoItem extends ItemPlace {
	kind: 'photo'
	h: number
	/** The picture's SHA-256, in the asset store. */
	hash: string
	/** The words under it. */
	caption: string
}
export type SheetItem = TextItem | PhotoItem

export interface JournalSheet {
	/** Its key: `day:2026-12-19`, `quest:<id>`. */
	sheet: string
	items: SheetItem[]
	/** A page's drawing, by the page: the hash of the file its strokes are in (`ink.ts`). */
	ink: Record<string, string>
}

export const daySheet = (day: Day) => `day:${day}`
export const weekSheet = (week: Day) => `week:${week}`
export const monthSheet = (month: Day) => `month:${month}`
export const questSheet = (questId: string) => `quest:${questId}`
export const LIFE_SHEET = 'life'
export const QUESTS_SHEET = 'quests'

const isHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function readItem(raw: unknown): SheetItem | null {
	if (!raw || typeof raw !== 'object') return null
	const r = raw as Record<string, unknown>
	if (!str(r.id)) return null
	const place = { id: str(r.id), page: Math.max(0, Math.round(num(r.page, 0))), x: num(r.x, PITCH), y: num(r.y, PITCH), w: Math.max(PITCH, num(r.w, 160)) }
	if (r.kind === 'text' && str(r.text)) return { ...place, kind: 'text', text: str(r.text) }
	if (r.kind === 'photo' && isHash(r.hash)) return { ...place, kind: 'photo', h: Math.max(PITCH, num(r.h, place.w)), hash: r.hash, caption: str(r.caption) }
	return null
}

const KEY = /^(day|week|month):(.+)$/

export function readSheet(r: Record<string, unknown>): JournalSheet | null {
	const sheet = str(r.sheet)
	const dated = KEY.exec(sheet)
	if (!sheet || (dated && !isDay(dated[2]))) return null
	const items = (Array.isArray(r.items) ? r.items : []).map(readItem).filter((i): i is SheetItem => !!i)
	const ink = Object.fromEntries(Object.entries(r.ink && typeof r.ink === 'object' ? r.ink : {}).filter(([page, hash]) => /^\d+$/.test(page) && isHash(hash)))
	return { sheet, items, ink: ink as Record<string, string> }
}

export const journalSheets = keyedStore<JournalSheet>('lifeboard:journal-sheets', readSheet, (s) => s.sheet)

/** Changes a sheet. One with nothing left on it isn't kept. */
export function updateSheet(key: string, change: (sheet: JournalSheet) => JournalSheet): void {
	const next = change(journalSheets.one(key) ?? { sheet: key, items: [], ink: {} })
	journalSheets.put(key, next.items.length || Object.keys(next.ink).length ? next : null)
}

/** Puts an item on its sheet, in place of the one with its id. */
export function putItem(key: string, item: SheetItem): void {
	updateSheet(key, (s) => ({ ...s, items: s.items.some((i) => i.id === item.id) ? s.items.map((i) => (i.id === item.id ? item : i)) : [...s.items, item] }))
}

export function removeItem(key: string, id: string): void {
	updateSheet(key, (s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))
}

/** Every file the sheets use, for the clean-ups that delete files nothing uses any more. */
export function sheetHashes(sheets: Iterable<JournalSheet>): Set<string> {
	const out = new Set<string>()
	for (const sheet of sheets) {
		for (const item of sheet.items) if (item.kind === 'photo') out.add(item.hash)
		for (const hash of Object.values(sheet.ink)) out.add(hash)
	}
	return out
}

/** A length put on the dots, or on the halves between them. */
export const snap = (n: number, to = PITCH) => Math.round(n / to) * to

/** Where an item may be, so all of it, or for a tall one its top, stays on the page, `edge` from its sides. */
export function clampTo(page: { w: number; h: number }, item: { x: number; y: number; w: number; h?: number }, edge = 0): { x: number; y: number } {
	return {
		x: Math.max(edge, Math.min(page.w - item.w - edge, item.x)),
		y: Math.max(edge, Math.min(page.h - (item.h ?? PITCH * 2) - edge, item.y)),
	}
}
