import { atom } from '@lifeboard/canvas'
import { newRecordId, openWindow } from '@lifeboard/node-kit'
import { dayOf, nodeName, practiceLog, practisedSkills, recordOf, skillInfo, skillState, today } from '@lifeboard/practice'
import { answered } from './check'
import { answerTo, check, forget, uncheck } from './sheet'
import { cardsOf, recallCards } from './store'

/** The quiz of one theory skill: its flashcards as questions, answered together. Passing it makes the skill known. */
export const QUIZ_WINDOW = 'recall.quiz'
export const MOST_QUESTIONS = 10

export interface Quiz {
	nodeId: string
	cards: string[]
	startedAt: number
	checked: boolean
	/** Once finished, with the skills it brought in reach. */
	result: { passed: boolean; early: boolean; opened: string[] } | null
}

const quiz = atom<Quiz | null>('lifeboard:recall-quiz', null)
export const getQuiz = (): Quiz | null => quiz.get()

/** Why the quiz of a skill can't count yet: nothing to ask, or it was read today. */
export function quizWaits(nodeId: string): 'cards' | 'tomorrow' | null {
	if (!cardsOf(nodeId).length) return 'cards'
	const { read = '', open = false } = recordOf(nodeId) ?? {}
	return read === today() && !open ? 'tomorrow' : null
}

export function startQuiz(nodeId: string, random: () => number = Math.random): void {
	const from = cardsOf(nodeId).map((c) => c.id)
	const cards: string[] = []
	while (from.length && cards.length < MOST_QUESTIONS) cards.push(...from.splice(Math.floor(random() * from.length), 1))
	forget(...cards)
	quiz.set({ nodeId, cards, startedAt: Date.now(), checked: false, result: null })
}

/** Opens it, where it was left if it was put aside. */
export function openQuiz(nodeId: string): void {
	const now = quiz.get()
	if (now?.nodeId !== nodeId || now.result || !now.cards.some((id) => recallCards.one(id))) startQuiz(nodeId)
	openWindow(QUIZ_WINDOW, { nodeId })
}

export function checkQuiz(): void {
	const now = quiz.get()
	if (!now) return
	now.cards.forEach(check)
	quiz.set({ ...now, checked: true })
}

export function changeAnswers(): void {
	const now = quiz.get()
	if (!now) return
	uncheck(...now.cards)
	quiz.set({ ...now, checked: false })
}

/** Each question: whether it was answered. One whose card was deleted meanwhile isn't asked. */
export const quizTries = (now: Quiz): boolean[] => now.cards.filter((id) => recallCards.one(id)).map((id) => answered(answerTo(id).covered ?? []))

const reach = () => new Map([...practisedSkills().keys()].map((id) => [id, skillState(id)]))

export function finishQuiz(): void {
	const now = quiz.get()
	if (!now?.checked || now.result) return
	const tries = quizTries(now)
	const passed = tries.length > 0 && !tries.includes(false)
	const early = quizWaits(now.nodeId) === 'tomorrow'
	const before = reach()
	practiceLog.put({
		id: newRecordId(),
		day: dayOf(),
		at: Date.now(),
		minutes: Math.max(1, Math.round((Date.now() - now.startedAt) / 60_000)),
		kind: 'free',
		items: [{ nodeId: now.nodeId, name: nodeName(now.nodeId), kind: 'quiz', how: passed ? 'fine' : 'shaky', tries: tries.map((t) => (t ? '1' : '0')).join('') }],
		note: '',
	})
	const opened = [...reach()].filter(([id, state]) => state !== 'locked' && before.get(id) === 'locked' && id !== now.nodeId).map(([id]) => id)
	quiz.set({ ...now, result: { passed, early, opened } })
}

export const isTheory = (nodeId: string): boolean => skillInfo(nodeId)?.type === 'theory'
