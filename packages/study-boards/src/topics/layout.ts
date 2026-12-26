/** Where the topics of a mind map stand: the middle one, and its branches to both sides of it. */
export type Side = 'left' | 'right'

export interface TopicBox {
	id: string
	w: number
	h: number
	/** In the order they are read. None for a folded topic. */
	children: TopicBox[]
}

export interface Placed {
	x: number
	y: number
	level: number
	side: Side | ''
}

/** Across from a topic to the next. Room for the fold button and the line's turn. */
const ACROSS = 72
const BRANCH_GAP = 26
const TOPIC_GAP = 12
const gapAt = (level: number) => (level <= 1 ? BRANCH_GAP : TOPIC_GAP)

const stack = (topics: readonly TopicBox[], level: number): number => topics.reduce((sum, t) => sum + spanOf(t, level), 0) + gapAt(level) * Math.max(0, topics.length - 1)
/** How much height a topic takes, with everything that grows from it. */
export const spanOf = (topic: TopicBox, level: number): number => Math.max(topic.h, topic.children.length ? stack(topic.children, level + 1) : 0)

/** The branches for each side: the first ones right, the rest left, as even in height as the order allows. */
export function shareSides(branches: readonly TopicBox[]): Record<Side, TopicBox[]> {
	let best = branches.length
	let least = Infinity
	for (let i = 1; i <= branches.length; i++) {
		const off = Math.abs(stack(branches.slice(0, i), 1) - stack(branches.slice(i), 1))
		if (off < least) [least, best] = [off, i]
	}
	return { right: branches.slice(0, best), left: branches.slice(best) }
}

/** Every topic's place, around the middle of the centre one. */
export function placeTopics(root: TopicBox, sides: Record<Side, TopicBox[]>, centre: { x: number; y: number }): Map<string, Placed> {
	const out = new Map<string, Placed>([[root.id, { x: centre.x - root.w / 2, y: centre.y - root.h / 2, level: 0, side: '' }]])
	const place = (topics: readonly TopicBox[], level: number, side: Side, edge: number, middle: number) => {
		let y = middle - stack(topics, level) / 2
		for (const topic of topics) {
			const span = spanOf(topic, level)
			const x = side === 'right' ? edge : edge - topic.w
			out.set(topic.id, { x, y: y + (span - topic.h) / 2, level, side })
			place(topic.children, level + 1, side, side === 'right' ? x + topic.w + ACROSS : x - ACROSS, y + span / 2)
			y += span + gapAt(level)
		}
	}
	place(sides.right, 1, 'right', centre.x + root.w / 2 + ACROSS, centre.y)
	place(sides.left, 1, 'left', centre.x - root.w / 2 - ACROSS, centre.y)
	return out
}
