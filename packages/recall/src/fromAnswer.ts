import type { Card } from './store'

const plain = (text: string): string => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim()

/** The start of a card, from an answer of Claude's: its points as the ideas, and the first page it cites. */
export function fromAnswer(markdown: string): Pick<Card, 'ideas' | 'from' | 'link'> {
	const lines = markdown.split('\n')
	const items = lines.flatMap((l) => /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l)?.[1] ?? [])
	const points = items.length ? items : plain(lines.filter((l) => !/^\s*#/.test(l)).join(' ')).split(/(?<=[.!?])\s+(?=\p{Lu})/u)
	const cited = /\[([^\]]+)\]\((#\/library\/read\/[^)\s]+)\)/.exec(markdown)
	return { ideas: points.map(plain).filter(Boolean).slice(0, 6), from: plain(cited?.[1] ?? ''), link: cited?.[2] ?? '' }
}
