import { atom } from '@lifeboard/canvas'
import { newRecordId } from '@lifeboard/node-kit'
import { dayOf, nodeName, practiceLog, skillInfo, skillState } from '@lifeboard/practice'
import { forget } from './sheet'
import { byFaded, cardsFor, cardsOf, graded, recallCards, type Card, type Grade } from './store'

/** Going through flashcards on the page: the most faded first, for as long as you like. */
export interface Run {
	/** The skill whose cards these are, or '' for every skill's. */
	nodeId: string
	/** The nodes a board's trees start from, for every skill of that board's; '' for all there are. */
	roots: string
	queue: string[]
	at: number
	/** The cards graded so far, each as it was before, so a grade can be taken back. */
	done: { grade: Grade; before: Card }[]
	entryId: string
	startedAt: number
}

const run = atom<Run | null>('lifeboard:recall-run', null)
export const getRun = (): Run | null => run.get()

export function startRun(nodeId = '', roots = ''): void {
	const queue = byFaded(cardsFor(nodeId, roots)).map((c) => c.id)
	forget(...queue)
	run.set({ nodeId, roots, queue, at: 0, done: [], entryId: newRecordId(), startedAt: Date.now() })
}

/** The card in front, past any deleted since. */
export const cardNow = (now: Run | null): Card | undefined => now?.queue.slice(now.at).map((id) => recallCards.one(id)).find((c) => !!c)

const step = (now: Run, card: Card, patch: Partial<Run> = {}) => {
	const at = now.queue.indexOf(card.id, now.at) + 1
	run.set({ ...now, at, ...patch })
	forget(card.id)
}

export function gradeNow(grade: Grade): void {
	const now = run.get()
	const card = cardNow(now)
	if (!now || !card) return
	recallCards.put(graded(card, grade))
	const seen = now.queue.filter((id) => id === card.id).length
	// One that was lost comes round once more.
	step(now, card, { done: [...now.done, { grade, before: card }], ...(grade === 'lost' && seen < 2 ? { queue: [...now.queue, card.id] } : {}) })
	write()
}

/** Leaves a card for the end. */
export function skipNow(): void {
	const now = run.get()
	const card = cardNow(now)
	if (!now || !card) return
	forget(card.id)
	const at = now.queue.indexOf(card.id, now.at)
	run.set({ ...now, queue: [...now.queue.slice(0, at), ...now.queue.slice(at + 1), card.id] })
}

/** Takes the last grade back and asks that card again. */
export function backNow(): void {
	const now = run.get()
	const last = now?.done.at(-1)
	if (!now || !last) return
	// Only its grade: the card may have been edited since.
	const card = recallCards.one(last.before.id)
	if (card) recallCards.put({ ...card, grade: last.before.grade, day: last.before.day, strength: last.before.strength })
	const at = now.queue.lastIndexOf(last.before.id, now.at - 1)
	const queue = last.grade === 'lost' && now.queue.at(-1) === last.before.id && now.queue.length - 1 > at ? now.queue.slice(0, -1) : now.queue
	run.set({ ...now, queue, at, done: now.done.slice(0, -1) })
	forget(last.before.id)
	write()
}

/** How many of a known skill's cards say it is still known. */
const ENOUGH = 3

/** Keeps the run in the practice log, as one entry that grows. */
function write(): void {
	const now = run.get()
	if (!now) return
	if (!now.done.length) return practiceLog.remove(now.entryId)
	const had = practiceLog.one(now.entryId)
	const items = [...new Set(now.done.map((d) => d.before.nodeId))].map((nodeId) => {
		const last = new Map(now.done.filter((d) => d.before.nodeId === nodeId).map((d) => [d.before.id, d.grade]))
		const known = skillInfo(nodeId)?.type === 'theory' && skillState(nodeId) === 'unlocked' && last.size >= Math.min(ENOUGH, cardsOf(nodeId).length)
		return { nodeId, name: nodeName(nodeId), kind: known ? ('recall' as const) : ('cards' as const), how: wentWell([...last.values()]) ? ('fine' as const) : ('shaky' as const) }
	})
	practiceLog.put({ id: now.entryId, day: had?.day ?? dayOf(), at: had?.at ?? Date.now(), minutes: Math.max(1, Math.round((Date.now() - now.startedAt) / 60_000)), kind: 'free', items, note: had?.note ?? '' })
}

export const wentWell = (grades: readonly Grade[]): boolean => grades.every((g) => g === 'clean' || g === 'easy')
