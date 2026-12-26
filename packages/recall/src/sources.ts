import { linkTo, placesOf, sayWhere, sourcesByTitle } from '@lifeboard/library'
import type { Card } from './store'

/** Where a card's answer can be said to come from: the places that teach its skill first, then the whole Library. */
export interface SourceChoice {
	key: string
	label: string
	/** The page to start from, for a book, or null where there are no pages to name. */
	page: number | null
	at: (page: number) => Pick<Card, 'from' | 'link'>
}

export function sourceChoices(nodeId: string): SourceChoice[] {
	const paged = (kind: string) => kind === 'book' || kind === 'paper'
	const places = placesOf(nodeId).map((p): SourceChoice => {
		const where = sayWhere(p)
		return {
			key: `p:${p.id}`,
			label: [p.name, where].filter(Boolean).join(', '),
			page: paged(p.kind) ? p.from : null,
			at: (page) => {
				const from = page || p.from
				const other = paged(p.kind) && !!page && page !== p.from
				return {
					from: other ? `${p.name}, p. ${page}` : [p.name, where].filter(Boolean).join(', '),
					link: p.sourceId ? linkTo(p.sourceId, { from, to: other ? 0 : p.to, within: p.heading || p.chapter }) : p.url,
				}
			},
		}
	})
	const all = sourcesByTitle().map(
		(s): SourceChoice => ({
			key: `s:${s.id}`,
			label: s.title,
			page: paged(s.kind) ? 0 : null,
			at: (page) => ({ from: page ? `${s.title}, p. ${page}` : s.title, link: linkTo(s.id, { from: page }) }),
		})
	)
	return [...places, ...all]
}
