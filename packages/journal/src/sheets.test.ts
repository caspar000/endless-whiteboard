import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readInk, strokePaths, touches, writeInk, type Stroke } from './ink'
import { clampTo, daySheet, journalSheets, putItem, readSheet, removeItem, sheetHashes, updateSheet, type PhotoItem, type TextItem } from './sheets'

const HASH = 'a'.repeat(64)
const INK = 'b'.repeat(64)
const text: TextItem = { id: 't1', kind: 'text', page: 1, x: 32, y: 48, w: 160, text: 'Slept badly' }
const photo: PhotoItem = { id: 'p1', kind: 'photo', page: 0, x: 8, y: 8, w: 176, h: 132, hash: HASH, caption: '' }

describe('a sheet of the notebook', () => {
	beforeEach(() => journalSheets.replace({}))

	it('keeps what is put on it, and nothing once it is empty again', () => {
		const key = daySheet('2026-12-19')
		putItem(key, text)
		putItem(key, photo)
		putItem(key, { ...text, text: 'Slept well' })
		expect(journalSheets.one(key)?.items).toEqual([{ ...text, text: 'Slept well' }, photo])
		removeItem(key, 't1')
		removeItem(key, 'p1')
		expect(journalSheets.one(key)).toBeUndefined()
	})
	it('is kept for a drawing alone', () => {
		updateSheet('life', (s) => ({ ...s, ink: { 0: INK } }))
		expect(journalSheets.one('life')?.ink).toEqual({ 0: INK })
	})
	it('reads what it can of a record', () => {
		const read = readSheet({ sheet: 'day:2026-12-19', items: [text, photo, { id: 'x', kind: 'text', text: '' }, { ...photo, id: 'y', hash: 'no' }, null], ink: { 1: INK, two: INK, 3: 'no' } })
		expect(read).toEqual({ sheet: 'day:2026-12-19', items: [text, photo], ink: { 1: INK } })
		expect(readSheet({ sheet: 'day:tomorrow' })).toBeNull()
		expect(readSheet({ items: [] })).toBeNull()
	})
	it('names every file it uses', () => {
		expect([...sheetHashes([{ sheet: 'life', items: [text, photo], ink: { 0: INK } }])].sort()).toEqual([HASH, INK])
	})
	it('keeps an item on the page', () => {
		const page = { w: 400, h: 800 }
		expect(clampTo(page, { x: -20, y: 900, w: 100, h: 60 })).toEqual({ x: 0, y: 740 })
		expect(clampTo(page, { x: 390, y: 10, w: 100 })).toEqual({ x: 300, y: 10 })
	})
})

describe('ink', () => {
	const stroke: Stroke = { ink: 'rust', nib: 2.8, points: [10, 10, 0.5, 50, 10, 0.5, 90, 10, 1] }

	it('comes back from its file as it was written', () => {
		expect(readInk(writeInk([stroke]))).toEqual([stroke])
		expect(readInk('not a drawing')).toEqual([])
		expect(readInk(JSON.stringify({ strokes: [{ ink: 'rust', nib: 1, points: ['a', 'b', 'c'] }, { ink: 'gold', nib: 1, points: [1, 1, 1] }] }))).toEqual([])
	})
	it('draws a dot, and a wider line where the pen is pressed harder', () => {
		expect(strokePaths({ ...stroke, points: [5, 5, 0.5] })).toEqual([{ d: 'M5 5h0.01', width: 2.75 }])
		const [soft, hard] = strokePaths(stroke)
		expect(hard!.width).toBeGreaterThan(soft!.width)
	})
	it('is erased where the eraser passes over it', () => {
		expect(touches(stroke, 30, 14, 7)).toBe(true)
		expect(touches(stroke, 30, 40, 7)).toBe(false)
	})
})

describe('saving a drawing', () => {
	it('puts the strokes in a file and its hash on the sheet, and takes both off when the page is cleared', async () => {
		vi.resetModules()
		const kit = await import('@lifeboard/node-kit')
		const ink = await import('./ink')
		const sheets = await import('./sheets')
		const stored: Blob[] = []
		const store = async (blob: Blob) => {
			stored.push(blob)
			return `asset:${INK}` as const
		}
		kit.setAssetBridge({ store, storePhoto: store, resolveUrl: async () => null, getBlob: async () => null })
		const stroke: Stroke = { ink: 'black', nib: 1.4, points: [1, 2, 0.5] }
		ink.setStrokes('life', 1, [stroke])
		expect(ink.strokesOf('life', 1)).toEqual([stroke])
		ink.saveInk()
		await vi.waitFor(() => expect(sheets.journalSheets.one('life')?.ink).toEqual({ 1: INK }))
		expect(stored).toHaveLength(1)
		expect(ink.strokesOf('life', 1)).toEqual([stroke])
		ink.setStrokes('life', 1, [])
		ink.saveInk()
		await vi.waitFor(() => expect(sheets.journalSheets.one('life')).toBeUndefined())
	})
})
