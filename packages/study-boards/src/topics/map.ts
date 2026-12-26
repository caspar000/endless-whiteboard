import { connectShapes, type NodeShape } from '@lifeboard/node-kit'
import { ARROW_STAYS_BEHIND_META, createShapeId, type Editor, type TLShape, type TLShapeId } from '@lifeboard/canvas'
import { TOPIC_TYPE, type TopicProps } from './definition'
import { placeTopics, shareSides, type Side, type TopicBox } from './layout'

/** A mind map on a board: topics, and the arrows that say what grows from what. */
export type TopicShape = NodeShape<TopicProps>

export const isTopic = (shape: TLShape | undefined): shape is TLShape & TopicShape => (shape?.type as string) === TOPIC_TYPE
export const hasTopics = (editor: Editor): boolean => editor.getCurrentPageShapes().some(isTopic)
const topicOf = (editor: Editor, id: string): TopicShape | undefined => {
	const shape = editor.getShape(id as TLShapeId)
	return isTopic(shape) ? shape : undefined
}

/** The topics at the other end of the arrows that start (or end) at one, each with its arrow. */
function linked(editor: Editor, id: string, at: 'start' | 'end'): { topic: TopicShape; arrow: TLShapeId }[] {
	return editor.getBindingsToShape(id as TLShapeId, 'arrow').flatMap((binding) => {
		if ((binding.props as { terminal?: string }).terminal !== at) return []
		const other = editor.getBindingsFromShape(binding.fromId, 'arrow').find((b) => b.id !== binding.id)
		const topic = other && topicOf(editor, other.toId)
		return topic && topic.id !== id ? [{ topic, arrow: binding.fromId }] : []
	})
}

/** What grows from a topic, top to bottom. */
export const childrenOf = (editor: Editor, id: string) => linked(editor, id, 'start').sort((a, b) => a.topic.y + a.topic.props.h / 2 - (b.topic.y + b.topic.props.h / 2))
const parentOf = (editor: Editor, id: string): TopicShape | undefined => linked(editor, id, 'end')[0]?.topic

/** The middle of the map a topic is on. */
export function rootOf(editor: Editor, id: string): TopicShape | undefined {
	let topic = topicOf(editor, id)
	const seen = new Set<string>()
	while (topic && !seen.has(topic.id)) {
		seen.add(topic.id)
		const parent = parentOf(editor, topic.id)
		if (!parent) return topic
		topic = parent
	}
	return topic
}
const rootsOnPage = (editor: Editor): TopicShape[] => editor.getCurrentPageShapes().filter(isTopic).filter((t) => !parentOf(editor, t.id))

/** Everything that grows from a topic, with the arrows, each once even where someone drew a ring. */
function below(editor: Editor, id: string): { topics: TopicShape[]; arrows: TLShapeId[] } {
	const topics: TopicShape[] = []
	const arrows: TLShapeId[] = []
	const seen = new Set([id])
	const walk = (at: string) => {
		for (const { topic, arrow } of childrenOf(editor, at)) {
			arrows.push(arrow)
			if (seen.has(topic.id)) continue
			seen.add(topic.id)
			topics.push(topic)
			walk(topic.id)
		}
	}
	walk(id)
	return { topics, arrows }
}

/*
 * What a folded topic puts away remembers which one did it. Hidden is then one look at that topic, and
 * nothing stays hidden after it is unfolded or deleted, whoever does it.
 */
const UNDER_META = 'lifeboard.topic-under'
export function isPutAway(shape: Pick<TLShape, 'meta'>, editor: Editor): boolean {
	const under = shape.meta[UNDER_META]
	return typeof under === 'string' && !!under && topicOf(editor, under)?.props.folded === true
}

/* ------------------------------------------------------------------ sizes */

const FONT = { fontStyle: 'normal', fontFamily: 'var(--lb-font)', lineHeight: 1.3, padding: '0px' }
/** A topic's box from what it says. The numbers match study.css. */
export function sizeTopic(editor: Editor, props: Pick<TopicProps, 'text' | 'from' | 'nodeId'>, level: number): { w: number; h: number } {
	const measure = (text: string, fontSize: number, fontWeight: string, maxWidth: number) => editor.textMeasure.measureText(text || ' ', { ...FONT, fontSize, fontWeight, maxWidth })
	if (level === 0) {
		const box = measure(props.text, 20, '650', 150)
		const h = Math.max(120, box.h + 64)
		// A hexagon: its sides slope, so it is wider than its words by part of its height.
		return { w: Math.ceil(Math.max(176, box.w + 20 + h * 0.5)), h: Math.ceil(h) }
	}
	const box = measure(props.text, 14, level === 1 ? '600' : '450', 250)
	const from = props.from ? measure(props.from, 11, '400', 250) : null
	return { w: Math.ceil(Math.max(64, box.w, from?.w ?? 0) + 26 + (props.nodeId ? 26 : 0)), h: Math.ceil(box.h + (from ? from.h + 3 : 0) + 16) }
}

/* ----------------------------------------------------------------- layout */

/**
 * Stands every topic of a map in its place around the middle one, which stays where it is. A branch keeps the
 * side and the order it is found in, so dragging one across the middle and folding anything moves it over.
 */
export function tidyMap(editor: Editor, rootId: string): void {
	const root = topicOf(editor, rootId)
	if (!root) return
	const seen = new Set<string>([root.id])
	const boxOf = (topic: TopicShape, level: number): TopicBox => {
		const children = topic.props.folded ? [] : childrenOf(editor, topic.id).filter(({ topic: t }) => !seen.has(t.id) && !!seen.add(t.id))
		return { id: topic.id, ...sizeTopic(editor, topic.props, level), children: children.map((c) => boxOf(c.topic, level + 1)) }
	}
	const box = boxOf(root, 0)
	const middle = { x: root.x + root.props.w / 2, y: root.y + root.props.h / 2 }
	const sides: Record<Side, TopicBox[]> = { left: [], right: [] }
	for (const child of box.children) {
		const at = topicOf(editor, child.id)!
		sides[at.x + at.props.w / 2 < middle.x ? 'left' : 'right'].push(child)
	}
	move(editor, box, placeTopics(box, sides, middle))
}

function move(editor: Editor, root: TopicBox, places: ReturnType<typeof placeTopics>): void {
	const boxes: TopicBox[] = []
	const gather = (box: TopicBox) => {
		boxes.push(box)
		box.children.forEach(gather)
	}
	gather(root)
	editor.updateShapes(
		boxes.map((box) => {
			const { x, y, level, side } = places.get(box.id)!
			return { id: box.id, type: TOPIC_TYPE, x, y, props: { w: box.w, h: box.h, level, side } } as never
		})
	)
}

/* ---------------------------------------------------------------- folding */

function putAway(editor: Editor, topic: TopicShape): void {
	const { topics, arrows } = below(editor, topic.id)
	if (!arrows.length) return
	const shown = [...topics.map((t) => t.id as TLShapeId), ...arrows].flatMap((id) => {
		const shape = editor.getShape(id)
		return shape && !isPutAway(shape, editor) ? [{ id, type: shape.type, meta: { [UNDER_META]: topic.id } }] : []
	})
	editor.updateShapes([...shown, { id: topic.id, type: TOPIC_TYPE, props: { folded: true } }] as never)
}

export function setFolded(editor: Editor, id: string, folded: boolean): void {
	const topic = topicOf(editor, id)
	if (!topic || topic.props.folded === folded) return
	editor.run(() => {
		editor.markHistoryStoppingPoint('fold a branch')
		if (folded) putAway(editor, topic)
		else editor.updateShape({ id: topic.id, type: TOPIC_TYPE, props: { folded: false } } as never)
		tidyMap(editor, rootOf(editor, id)!.id)
	})
}

/** Every branch folded down to its first topic, or everything shown. */
export function setAllFolded(editor: Editor, folded: boolean): void {
	editor.run(() => {
		editor.markHistoryStoppingPoint('fold the map')
		for (const root of rootsOnPage(editor)) {
			if (folded) for (const { topic } of childrenOf(editor, root.id)) putAway(editor, topicOf(editor, topic.id)!)
			else for (const topic of [root, ...below(editor, root.id).topics]) if (topic.props.folded) editor.updateShape({ id: topic.id, type: TOPIC_TYPE, props: { folded: false } } as never)
			tidyMap(editor, root.id)
		}
	})
}

export function tidyAll(editor: Editor): void {
	editor.run(() => {
		editor.markHistoryStoppingPoint('tidy the map')
		for (const root of rootsOnPage(editor)) tidyMap(editor, root.id)
	})
}

/* ----------------------------------------------------------------- making */

export interface Topic {
	text: string
	from: string
	link: string
	nodeId: string
	made: boolean
	children: Topic[]
}
export const blankTopic = (text = ''): Topic => ({ text, from: '', link: '', nodeId: '', made: false, children: [] })
export const countTopics = (topics: readonly Topic[]): number => topics.reduce((n, t) => n + 1 + countTopics(t.children), 0)

const create = (editor: Editor, id: TLShapeId, topic: Topic, at: { x: number; y: number; w: number; h: number; level: number; side: string }): void => {
	const { text, from, link, nodeId, made } = topic
	const { x, y, ...props } = at
	editor.createShape({ id, type: TOPIC_TYPE, x, y, props: { ...props, text, from, link, nodeId, made, folded: false } } as never)
}

function join(editor: Editor, from: string, to: string): void {
	const arrow = connectShapes(editor, from as TLShapeId, to as TLShapeId)
	if (!arrow) return
	editor.updateShape({ id: arrow, type: 'arrow', props: { kind: 'elbow', arrowheadEnd: 'none', color: 'grey', dash: 'solid', size: 's' }, meta: { [ARROW_STAYS_BEHIND_META]: true } } as never)
	// Under the topics, whose fold buttons stand on the line.
	editor.sendToBack([arrow])
}

/** Bigger than this, a map opens with what lies past its branches' own topics put away. */
const OPEN_WHOLE = 30

/** Draws a map around a point: `name` in the middle, the branches either side. Returns the middle topic. */
export function drawMap(editor: Editor, name: string, branches: readonly Topic[], centre: { x: number; y: number }): TLShapeId {
	const topics = new Map<string, Topic>()
	const boxOf = (topic: Topic, level: number): TopicBox => {
		const id = createShapeId()
		topics.set(id, topic)
		return { id, ...sizeTopic(editor, topic, level), children: topic.children.map((c) => boxOf(c, level + 1)) }
	}
	const root = boxOf({ ...blankTopic(name), children: [...branches] }, 0)
	const places = placeTopics(root, shareSides(root.children), centre)
	editor.run(() => {
		editor.markHistoryStoppingPoint('make a mind map')
		const draw = (box: TopicBox) => {
			create(editor, box.id as TLShapeId, topics.get(box.id)!, { ...places.get(box.id)!, w: box.w, h: box.h })
			for (const child of box.children) {
				draw(child)
				join(editor, box.id, child.id)
			}
		}
		draw(root)
		if (countTopics(branches) > OPEN_WHOLE) {
			for (const branch of root.children) for (const box of branch.children) putAway(editor, topicOf(editor, box.id)!)
			tidyMap(editor, root.id)
		}
	})
	return root.id as TLShapeId
}

/** A new topic growing from one, open for its words. */
export function addUnder(editor: Editor, parentId: string): void {
	const parent = topicOf(editor, parentId)
	if (!parent) return
	const id = createShapeId()
	editor.run(() => {
		editor.markHistoryStoppingPoint('add a topic')
		if (parent.props.folded) editor.updateShape({ id: parent.id, type: TOPIC_TYPE, props: { folded: false } } as never)
		const level = parent.props.level + 1
		const all = childrenOf(editor, parent.id)
		// From the middle, a new branch goes to the side with fewer.
		const onLeft = all.filter((c) => c.topic.props.side === 'left').length
		const side = parent.props.side || (onLeft < all.length - onLeft ? 'left' : 'right')
		const last = all.filter((c) => c.topic.props.side === side).at(-1)?.topic
		const size = sizeTopic(editor, blankTopic(), level)
		create(editor, id, blankTopic(), { ...size, level, side, x: side === 'left' ? parent.x - size.w - 60 : parent.x + parent.props.w + 60, y: last ? last.y + last.props.h + 1 : parent.y })
		join(editor, parent.id, id)
		tidyMap(editor, rootOf(editor, id)!.id)
		editor.select(id)
	})
	// The map closed up around it, so it may stand past the edge of what is on screen.
	const at = editor.getShapePageBounds(id)
	const seen = editor.getSafeViewportBounds()
	const z = editor.getZoomLevel()
	if (at) {
		const { x, y } = editor.pageToViewport(at.center)
		const off = (p: number, from: number, size: number, half: number) => Math.min(0, p - half - from - 40) + Math.max(0, p + half - from - size + 40)
		const dx = off(x, seen.x, seen.w, (at.w * z) / 2 + 60)
		const dy = off(y, seen.y, seen.h, (at.h * z) / 2)
		const camera = editor.getCamera()
		if (dx || dy) editor.setCamera({ x: camera.x - dx / z, y: camera.y - dy / z, z: camera.z }, { duration: 200 })
	}
	editor.setEditingShape(id)
}

/** What was typed into a topic. One left empty goes, unless something grows from it. */
export function writeTopic(editor: Editor, id: string, text: string): void {
	const topic = topicOf(editor, id)
	if (!topic) return
	const root = rootOf(editor, id)
	if (!text && !childrenOf(editor, id).length) {
		if (topic.props.level > 0) editor.deleteShapes([id as TLShapeId])
	} else if (text !== topic.props.text) {
		editor.run(() => {
			editor.markHistoryStoppingPoint('write a topic')
			// Claude's own words, changed, are the person's.
			editor.updateShape({ id, type: TOPIC_TYPE, props: { text, made: false } } as never)
		})
	} else return
	if (root) editor.run(() => tidyMap(editor, root.id))
}

/** A topic dragged takes what grows from it along. */
export function carryBranches(editor: Editor): () => void {
	let carrying = false
	return editor.sideEffects.registerAfterChangeHandler('shape', (prev, next) => {
		if (carrying || !isTopic(next) || (prev.x === next.x && prev.y === next.y) || !editor.isIn('select.translating')) return
		const chosen = new Set<string>(editor.getSelectedShapeIds())
		// Selected with what it grows from: that one carries it already, or the drag itself does.
		const moved = below(editor, next.id).topics.filter((t) => !chosen.has(t.id) && !chosenBetween(editor, t.id, next.id, chosen))
		if (!moved.length) return
		carrying = true
		try {
			editor.updateShapes(moved.map((t) => ({ id: t.id, type: TOPIC_TYPE, x: t.x + next.x - prev.x, y: t.y + next.y - prev.y })) as never)
		} finally {
			carrying = false
		}
	})
}

/** Whether another selected topic lies between a topic and one above it, and so carries it itself. */
function chosenBetween(editor: Editor, id: string, above: string, chosen: ReadonlySet<string>): boolean {
	const seen = new Set<string>()
	for (let at = parentOf(editor, id); at && at.id !== above && !seen.has(at.id); at = parentOf(editor, at.id)) {
		if (chosen.has(at.id)) return true
		seen.add(at.id)
	}
	return false
}
