import { librarySources, linkTo, readLink, sayWhere } from '@lifeboard/library'
import { commandFromOperation, defineOperation, fail, ok, type JsonValue, type RegisteredOperation } from '@lifeboard/node-kit'
import { findSkill, nodeName, practisedSkills, skillChoices, skillLabel, today } from '@lifeboard/practice'
import { getQuiz, isTheory, openQuiz, quizWaits } from './quiz'
import { answersNow, claudeSays } from './sheet'
import { cardsOf, freshness, GRADES, newCard, recallCards, skillsWithCards, type Card, type Grade } from './store'

/** Recall for the agent: it reads the cards, proposes new ones from the pages, and goes over the answers on screen. */

const SKILL = { type: 'string', description: 'The skill, by name or node id.', required: true } as const
const noSkill = (asked: string) => `No practised skill "${asked}". practice.read with find searches them.`
const MOST_CARDS = 20
const MOST_IDEAS = 8

const theory = () => skillChoices().filter((s) => isTheory(s.nodeId))

export const quizOperation = defineOperation({
	id: 'recall.quiz',
	title: 'Take a quiz',
	description: 'Opens the quiz of a theory skill: its flashcards as questions. Passing it on a later day than the reading makes the skill known.',
	params: { skill: { ...SKILL, liveChoices: () => theory().map((s) => s.label) } },
	readOnly: true,
	run: async (_ctx, { skill }) => {
		const nodeId = findSkill(skill)
		if (!nodeId) return fail(noSkill(skill))
		if (!isTheory(nodeId)) return fail(`${nodeName(nodeId)} is tested by doing it, so it has no quiz.`)
		openQuiz(nodeId)
		return ok({ opened: nodeName(nodeId), ...(quizWaits(nodeId) === 'cards' ? { cards: 'There are none yet, so it has nothing to ask.' } : {}) })
	},
})

interface Written {
	over?: Card
	card: Pick<Card, 'q' | 'ideas' | 'from' | 'link'>
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** The cards an agent wrote, or what is wrong with them. */
export function readCards(nodeId: string, json: string): Written[] | string {
	let raw: unknown
	try {
		raw = JSON.parse(json)
	} catch (error) {
		return `cards isn't JSON: ${error instanceof Error ? error.message : String(error)}`
	}
	if (!Array.isArray(raw) || !raw.length) return 'cards must be a list with at least one card.'
	if (raw.length > MOST_CARDS) return `At most ${MOST_CARDS} cards at a time.`
	const out: Written[] = []
	for (const [i, item] of (raw as Record<string, unknown>[]).entries()) {
		const at = `Card ${i + 1}`
		const over = text(item?.id) ? recallCards.one(text(item.id)) : undefined
		if (text(item?.id) && over?.nodeId !== nodeId) return `${at}: this skill has no card "${text(item.id)}".`
		const q = text(item?.q) || over?.q || ''
		const ideas = Array.isArray(item?.ideas) ? item.ideas.map(text).filter(Boolean) : (over?.ideas ?? [])
		if (!q) return `${at} has no question (q).`
		if (!ideas.length || ideas.length > MOST_IDEAS) return `${at} needs one to ${MOST_IDEAS} ideas.`
		const link = item.link === undefined ? (over?.link ?? '') : text(item.link)
		const spot = readLink(link)
		const source = spot && librarySources.one(spot.sourceId)
		if (link && !source && !/^https?:\/\//.test(link)) return `${at}: "${link}" opens nothing. Use a link that library.find or library.read gave you.`
		const where = source && spot ? sayWhere({ kind: source.kind, from: spot.from ?? 0, to: spot.to ?? 0, chapter: source.kind === 'article' ? '' : (spot.within ?? ''), heading: spot.within ?? '' }) : ''
		const from = item.from === undefined && !source ? (over?.from ?? '') : text(item.from) || [source?.title, where].filter(Boolean).join(', ')
		out.push({ ...(over ? { over } : {}), card: { q, ideas, from, link: source ? linkTo(source.id, spot) : link } })
	}
	return out
}

const sayCard = ({ over, card }: Written): string[] => [`${over ? 'Change' : 'New'}: ${card.q}`, ...card.ideas.map((idea) => `– ${idea}`), card.from || card.link ? `From ${card.from || card.link}` : 'Not from a source']

/** Which ideas are named in `1, 3`. Null when it names one that isn't there. */
function numbers(said: string, most: number): number[] | null {
	const out = [...said.matchAll(/\d+/g)].map((m) => Number(m[0]))
	return out.every((n) => n >= 1 && n <= most) ? out.map((n) => n - 1) : null
}

export const recallOperations: readonly RegisteredOperation[] = [
	quizOperation,
	defineOperation({
		id: 'recall.read',
		title: 'Read flashcards',
		description: 'With skill: its flashcards, each with its id, question, the ideas a good answer covers, where they come from, and the user’s last grade. Without: which skills have cards.',
		params: { skill: { type: 'string', description: 'A skill, by name or node id.' } },
		readOnly: true,
		run: async (_ctx, { skill }) => {
			if (!skill) return ok({ skills: skillsWithCards().map((id) => ({ id, name: nodeName(id), standing: skillLabel(id), cards: cardsOf(id).length })) })
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			return ok({
				skill: nodeName(nodeId),
				standing: skillLabel(nodeId),
				cards: cardsOf(nodeId).map((c) => ({ id: c.id, q: c.q, ideas: c.ideas, from: c.from, link: c.link, ...(c.grade ? { lastGrade: c.grade, on: c.day, left: Math.round(freshness(c, today()) * 100) / 100 } : {}) })),
			})
		},
	}),
	defineOperation({
		id: 'recall.write',
		title: 'Write flashcards',
		description:
			'Proposes flashcards for one skill, or changes to them, which the user accepts or rejects. Read the pages first (library.find, then library.read) and recall.read for the cards there are. A question asks for understanding rather than one word, and its ideas are what those pages say, two to four of them, each a short sentence of its own that an answer can cover or miss. Link every card to its page. One without a source is marked for the user as made up.',
		params: {
			skill: SKILL,
			cards: { type: 'string', description: 'JSON, a list of cards: [{"q": "Why …?", "ideas": ["…", "…"], "link": "#/library/read/…/28"}]. With "id", it changes that card, and leaves out what stays.' },
			remove: { type: 'string[]', description: 'Ids of cards to take away.' },
		},
		propose: (_ctx, { skill, cards, remove }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return { refuse: noSkill(skill) }
			const written = cards ? readCards(nodeId, cards) : []
			if (typeof written === 'string') return { refuse: written }
			const away = (remove ?? []).map((id) => recallCards.one(id))
			if (away.some((c) => c?.nodeId !== nodeId)) return { refuse: 'remove names a card this skill doesn’t have.' }
			if (!written.length && !away.length) return { refuse: 'Give cards, remove, or both.' }
			return { title: `Flashcards for ${nodeName(nodeId)}`, changes: [...written.flatMap(sayCard), ...away.map((c) => `Remove: ${c!.q}`)] }
		},
		run: async (_ctx, { skill, cards, remove }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			const written = cards ? readCards(nodeId, cards) : []
			if (typeof written === 'string') return fail(written)
			const at = Date.now()
			recallCards.put(...written.map(({ over, card }, i) => ({ ...(over ?? newCard({ nodeId, ...card, at: at + i })), ...card, by: 'claude' as const })))
			recallCards.remove(...(remove ?? []).filter((id) => recallCards.one(id)?.nodeId === nodeId))
			return ok({ skill: nodeName(nodeId), cards: cardsOf(nodeId).length })
		},
	}),
	defineOperation({
		id: 'recall.answers',
		title: 'Read the answers on screen',
		description:
			'The answers the user has checked in a quiz or a flashcard and is looking at now: each question, its numbered ideas, what they wrote, and which ideas are marked covered. Judge the meaning, not the words. Then mark each with recall.check. A question still being answered is listed without its ideas: don’t give them away.',
		params: {},
		readOnly: true,
		run: async () => {
			const quiz = getQuiz()
			const on = answersNow().flatMap(([id, answer]) => {
				const card = recallCards.one(id)
				return card ? [{ id, card, answer }] : []
			})
			const checked = on.filter((o) => o.answer.covered)
			if (!on.length) return fail('No answer is on screen. The user writes one on the Flashcards page or in a quiz first.')
			return ok({
				...(quiz && !quiz.result ? { quiz: nodeName(quiz.nodeId) } : {}),
				answers: checked.map(({ id, card, answer }) => ({
					card: id,
					skill: nodeName(card.nodeId),
					q: card.q,
					ideas: card.ideas.map((idea, i) => `${i + 1}. ${idea}`),
					answer: answer.text,
					covered: answer.covered!.flatMap((c, i) => (c ? [i + 1] : [])),
					from: card.from,
					...(card.link ? { link: card.link } : {}),
				})) as JsonValue[],
				stillWriting: on.filter((o) => !o.answer.covered).map((o) => o.card.q),
			})
		},
	}),
	defineOperation({
		id: 'recall.check',
		title: 'Mark an answer on screen',
		description: 'Marks which ideas an answer from recall.answers covers, with a sentence for the user on what is missing or wrong. You may suggest a grade. The user can change any mark and gives the grade themselves.',
		params: {
			card: { type: 'string', description: 'The card’s id, from recall.answers.', required: true },
			covered: { type: 'string', description: 'The numbers of the ideas it covers, "1, 3", or "none".', required: true },
			note: { type: 'string', description: 'What is missing or wrong, in a sentence. Nothing when all of it is there.' },
			grade: { type: 'string', description: 'The grade you would give.', choices: [...GRADES] },
		},
		// It marks what is on screen and keeps nothing.
		readOnly: true,
		run: async (_ctx, { card, covered, note, grade }) => {
			const of = recallCards.one(card)
			if (!of) return fail(`No card "${card}". recall.answers gives the ids.`)
			const ideas = numbers(covered, of.ideas.length)
			if (!ideas) return fail(`This card has ideas 1 to ${of.ideas.length}.`)
			if (!claudeSays(card, ideas, (grade as Grade | undefined) ?? '', note?.trim() ?? '')) return fail('That answer is no longer on screen.')
			return ok({ marked: of.q })
		},
	}),
]

export const quizCommand = commandFromOperation(quizOperation, { group: 'Flashcards', when: () => [...practisedSkills().keys()].some(isTheory) })
