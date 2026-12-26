import { atom } from '@lifeboard/canvas'
import { checkAnswer } from './check'
import { recallCards, type Grade } from './store'

/**
 * The answers being written and checked, by card. Outside the components that show them, since a quiz put
 * aside keeps its answers and Claude marks the ones on screen (`recall.check`). Nothing here is saved.
 */
export interface Answer {
	text: string
	/** Which ideas it covers, once checked. */
	covered: boolean[] | null
	/** The words each idea was matched on. */
	hit: string[][]
	/** What Claude made of it, when asked. */
	claude: { grade: Grade | ''; note: string } | null
}

const BLANK: Answer = { text: '', covered: null, hit: [], claude: null }
const sheet = atom<Readonly<Record<string, Answer>>>('lifeboard:recall-sheet', {})

export const answerTo = (cardId: string): Answer => sheet.get()[cardId] ?? BLANK
export const answersNow = (): readonly (readonly [string, Answer])[] => Object.entries(sheet.get())
const change = (cardId: string, patch: Partial<Answer>): void => void sheet.set({ ...sheet.get(), [cardId]: { ...answerTo(cardId), ...patch } })

export const writeAnswer = (cardId: string, text: string): void => change(cardId, { text })

/** Marks the ideas an answer covers, by its words. */
export function check(cardId: string): void {
	const card = recallCards.one(cardId)
	if (!card) return
	const found = checkAnswer(card.ideas, answerTo(cardId).text)
	change(cardId, { covered: found.map((f) => f.ok), hit: found.map((f) => f.hit), claude: null })
}

/** Back to writing it. */
export const uncheck = (...cardIds: string[]): void => cardIds.forEach((id) => change(id, { covered: null, hit: [], claude: null }))

export function flip(cardId: string, idea: number): void {
	const { covered } = answerTo(cardId)
	if (covered) change(cardId, { covered: covered.map((c, i) => (i === idea ? !c : c)) })
}

/** Claude's reading of an answer that is on screen. `false` when it no longer is. */
export function claudeSays(cardId: string, covered: readonly number[], grade: Grade | '', note: string): boolean {
	const { covered: now } = answerTo(cardId)
	if (!now) return false
	change(cardId, { covered: now.map((_, i) => covered.includes(i)), claude: { grade, note } })
	return true
}

export function forget(...cardIds: string[]): void {
	sheet.set(Object.fromEntries(Object.entries(sheet.get()).filter(([id]) => !cardIds.includes(id))))
}
