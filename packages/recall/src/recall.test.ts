import { librarySources } from '@lifeboard/library'
import { acceptProposal, getOperation, openProposals, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { practiceExtension, practiceLog, recordOf, skillLabel } from '@lifeboard/practice'
import { replaceTreeDefs, treeStatus } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readCardFile, type CardFile } from './importCards'
import { recallOperations } from './operations'
import { changeAnswers, checkQuiz, finishQuiz, getQuiz, quizWaits, startQuiz } from './quiz'
import { backNow, cardNow, getRun, gradeNow, skipNow, startRun } from './run'
import { answerTo, check, flip, writeAnswer } from './sheet'
import { byFaded, cardsOf, freshness, graded, newCard, recallCards } from './store'

const node = (nodeId: string, name: string, requires: string, kind = 'skill') => ({ nodeId, name, kind, icon: '', sector: '', ring: '', requires })
for (const op of recallOperations) if (!getOperation(op.id)) registerOperation(op)
setBoardBridge({ list: async () => [], open: async () => null, editorFor: () => null } as unknown as BoardBridge)
const run = async (id: string, args: object = {}) => runForAgent(id, { editor: null } as OperationContext, args)
const data = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	if (!result.ok) throw new Error(result.error)
	return result.data as Record<string, unknown>
}
const error = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	return result.ok ? '' : result.error
}

const card = (id: string, nodeId = 'facts', ideas = ['The French drew them', 'Four classes of people']) => newCard({ id, nodeId, q: `What of ${id}?`, ideas, at: id.charCodeAt(0) })
const day = (date: string) => vi.setSystemTime(new Date(`${date}T10:00`))

beforeEach(() => {
	vi.useFakeTimers()
	day('2026-03-02')
	document.dispatchEvent(new Event('visibilitychange'))
	practiceLog.replace({})
	recallCards.replace({})
	replaceTreeDefs({
		cards: {
			treeId: 'cards',
			name: 'Cards',
			nodes: [node('root', 'Cards', '', 'root'), node('facts', 'Card History', '- node: [root]\n- manual: Know where the suits come from', 'theory'), node('cut', 'Swing Cut', '- node: [facts]\n- manual: Ten clean')],
		},
	})
	practiceExtension.stores!.find((s) => s.key === 'ext.practice.fields')!.replace({ cards: { id: 'cards', at: 1 } } as never)
	return () => vi.useRealTimers()
})

const later = (date: string) => {
	day(date)
	document.dispatchEvent(new Event('visibilitychange'))
}

describe('cards', () => {
	it('fade, slower after each good grade on another day', () => {
		const once = graded(card('a'), 'clean', '2026-03-02')
		expect(freshness(once, '2026-03-06')).toBeCloseTo(0.5)
		expect(graded(once, 'clean', '2026-03-02').strength).toBe(once.strength)
		expect(graded(once, 'clean', '2026-03-06').strength).toBe(8)
		expect(graded(once, 'lost', '2026-03-06').strength).toBe(1)
		expect(byFaded([once, card('b')], '2026-03-02').map((c) => c.id)).toEqual(['b', 'a'])
	})

	it('come round again when lost, and a grade can be taken back', () => {
		recallCards.put(card('a'), card('b'))
		startRun()
		skipNow()
		expect(cardNow(getRun())!.id).toBe('b')
		gradeNow('lost')
		expect(getRun()!.queue).toEqual(['b', 'a', 'b'])
		expect(practiceLog.all()[0]).toMatchObject({ items: [{ nodeId: 'facts', kind: 'cards', how: 'shaky' }] })
		backNow()
		expect(recallCards.one('b')!.grade).toBe('')
		expect(getRun()!.queue).toEqual(['b', 'a'])
		expect(practiceLog.all()).toEqual([])
		gradeNow('clean')
		gradeNow('easy')
		expect(cardNow(getRun())).toBeUndefined()
	})
})

describe('a theory skill', () => {
	const answer = (id: string, said = 'the French, four classes of people') => writeAnswer(id, said)

	it('is known once its quiz is passed on a later day than the reading', () => {
		expect(quizWaits('facts')).toBe('cards')
		recallCards.put(card('a'), card('b'))
		practiceLog.put({ id: 'r', day: '2026-03-02', at: 1, minutes: 0, kind: 'free', items: [{ nodeId: 'facts', name: '', kind: 'read' }], note: '' })
		expect(quizWaits('facts')).toBe('tomorrow')
		expect(skillLabel('facts')).toBe('Read')

		later('2026-03-03')
		startQuiz('facts')
		answer('a')
		checkQuiz()
		expect(answerTo('b').covered).toEqual([false, false])
		finishQuiz()
		expect(getQuiz()!.result).toEqual({ passed: false, early: false, opened: [] })
		expect(recordOf('facts')!.open).toBe(false)

		startQuiz('facts')
		answer('a')
		checkQuiz()
		changeAnswers()
		answer('b')
		checkQuiz()
		flip('b', 1)
		finishQuiz()
		expect(getQuiz()!.result).toEqual({ passed: true, early: false, opened: ['cut'] })
		expect(skillLabel('facts')).toBe('Known')
		expect(treeStatus(null, 'cards').get('facts')!.standing!.caption).toBe('Known')
	})

	it('is kept fresh by its cards', () => {
		recallCards.put(card('a'))
		startQuiz('facts')
		answer('a')
		checkQuiz()
		finishQuiz()
		startRun('facts')
		gradeNow('clean')
		expect(practiceLog.all().at(-1)!.items[0]).toMatchObject({ kind: 'recall', how: 'fine' })
	})
})

describe('Flashcards for the agent', () => {
	beforeEach(() => librarySources.replace({ cc1: { id: 'cc1', kind: 'paper', title: 'Card College 1' } } as never))

	it('proposes cards with their pages, and keeps them once accepted', async () => {
		const cards = JSON.stringify([{ q: 'Who drew the suits?', ideas: ['The French'], link: '#/library/read/cc1/10' }, { q: 'Why four?', ideas: ['One for each class'] }])
		await data('recall.write', { skill: 'card history', cards })
		const [proposal] = openProposals()
		expect(proposal!.changes).toEqual(['New: Who drew the suits?', '– The French', 'From Card College 1, p. 10', 'New: Why four?', '– One for each class', 'Not from a source'])
		expect(cardsOf('facts')).toEqual([])
		await acceptProposal(proposal!.id, null)
		expect(cardsOf('facts')).toMatchObject([{ by: 'claude', from: 'Card College 1, p. 10', link: '#/library/read/cc1/10' }, { by: 'claude', from: '' }])
	})

	it('refuses cards it could not keep, saying which', async () => {
		expect(await error('recall.write', { skill: 'Card History', cards: '[{"q":"Why?"}]' })).toContain('Card 1 needs')
		expect(await error('recall.write', { skill: 'Card History', cards: 'no' })).toContain('JSON')
		expect(await error('recall.write', { skill: 'Card History', cards: '[{"q":"Why?","ideas":["x"],"link":"#/library/read/gone/3"}]' })).toContain('opens nothing')
		expect(await error('recall.write', { skill: 'Nothing', cards: '[]' })).toContain('No practised skill')
	})

	it('goes over what is on screen, and not before it is checked', async () => {
		recallCards.put(card('a'))
		expect(await error('recall.answers')).toContain('No answer is on screen')
		writeAnswer('a', 'French people')
		expect(await data('recall.answers')).toEqual({ answers: [], stillWriting: ['What of a?'] })
		expect(await error('recall.check', { card: 'a', covered: '1' })).toContain('no longer on screen')
		check('a')
		expect(await data('recall.answers')).toMatchObject({ answers: [{ card: 'a', ideas: ['1. The French drew them', '2. Four classes of people'], answer: 'French people' }] })
		expect(await error('recall.check', { card: 'a', covered: '3' })).toContain('ideas 1 to 2')
		await data('recall.check', { card: 'a', covered: '1', note: 'The classes are missing.', grade: 'shaky' })
		expect(answerTo('a')).toMatchObject({ covered: [true, false], claude: { grade: 'shaky', note: 'The classes are missing.' } })
	})
})

describe('cards from a file', () => {
	const file = (cards: object[], rest: object = { tree: 'cards', by: 'claude' }) => JSON.stringify({ ...rest, cards })
	const read = (json: string) => readCardFile('cards.json', json, 100) as CardFile
	beforeEach(() =>
		replaceTreeDefs({
			cards: { treeId: 'cards', name: 'Cards', nodes: [node('cards/root', 'Cards', '', 'root'), node('cards/facts', 'Card History', '- node: [cards/root]\n- manual: Know the suits', 'theory'), node('cards/cut', 'Swing Cut', '- node: [cards/facts]\n- manual: Ten clean')] },
			coins: { treeId: 'coins', name: 'Coins', nodes: [node('coins/root', 'Coins', '', 'root'), node('coins/cut', 'Coin Cut', '- node: [coins/root]\n- manual: Ten clean')] },
		})
	)

	it('are counted first, kept by their skill, and changed in place by the same file later', () => {
		const suits = { skill: 'facts', q: 'Who drew the suits?', ideas: ['The French'], from: 'Card College 1, p. 10' }
		const first = read(file([suits, { skill: 'cards/cut', q: 'Which hand cuts?', ideas: ['The right'] }]))
		expect(first).toMatchObject({ changed: 0, same: 0, skills: 2, problems: [] })
		expect(recallCards.all()).toEqual([])
		recallCards.put(...first.cards)
		expect(cardsOf('cards/facts')).toMatchObject([{ q: 'Who drew the suits?', by: 'claude', from: 'Card College 1, p. 10', at: 100 }])

		recallCards.put(graded(cardsOf('cards/facts')[0]!, 'clean', '2026-03-02'))
		const again = read(file([{ ...suits, ideas: ['The French', 'In the fifteenth century'] }, { skill: 'cut', q: 'Which hand cuts?', ideas: ['The right'] }]))
		expect(again).toMatchObject({ changed: 1, same: 1, skills: 1 })
		recallCards.put(...again.cards)
		expect(recallCards.all()).toHaveLength(2)
		expect(cardsOf('cards/facts')[0]).toMatchObject({ ideas: ['The French', 'In the fifteenth century'], grade: 'clean' })
	})

	it('leave out what cannot be kept, each with why', () => {
		const cards = [
			{ skill: 'palm', q: 'Why?', ideas: ['x'] },
			{ skill: 'root', q: 'Why?', ideas: ['x'] },
			{ skill: 'facts', q: 'Why?' },
			{ skill: 'facts', q: 'Why four?', ideas: ['x'] },
			{ skill: 'facts', q: 'Why four?', ideas: ['y'] },
			{ q: 'Why?', ideas: ['x'] },
		]
		const { problems, cards: kept } = read(file(cards))
		expect(kept).toHaveLength(1)
		expect(problems).toEqual([
			'Card 1: there is no skill “palm”.',
			'Card 2: Cards is a branch, with nothing of its own to practise.',
			'Card 3 needs one to 8 ideas.',
			'Card 5 asks what an earlier card of Card History asks.',
			'Card 6 names no skill.',
		])
		expect(read(file([{ skill: 'cut', q: 'Why?', ideas: ['x'] }], {})).problems).toEqual(['Card 1: more than one tree has a skill “cut”. Name the tree in the file.'])
		expect(read(JSON.stringify([{ skill: 'facts', q: 'Why?', ideas: ['x'] }])).cards).toMatchObject([{ nodeId: 'cards/facts', by: 'you' }])
		expect(readCardFile('cards.json', file([], { tree: 'cards' }))).toContain('has no cards')
		expect(readCardFile('cards.json', file(cards, { tree: 'gone' }))).toContain('no skill tree “gone”')
		expect(readCardFile('cards.json', 'no')).toContain('JSON')
	})
})
