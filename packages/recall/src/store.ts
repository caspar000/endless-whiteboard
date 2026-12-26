import { extensionStore, newRecordId, type StoreRecord } from '@lifeboard/node-kit'
import { dayOf, daysBetween, today, type Day } from '@lifeboard/practice'
import { grownFrom } from '@lifeboard/skill-tree'

/** What Recall keeps, saved to the vault record by record (`Extension.stores`): the cards, each with how it last went. */

export const GRADES = ['lost', 'shaky', 'clean', 'easy'] as const
export type Grade = (typeof GRADES)[number]
export const GRADE_NAMES: Record<Grade, string> = { lost: 'Lost', shaky: 'Shaky', clean: 'Clean', easy: 'Easy' }

export interface Card extends StoreRecord {
	/** The skill it asks about, by its node. */
	nodeId: string
	q: string
	/** What a good answer says, an idea each: an answer is checked against them one by one. */
	ideas: string[]
	/** Where the answer is, in words: `Card College 1, p. 28`. */
	from: string
	/** The same as a link, into the Library or out to the web. */
	link: string
	by: 'you' | 'claude'
	at: number
	/** Your last grade, and its day. */
	grade: Grade | ''
	day: Day | ''
	/** The days after which half of it is gone. */
	strength: number
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export const recallCards = extensionStore<Card>('ext.recall.cards', (r) => {
	const ideas = (Array.isArray(r.ideas) ? r.ideas : []).filter((i): i is string => typeof i === 'string' && !!i.trim())
	const grade = GRADES.find((g) => g === r.grade) ?? ''
	return str(r.nodeId) && str(r.q).trim() && ideas.length
		? {
				id: str(r.id),
				nodeId: str(r.nodeId),
				q: str(r.q),
				ideas,
				from: str(r.from),
				link: str(r.link),
				by: r.by === 'claude' ? 'claude' : 'you',
				at: num(r.at),
				grade,
				day: grade ? str(r.day) : '',
				strength: Math.max(0, num(r.strength)),
			}
		: null
})

export const newCard = (card: Pick<Card, 'nodeId' | 'q' | 'ideas'> & Partial<Card>): Card => ({ id: newRecordId(), from: '', link: '', by: 'you', at: Date.now(), grade: '', day: '', strength: 0, ...card })

/** The cards of a skill, or of all of them, in the order they were made. */
export const cardsOf = (nodeId = ''): Card[] =>
	recallCards
		.all()
		.filter((c) => !nodeId || c.nodeId === nodeId)
		.sort((a, b) => a.at - b.at)

/** One skill's cards, or all of them; with `roots`, those of the skills that grow from them. */
export const cardsFor = (nodeId: string, roots = ''): Card[] => cardsOf(nodeId).filter((c) => !!nodeId || !roots || grownFrom(roots).has(c.nodeId))

/** How much is left of a card, 0 to 1. One never asked has nothing yet. */
export const freshness = (card: Card, on: Day): number => (card.day && card.strength ? 0.5 ** (Math.max(0, daysBetween(card.day, on)) / card.strength) : 0)

/** The most faded first. */
export const byFaded = (cards: readonly Card[], on: Day = today()): Card[] => [...cards].sort((a, b) => freshness(a, on) - freshness(b, on) || a.at - b.at)

/** A card with a grade given. It lasts longer after each good one, and going over it twice in a day counts once. */
export function graded(card: Card, grade: Grade, on: Day = dayOf()): Card {
	const again = card.day === on
	const longer = (least: number, times: number) => Math.min(365, Math.max(least, card.strength * (again ? 1 : times)))
	const strength = { lost: 1, shaky: longer(2, 1), clean: longer(4, 2), easy: longer(8, 3) }[grade]
	return { ...card, grade, day: on, strength }
}

/** The skills that have cards, by node. */
export const skillsWithCards = (roots = ''): string[] => [...new Set(cardsFor('', roots).map((c) => c.nodeId))]
