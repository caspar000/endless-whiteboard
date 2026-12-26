import type { Editor } from '@lifeboard/canvas'
import { getItemStamps, keyedStore } from '@lifeboard/node-kit'
import { newRanking, readRanking, type Ranking } from './model'
import { getPrefs } from './prefs'

/**
 * Every ranking, kept in the vault (the app saves it beside the feeds), so a randomizer on its board,
 * on any device, draws from the same one. A card holds only its ranking's id. Each ranking belongs to
 * the board it was made on (DARK-14): only a randomizer there is offered it.
 */
export const rankings = keyedStore<Ranking>('lifeboard:rankings', readRanking, (r) => r.rankingId)

/** A ranking as a card shows it: the stored one, or a new one, with the tiers Settings gives new cards, until it is first changed. */
export function rankingOrNew(rankingId: string, boardId = ''): Ranking {
	return rankings.one(rankingId) ?? newRanking(rankingId, getPrefs().tiers, boardId)
}

/**
 * Changes a ranking, making it first if this is its first change: on `boardId`, the board of the card
 * that changed it. One stored before rankings had boards takes that board too.
 */
export function updateRanking(rankingId: string, change: (ranking: Ranking) => Ranking | null, boardId = ''): void {
	const next = change(rankingOrNew(rankingId, boardId))
	if (next) rankings.put(rankingId, next.boardId || !boardId ? next : { ...next, boardId })
}

/**
 * Changes a ranking from its card, as a step of its board's undo stack, though the ranking is the
 * vault's. `also` is what comes with the change (a stamp, a tick in the syllabus): it returns what takes
 * it back. An undo puts back only the parts of the ranking this changed, so what another device did to
 * the rest since stays.
 */
export function changeRanking(editor: Editor, rankingId: string, boardId: string, change: (ranking: Ranking) => Ranking | null, also: () => (() => void) | null = () => null): void {
	const run = (): (() => void) | null => {
		const before = rankingOrNew(rankingId, boardId)
		const after = change(before) ?? before
		const parts = (Object.keys(after) as Array<keyof Ranking>).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]))
		if (parts.length) updateRanking(rankingId, () => after, boardId)
		const undoAlso = also()
		if (!parts.length && !undoAlso) return null
		const was = Object.fromEntries(parts.map((k) => [k, before[k]])) as Partial<Ranking>
		return () => {
			undoAlso?.()
			if (parts.length) updateRanking(rankingId, (r) => ({ ...r, ...was }), boardId)
		}
	}
	let undo = run()
	if (undo) editor.recordOutside({ undo: () => undo?.(), redo: () => (undo = run()) })
}

/**
 * A ranking from before DARK-14 belongs to the first board that opens showing it. One set to a stamped
 * list from before then (everything liked anywhere) is moved onto its board's own, its tiers with it,
 * so another board's stamps never reach it.
 */
export function claimRanking(rankingId: string, boardId: string): void {
	const ranking = rankings.one(rankingId)
	if (!ranking || !boardId) return
	const board = ranking.boardId || boardId
	const to = getItemStamps()?.scopeToBoard?.(ranking.source, board) ?? null
	if (ranking.boardId && !to) return
	const { [ranking.source]: placed, ...rest } = ranking.placed
	rankings.put(rankingId, { ...ranking, boardId: board, ...(to ? { source: to, placed: placed ? { ...rest, [to]: placed } : rest } : {}) })
}
