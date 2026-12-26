import { defineOperation, fail, newRecordId, ok, type JsonValue, type RegisteredOperation } from '@lifeboard/node-kit'
import { getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { blankDraft, problemWith } from './entryDraft'
import { isDay } from './days'
import { sayQuiz, sayResult, type LogItem } from './rules'
import { openSkill } from './session'
import { branchOf, conditionsOf, drillOf, fields, freshOf, missingFor, nodeName, practisedSkills, recordOf, skillInfo, skillLabel, skillState, testOf, testWriter, today, waitOf } from './skills'
import { editSkill, notesOf, practiceLog, practiceNotes, putInList, settings, skillNotes, skillsIn } from './store'

/** Practice for the agent: it reads where you stand, writes down what you say you did, and proposes tests and drills. */

/** Every practised skill by name, with its id after it when two share one. */
export function skillChoices(): { label: string; nodeId: string }[] {
	const skills = [...practisedSkills().values()]
	const count = new Map<string, number>()
	for (const s of skills) count.set(s.name, (count.get(s.name) ?? 0) + 1)
	return skills.map((s) => ({ nodeId: s.nodeId, label: count.get(s.name)! > 1 ? `${s.name} (${s.nodeId})` : s.name }))
}

/** A practised skill by its label, its name or its id. */
export const findSkill = (asked: string): string | undefined => {
	const want = asked.trim()
	const all = skillChoices()
	return (practisedSkills().has(want) ? want : undefined) ?? (all.find((s) => s.label === want) ?? all.find((s) => s.label.toLowerCase() === want.toLowerCase()))?.nodeId
}

/** Any node, a pillar or the middle of a tree too: by its id, as the agent is told of an open window. */
const findNode = (asked: string): string | undefined => findSkill(asked) ?? (skillInfo(asked.trim()) ? asked.trim() : undefined)

/** Why a name found nothing, with the names nearest to it. */
function noSkill(asked: string): string {
	const words = asked.toLowerCase().split(/\W+/).filter((w) => w.length > 2)
	const near = skillChoices().filter((s) => words.some((w) => s.label.toLowerCase().includes(w))).slice(0, 12)
	return `No practised skill "${asked}".${near.length ? ` Close: ${near.map((s) => s.label).join(', ')}.` : ' practice.read with find searches them.'}`
}

const SKILL = { type: 'string', description: 'The skill, by name or node id.', required: true } as const

const brief = (nodeId: string): JsonValue => ({ id: nodeId, name: nodeName(nodeId), standing: skillLabel(nodeId) })

export const openOperation = defineOperation({
	id: 'practice.skill.open',
	title: 'Open a skill to practise',
	description: 'Opens the window of a skill the person practises: its passes, test, drill, notes and recordings.',
	params: { skill: { ...SKILL, liveChoices: () => skillChoices().map((s) => s.label) } },
	readOnly: true,
	run: async (_ctx, { skill }) => {
		const nodeId = findSkill(skill)
		if (!nodeId) return fail(noSkill(skill))
		openSkill(nodeId)
		return ok({ opened: nodeId, name: nodeName(nodeId) })
	},
})

export const practiceOperations: readonly RegisteredOperation[] = [
	openOperation,
	defineOperation({
		id: 'practice.read',
		title: 'Read practice',
		description:
			'Where the user stands in what they practise. With skill: everything about it, its passes and results, test, drill, notes and what comes first. With find: the practised skills whose names match. With neither: what they are working on, the queue and the latest entries of the log.',
		params: {
			skill: { type: 'string', description: 'One skill, by name or node id.' },
			find: { type: 'string', description: 'Words in a skill’s name.' },
		},
		readOnly: true,
		run: async (_ctx, { skill, find }) => {
			if (find) return ok({ skills: skillChoices().filter((s) => s.label.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 50).map((s) => brief(s.nodeId)) })
			if (!skill) {
				const log = [...practiceLog.all()].sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at)
				return ok({
					today: today(),
					trees: fields().map((f) => f.name),
					workingOn: skillsIn('working').map(brief),
					queue: skillsIn('queue').map(brief),
					latest: log.slice(0, 8).map((e) => ({ day: e.day, minutes: e.minutes, skills: e.items.map((i) => i.name), note: e.note })),
				})
			}
			const nodeId = findNode(skill)
			const info = nodeId && skillInfo(nodeId)
			if (!info) return fail(noSkill(skill))
			const record = recordOf(info.nodeId)
			const { by, from } = testWriter(info.nodeId)
			const drill = drillOf(info.nodeId)
			const notes = skillNotes(info.nodeId)
			return ok({
				id: info.nodeId,
				name: info.name,
				type: info.type,
				standing: skillLabel(info.nodeId),
				passes: record?.passes ?? 0,
				...(record?.open ? { fresh: Math.round(freshOf(info.nodeId) * 100) / 100 } : {}),
				...(info.type === 'theory' ? { read: record?.read || 'not yet' } : { nextPassCountsInDays: waitOf(info.nodeId) }),
				comesFirst: missingFor(info.nodeId),
				...(notes.about ? { about: notes.about, ...(notes.aboutBy === 'claude' ? { aboutFrom: notes.aboutFrom || 'made up' } : {}) } : {}),
				...(info.type === 'branch'
					? { needs: conditionsOf(info.nodeId).map((c) => `${c.label}: ${c.have} of ${c.need}`), inReach: branchOf(info.nodeId).inReach.slice(0, 20).map(nodeName) }
					: {
							test: testOf(info.nodeId),
							...(by === 'claude' ? { testFrom: from || 'made up' } : {}),
							drill: { steps: drill.steps, from: drill.from || (drill.by === 'claude' ? 'made up' : '') },
						}),
				results: (record?.results ?? []).slice(0, 10).map((r) => `${r.day}: ${info.type === 'theory' ? sayQuiz(r) : sayResult(r)}`),
				notes: notesOf(info.nodeId).slice(0, 20).map((n) => `${n.day}: ${n.text}`),
			})
		},
	}),
	defineOperation({
		id: 'practice.log',
		title: 'Write practice in the log',
		description:
			'Writes down practice the user says they did, for example "20 minutes on the pass this morning, 9 clean out of my first ten". Only what they said: never guess a result, and ask when a skill could be one of several. The user can edit the entry.',
		params: {
			minutes: { type: 'number', description: 'How long it took, in minutes.', required: true },
			skills: { type: 'string[]', description: 'The skills practised, by name or node id.' },
			read: { type: 'string[]', description: 'Theory skills whose pages they read, by name or node id.' },
			cold: { type: 'string[]', description: 'Cold tests, each as "skill: clean tries", e.g. "Classic Pass: 9". Only when the user counted their first tries of the day.' },
			note: { type: 'string', description: 'What they said about it, in their own words.' },
			day: { type: 'string', description: 'The day, YYYY-MM-DD. Today when left out.' },
		},
		run: async (_ctx, args) => {
			const { tries } = settings().rules
			const items: LogItem[] = []
			const cold = new Set<string>()
			for (const line of args.cold ?? []) {
				const match = /^(.*?)\s*:\s*(\d+)/.exec(line)
				const nodeId = match && findSkill(match[1]!)
				if (!match) return fail(`"${line}" isn't "skill: clean tries".`)
				if (!nodeId) return fail(noSkill(match[1]!))
				if (skillInfo(nodeId)?.type !== 'physical') return fail(`${nodeName(nodeId)} isn't tested cold. Leave it in skills.`)
				const clean = Number(match[2])
				if (clean > tries) return fail(`A cold test is ${tries} tries, so ${clean} can't be clean.`)
				cold.add(nodeId)
				items.push({ nodeId, name: nodeName(nodeId), kind: skillState(nodeId) === 'locked' ? 'testout' : 'cold', tries: '1'.repeat(clean) + '0'.repeat(tries - clean) })
			}
			for (const asked of args.read ?? []) {
				const nodeId = findSkill(asked)
				if (!nodeId) return fail(noSkill(asked))
				if (skillInfo(nodeId)?.type !== 'theory') return fail(`${nodeName(nodeId)} isn't theory. Leave it in skills.`)
				cold.add(nodeId)
				items.push({ nodeId, name: nodeName(nodeId), kind: 'read' })
			}
			for (const asked of args.skills ?? []) {
				const nodeId = findSkill(asked)
				if (!nodeId) return fail(noSkill(asked))
				if (!cold.has(nodeId)) items.push({ nodeId, name: nodeName(nodeId), kind: 'free' })
			}
			const day = args.day ?? today()
			const draft = { ...blankDraft(), day, minutes: String(args.minutes), items, note: args.note ?? '' }
			const problem = isDay(day) ? problemWith(draft) : 'Write the day as YYYY-MM-DD.'
			if (problem) return fail(problem)
			const id = newRecordId()
			practiceLog.put({ id, kind: 'free', by: 'claude', at: Date.now(), day, minutes: Math.min(1440, Math.round(args.minutes)), items, note: draft.note.trim() })
			return ok({ logged: id, day, skills: items.map((i) => brief(i.nodeId)), correct: 'The user can change or delete it in the practice log.' })
		},
	}),
	defineOperation({
		id: 'practice.note',
		title: 'Add a note to a skill',
		description: 'Adds something the user said or asked you to keep to the notes of one skill.',
		params: { skill: SKILL, text: { type: 'string', description: 'The note.', required: true } },
		run: async (_ctx, { skill, text }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			if (!text.trim()) return fail('The note is empty.')
			practiceNotes.put({ id: newRecordId(), nodeId, day: today(), at: Date.now(), text: text.trim(), files: [] })
			return ok({ noted: nodeName(nodeId) })
		},
	}),
	defineOperation({
		id: 'practice.list',
		title: 'Put a skill on a list',
		description: 'Puts a skill in what the user is working on or in the queue for later, or takes it off both. Only when they ask.',
		params: { skill: SKILL, list: { type: 'string', description: 'Which list, or none to take it off.', required: true, choices: ['working', 'queue', 'none'] } },
		run: async (_ctx, { skill, list }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			putInList(nodeId, list === 'none' ? '' : (list as 'working' | 'queue'))
			return ok({ workingOn: skillsIn('working').map(brief), queue: skillsIn('queue').map(brief) })
		},
	}),
	defineOperation({
		id: 'practice.teach',
		title: 'Write a description, a test or a drill for a skill',
		description:
			'Proposes a description, a test or a drill for one skill, or several of them together, which the user accepts or rejects. A description says in a sentence or three what the skill is and what it is for, and any node can have one: give a pillar or the middle of a tree by its id. A test says what counts as one clean try. A drill is two to six steps. Read the pages that teach the skill first (library.find, library.read) and say in source where it comes from. One without a source is marked for the user as made up.',
		params: {
			skill: SKILL,
			about: { type: 'string', description: 'What it is, in one to three sentences.' },
			test: { type: 'string', description: 'What counts as clean, in a sentence.' },
			drill: { type: 'string[]', description: 'The steps of the drill, in order.' },
			harder: { type: 'string', description: 'What to do when it gets easy.' },
			shorter: { type: 'string', description: 'A shorter drill for once the skill is solid.' },
			source: { type: 'string', description: 'Where it comes from, e.g. "Card College 3, p. 495". Leave it out for your own words.' },
		},
		propose: (_ctx, { skill, about, test, drill, harder, shorter, source }) => {
			const nodeId = findNode(skill)
			if (!nodeId) return { refuse: noSkill(skill) }
			const changes = [
				...(about?.trim() ? [`What it is: ${about.trim()}`] : []),
				...(test?.trim() ? [`Test: ${test.trim()}`] : []),
				...(drill ?? []).filter((s) => s.trim()).map((s, i) => `Drill ${i + 1}: ${s.trim()}`),
				...(harder?.trim() ? [`Harder: ${harder.trim()}`] : []),
				...(shorter?.trim() ? [`Once it is solid: ${shorter.trim()}`] : []),
			]
			if (!changes.length) return { refuse: 'Give a description, a test or a drill.' }
			if (skillInfo(nodeId)?.type === 'branch' && changes.length > (about?.trim() ? 1 : 0)) return { refuse: `${nodeName(nodeId)} has nothing to tick by hand, so it takes a description and no test or drill.` }
			return { title: nodeName(nodeId), changes: [...changes, source?.trim() ? `From ${source.trim()}` : 'Not from a source'] }
		},
		run: async (_ctx, { skill, about, test, drill, harder, shorter, source }) => {
			const nodeId = findNode(skill)
			if (!nodeId) return fail(noSkill(skill))
			const from = source?.trim() ?? ''
			const steps = (drill ?? []).map((s) => s.trim()).filter(Boolean)
			editSkill(nodeId, {
				...(about?.trim() ? { about: about.trim(), aboutBy: 'claude', aboutFrom: from } : {}),
				...(test?.trim() ? { test: test.trim(), testBy: 'claude', testFrom: from } : {}),
				...(steps.length ? { drill: { steps, from, by: 'claude' } } : {}),
				...(harder?.trim() ? { harder: harder.trim() } : {}),
				...(shorter?.trim() ? { shorter: shorter.trim() } : {}),
			})
			return ok({ skill: nodeName(nodeId), about: skillNotes(nodeId).about, test: testOf(nodeId), drill: skillNotes(nodeId).drill?.steps ?? [] })
		},
	}),
]

/** What the agent is told of a skill whose window is open. */
export function skillContext(nodeId: string): string | null {
	const node = treeGraph(getTreeDefs()).nodes.get(nodeId)
	return node ? `skill: ${node.def.name} (${nodeId}), ${skillLabel(nodeId)}` : null
}
