/**
 * A first guess at which ideas an answer covers, by the words they share. It is only a guess: every idea
 * can be flipped, and Claude can go over them when it is connected.
 */
const COMMON = new Set(
	'a an the and or of to for in on at by with from into it its is are was were be been they them their there this that these those which what when why how so also more most than then not no you your one only very can will would have has had do does as if but about because each'.split(' ')
)

/** What is left of a word without its ending, so `bends` and `bending` are the same. */
const stem = (word: string): string => (word.length < 4 ? word : word.replace(/re$/, 'er').replace(/(ing|ness|ers|er|ed|es|ly|s|y|e)$/, ''))

const words = (text: string): string[] => [...new Set((text.toLowerCase().match(/\p{L}+|\p{N}+/gu) ?? []).filter((w) => /\p{N}/u.test(w) || (w.length > 2 && !COMMON.has(w))))]

/** Enough of an idea's words, those the other ideas share counted half. */
const ENOUGH = 0.3

export interface Checked {
	ok: boolean
	/** The words that were found. */
	hit: string[]
}

export function checkAnswer(ideas: readonly string[], answer: string): Checked[] {
	const mine = new Set(words(answer).map(stem))
	const each = ideas.map(words)
	return each.map((own, i) => {
		let all = 0
		let got = 0
		const hit: string[] = []
		for (const word of own) {
			const weight = each.some((other, j) => j !== i && other.some((w) => stem(w) === stem(word))) ? 1 : 2
			all += weight
			if (!mine.has(stem(word))) continue
			got += weight
			hit.push(word)
		}
		return { ok: all > 0 && got / all >= ENOUGH, hit }
	})
}

/** Whether a question of a quiz was answered: at most one idea missing, and at least one there. */
export const answered = (covered: readonly boolean[]): boolean => covered.includes(true) && covered.filter((c) => !c).length <= 1
