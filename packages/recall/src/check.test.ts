import { describe, expect, it } from 'vitest'
import { answered, checkAnswer } from './check'
import { fromAnswer } from './fromAnswer'

describe('checking an answer by its words', () => {
	const ideas = ['More surface to press against', 'Larger faces, so they show better', 'They bend more easily, which helps double lifts and riffle shuffles']

	it('finds the ideas it covers, whatever the ending of a word', () => {
		expect(checkAnswer(ideas, 'You press on a bigger surface, and a double lift bends').map((c) => c.ok)).toEqual([true, false, true])
		expect(checkAnswer(ideas, '').map((c) => c.ok)).toEqual([false, false, false])
	})

	it('says which words it went by, numbers among them', () => {
		expect(checkAnswer(['Wait 90 days'], 'after 90 or so')[0]).toEqual({ ok: true, hit: ['90'] })
	})

	it('reads other alphabets', () => {
		expect(checkAnswer(['Картите са гъвкави'], 'гъвкави карти')[0]!.ok).toBe(true)
	})

	it('takes a question as answered with one idea missing, and never with none there', () => {
		expect(answered([true, true, false])).toBe(true)
		expect(answered([true, false, false])).toBe(false)
		expect(answered([false])).toBe(false)
		expect(answered([])).toBe(false)
	})
})

describe('a card from an answer of the agent’s', () => {
	it('takes its points, and the page it cites first', () => {
		expect(fromAnswer('## Size\n\nThey are:\n- **Wider**, see [Card College 1, p. 10](#/library/read/cc1/10)\n- Easier to bend')).toEqual({
			ideas: ['Wider, see Card College 1, p. 10', 'Easier to bend'],
			from: 'Card College 1, p. 10',
			link: '#/library/read/cc1/10',
		})
	})

	it('splits prose into its sentences', () => {
		expect(fromAnswer('Poker cards are wider. They bend more easily.').ideas).toEqual(['Poker cards are wider.', 'They bend more easily.'])
	})
})
