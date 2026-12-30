/** Words that stay small inside a title. */
const SMALL = new Set('a an and as at but by for from in into nor of on or per the to via vs w with'.split(' '))
/** Of a page or a part, which stay as they are: "p. 4", "ch. 12". */
const SHORT = /^\(?(p|pp|ch|vol|no|ed|vs|etc)\.$/

/** After a number they stay as they are: "5 km Run". */
const UNITS = new Set('mm cm m km mi g kg lb s min h ml l'.split(' '))

/**
 * A name in title case, for showing it: "Lifts and turnovers" is "Lifts and Turnovers", and "One-handed
 * cuts" is "One-Handed Cuts". It only raises first letters, so "WERM", "L-X" and "iPad" stay as they are.
 * A lone word before a colon in small letters is a channel or an account ("cutlerylover: Fanning"), and stays.
 * Only words in Latin letters: other scripts have no title case, so there just the first word is raised.
 */
export function titleCase(name: string): string {
	const words = name.split(/(\s+|[-–—/]+)/)
	const last = words.length - 1
	return words
		.map((word, i) => {
			if (i % 2) return word
			const before = i ? words[i - 2]! : ''
			const bare = word.replace(/[^\p{L}\p{N}']/gu, '')
			const first = i === 0 || /[:.!?]$/.test(before)
			if (i === 0 && word.endsWith(':')) return word
			if (SHORT.test(word) || bare !== bare.toLowerCase()) return word
			if (UNITS.has(bare) && /^[\d.,]+$/.test(before)) return word
			// "The in-jog" starts a word of its own with it; "ten-to-twenty" doesn't.
			const opens = /[^\s]/.test(words[i + 1] ?? '') && !/[^\s]/.test(words[i - 1] ?? '')
			if (!first && !opens && i !== last && SMALL.has(bare)) return word
			const letter = first ? /^[^\p{L}\p{N}]*\p{Ll}/u : /^[^\p{L}\p{N}]*(?=\p{Script=Latin})\p{Ll}/u
			return word.replace(letter, (start) => start.toUpperCase())
		})
		.join('')
}
