import { citeLink } from '@lifeboard/library'
import { defineOperation, fail, ok, type RegisteredOperation } from '@lifeboard/node-kit'
import { getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { makeMap, makeSlides } from './make'
import { parseSlides } from './slides'
import { countTopics, type Topic } from './topics/map'

/** A skill by its id or its name. */
export function skillId(asked: string): string | undefined {
	const { nodes } = treeGraph(getTreeDefs())
	const want = asked.trim().toLowerCase()
	if (nodes.has(asked.trim())) return asked.trim()
	return [...nodes].find(([, { def }]) => def.name.trim().toLowerCase() === want)?.[0]
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** The branches of a mind map in some JSON, or what is wrong with it. */
export function parseTopics(json: string, byClaude: boolean): Topic[] | string {
	let raw: unknown
	try {
		raw = JSON.parse(json)
	} catch (error) {
		return `topics isn't JSON: ${error instanceof Error ? error.message : String(error)}`
	}
	if (!Array.isArray(raw) || !raw.length) return 'topics must be a list with at least one branch.'
	const problems: string[] = []
	const read = (list: unknown[], at: string): Topic[] =>
		list.map((r, i) => {
			const t = (r && typeof r === 'object' ? r : { text: r }) as Record<string, unknown>
			const text = str(t.text)
			const here = text || `${at}, topic ${i + 1}`
			if (!text) problems.push(`${here} has no text.`)
			const cited = str(t.link) ? citeLink(str(t.link)) : null
			if (str(t.link) && !cited) problems.push(`${here}: "${str(t.link)}" opens nothing. Use a link that library.read gave you.`)
			const nodeId = str(t.skill) ? skillId(str(t.skill)) : ''
			if (nodeId === undefined) problems.push(`${here}: no skill is called "${str(t.skill)}".`)
			const children = Array.isArray(t.children) ? read(t.children, here) : []
			const from = str(t.from) || (cited?.from ?? '')
			// A heading needs no source of its own. A topic that says something does.
			return { text, from, link: cited?.link ?? '', nodeId: nodeId ?? '', made: byClaude && !from && !nodeId && !children.length, children }
		})
	const topics = read(raw, 'The map')
	return problems.length ? problems.join(' ') : topics
}

const SKILL = { type: 'string', description: 'The skill it is about, by name or node id, if it is about one. Its window then lists the board.' } as const
const noBoard = 'The board could not be opened.'

export const studyOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'slides.make',
		title: 'Make slides',
		description:
			'Makes a new board of slides and opens it: one frame to a slide, in reading order, holding ordinary text the user can edit. Read the pages first (library.find, then library.read) and link each slide to its page: one without a source is marked for the user as added by you. The first slide has a title and at most one line. Every other makes one point, in up to five short ones or a few lines. The user shows them with Present. Change a slide later with the ordinary board operations.',
		params: {
			name: { type: 'string', description: 'The name of the board, in title case.', required: true },
			slides: { type: 'string', description: 'JSON, a list: [{"title": "…", "points": ["…"], "text": "…", "link": "#/library/read/…/28"}]. points or text, or both. **bold** works.', required: true },
			skill: SKILL,
		},
		run: async (ctx, { name, slides: json, skill }) => {
			const slides = parseSlides(json)
			if (typeof slides === 'string') return fail(slides)
			const nodeId = skill ? skillId(skill) : ''
			if (nodeId === undefined) return fail(`No skill is called "${skill}".`)
			const made = await makeSlides(name.trim() || slides[0]!.title, slides, nodeId, !!ctx.agent)
			if (!made) return fail(noBoard)
			return ok({ board: made.board.id, slides: slides.length, ...(made.tooLong.length ? { runOffTheSlide: made.tooLong, next: 'Shorten these.' } : {}) })
		},
	}),
	defineOperation({
		id: 'mindmap.make',
		title: 'Make a mind map',
		description:
			'Makes a new board with a mind map and opens it: the name in the middle, branches to both sides, and topics growing from them. Each topic is a card the user can edit, move and fold. Three to eight branches, a few words to a topic. Give the topics that say something the link of the page they are from, as library.read gave it: one without a source is marked for the user as added by you. A topic that is a skill on one of the trees names it in skill.',
		params: {
			name: { type: 'string', description: 'What the map is about, in title case. It stands in the middle and names the board.', required: true },
			topics: { type: 'string', description: 'JSON, the branches: [{"text": "…", "children": [{"text": "…", "link": "#/library/read/…/28"}, {"text": "…", "skill": "…"}]}]. children go as deep as you need.', required: true },
			skill: SKILL,
		},
		run: async (ctx, { name, topics: json, skill }) => {
			const topics = parseTopics(json, !!ctx.agent)
			if (typeof topics === 'string') return fail(topics)
			const nodeId = skill ? skillId(skill) : ''
			if (nodeId === undefined) return fail(`No skill is called "${skill}".`)
			const board = await makeMap(name.trim() || 'Mind Map', topics, nodeId)
			return board ? ok({ board: board.id, topics: countTopics(topics) }) : fail(noBoard)
		},
	}),
]
