import { atom, computed } from '@lifeboard/canvas'
import { titleCase } from '@lifeboard/node-kit'
import { AGGREGATE_KINDS, asksForTick, getTreeDef, getTreeDefs, grownFrom, liveTreeDefs, parentsOf, parseRequirements, reachFrom, treeGraph, treeStatus, type NodeDef, type NodeStanding } from '@lifeboard/skill-tree'
import { dayOf, type Day } from './days'
import { freshnessOn, nextStop, readLog, sayState, sayStood, stateOf, waitFor, type Rules, type SkillRecord, type SkillState, type Stood } from './rules'
import { practiceFields, practiceLog, practicePauses, practiceSkills, settings, skillNotes, type Drill, type SkillType, type WrittenBy } from './store'

/**
 * Your trees as things to practise. A field is a tree you chose, with every tree hung from it, and its
 * skills are the nodes that ask for a tick by hand (`- manual:`). Where each stands is read from the log.
 */

/** Today, kept current: a skill fades and its gap ends with the days, on a page left open too. */
const now = atom<Day>('lifeboard:practice-day', dayOf())
export const today = (): Day => now.get()
export const checkDay = (): void => {
	if (now.get() !== dayOf()) now.set(dayOf())
}

export interface SkillInfo {
	nodeId: string
	treeId: string
	name: string
	icon: string
	/** `tier` for a node that ends a tier: a test of the skills it needs. `branch` for one with nothing to tick by hand: a pillar, the middle of a tree, or a node its tree opens by itself. */
	type: SkillType | 'tier' | 'branch'
}

const SHOWN_TO_PEOPLE = /\b(for|to|on|at|with|before|in front of)\b[^.;]*\b(people|persons?|audience|someone|somebody|strangers?|friends?|spectators?)\b/i
const READ_FIRST = /^\s*(read|watch|study|listen|write down|explain|know|learn about)\b/i

/** What a test asks for, going by its words: something to do cold, to know, or to show to people. */
export function typeFromTest(kind: string, test: string): SkillType {
	if (kind === 'theory' || READ_FIRST.test(test)) return 'theory'
	return SHOWN_TO_PEOPLE.test(test) ? 'performance' : 'physical'
}

/** The words of a node's `- manual:` line. */
export function treeTest(requires: string): string {
	const parsed = parseRequirements(requires)
	const manual = parsed.ok ? parsed.conditions.find((c) => c.key === 'manual') : undefined
	return typeof manual?.value === 'string' ? manual.value : ''
}

const typeOf = (def: NodeDef): SkillType => skillNotes(def.nodeId).type || typeFromTest(def.kind, treeTest(def.requires))

/**
 * The skills a keystone closes: those it needs that are done cold. One that names none closes the branch it
 * is on, back to the keystone before it. Empty for any other node.
 */
export function tierSkills(nodeId: string): string[] {
	const { nodes } = treeGraph(getTreeDefs())
	const def = nodes.get(nodeId)?.def
	if (def?.kind !== 'keystone') return []
	const parsed = parseRequirements(def.requires)
	const needs = parsed.ok ? parsed.conditions.flatMap((c) => (c.key === 'needs' ? (c.value as string[]) : [])) : []
	const out = new Set<string>()
	const add = (id: string, further: boolean) => {
		const node = nodes.get(id)?.def
		if (!node || out.has(id) || node.kind === 'keystone') return
		if (asksForTick(node.requires) && typeOf(node) === 'physical') out.add(id)
		if (further) for (const parent of parentsOf(node)) add(parent, true)
	}
	for (const id of needs.length ? needs : parentsOf(def)) add(id, !needs.length)
	return [...out]
}

const infoOf = (treeId: string, def: NodeDef): SkillInfo => ({
	nodeId: def.nodeId,
	treeId,
	name: titleCase(def.name),
	icon: def.icon,
	type: !asksForTick(def.requires) ? 'branch' : !skillNotes(def.nodeId).type && tierSkills(def.nodeId).length ? 'tier' : typeOf(def),
})

/** Every skill of the fields you practise, by node id, in the order it is reached from the middle. */
const practised = computed('lifeboard:practised-skills', () => {
	const graph = treeGraph(getTreeDefs())
	const out = new Map<string, SkillInfo & { field: string }>()
	for (const field of [...practiceFields.all()].sort((a, b) => a.at - b.at)) {
		for (const nodeId of reachFrom(graph, graph.rootOf.get(field.id) ?? '')) {
			const node = graph.nodes.get(nodeId)
			if (node && !out.has(nodeId) && asksForTick(node.def.requires)) out.set(nodeId, { ...infoOf(node.treeId, node.def), field: field.id })
		}
	}
	return out
})

export type PractisedSkill = SkillInfo & { field: string }
export const practisedSkills = (): ReadonlyMap<string, PractisedSkill> => practised.get()

/** The skills in view: those of the trees a board shows (`rootsOn`), or without one the chosen field's. */
export function skillsInView(roots = ''): PractisedSkill[] {
	const all = [...practised.get().values()]
	if (!roots) return all.filter((s) => s.field === currentField())
	const grown = grownFrom(roots)
	return all.filter((s) => grown.has(s.nodeId))
}

/** A skill, practised or not; `undefined` for a node that is gone or was never in the vault. */
export function skillInfo(nodeId: string): SkillInfo | undefined {
	const known = practised.get().get(nodeId)
	if (known) return known
	const node = treeGraph(getTreeDefs()).nodes.get(nodeId)
	return node && infoOf(node.treeId, node.def)
}

/** The fields, first added first, with the name of their tree. */
export const fields = (): { id: string; name: string }[] =>
	[...practiceFields.all()]
		.sort((a, b) => a.at - b.at)
		.flatMap(({ id }) => {
			const tree = getTreeDef(id)
			return tree && !tree.deleted ? [{ id, name: tree.name || id }] : []
		})

/** The field in view, on this device. The first one, unless you chose another. */
const chosenField = atom<string>('lifeboard:practice-field', '')
export const chooseField = (id: string): void => void chosenField.set(id)
export const currentField = (): string => fields().find((f) => f.id === chosenField.get())?.id ?? fields()[0]?.id ?? ''

/** Trees that could be a field: confirmed, with something in them or hung from them to practise. */
export function treesToPractise(): { id: string; name: string; skills: number }[] {
	const graph = treeGraph(getTreeDefs())
	return liveTreeDefs()
		.filter((tree) => !tree.draft && !practiceFields.one(tree.treeId))
		.map((tree) => ({
			id: tree.treeId,
			name: tree.name || tree.treeId,
			skills: [...reachFrom(graph, graph.rootOf.get(tree.treeId) ?? '')].filter((id) => asksForTick(graph.nodes.get(id)?.def.requires ?? '')).length,
		}))
		.filter((tree) => tree.skills > 0)
		.sort((a, b) => a.name.localeCompare(b.name))
}

/** Where every practised skill stands. */
const records = computed('lifeboard:practice-records', () => {
	const skills = practised.get()
	const trees = getTreeDefs()
	const graph = treeGraph(trees)
	const ticked: Record<string, Day> = {}
	for (const [nodeId, skill] of skills) {
		const day = trees[skill.treeId]?.ticked[nodeId]
		if (day) ticked[nodeId] = day
	}
	return readLog(practiceLog.all(), {
		rules: settings().rules,
		pauses: practicePauses.all(),
		ticked,
		parentsOf: (nodeId) => {
			const node = graph.nodes.get(nodeId)
			return node ? parentsOf(node.def) : []
		},
	})
})

export const recordOf = (nodeId: string): SkillRecord | undefined => records.get().get(nodeId)
export const freshOf = (nodeId: string): number => {
	const record = recordOf(nodeId)
	return record ? freshnessOn(record, today(), settings().rules, practicePauses.all()) : 0
}
export const waitOf = (nodeId: string): number => waitFor(recordOf(nodeId), today(), settings().rules)

/** What a skill's tree has it as: locked, in reach, or done. */
const treeState = (nodeId: string) => {
	const skill = skillInfo(nodeId)
	return skill && treeStatus(null, skill.treeId).get(nodeId)
}

export function skillState(nodeId: string): SkillState {
	const status = treeState(nodeId)
	const record = recordOf(nodeId)
	// Ticked by hand in a tree you don't practise, it has no record here.
	if (!record && status?.state === 'unlocked') return 'unlocked'
	return stateOf(record, !!status && status.state !== 'locked', settings().rules)
}

/** Unlocked, solid or mastered. */
export const isOpen = (nodeId: string): boolean => ['unlocked', 'solid', 'mastered'].includes(skillState(nodeId))

/** What grows from a node, in every tree hung there: its skills in the order they are reached, how many are unlocked, and those in reach. */
export function branchOf(nodeId: string): { skills: string[]; unlocked: number; inReach: string[] } {
	const graph = treeGraph(getTreeDefs())
	const skills = [...reachFrom(graph, nodeId)].filter((id) => {
		const kind = graph.nodes.get(id)!.def.kind
		return id !== nodeId && kind !== 'root' && !AGGREGATE_KINDS.includes(kind)
	})
	const stateOfNode = (id: string) => treeStatus(null, graph.nodes.get(id)!.treeId).get(id)?.state
	return { skills, unlocked: skills.filter((id) => stateOfNode(id) === 'unlocked').length, inReach: skills.filter((id) => stateOfNode(id) === 'available') }
}

/** What a node asks for besides the nodes before it, as its tree counts it. */
export const conditionsOf = (nodeId: string) => (treeState(nodeId)?.conditions ?? []).filter((c) => !c.prerequisite)

/** A skill's state in words, `2 of 3` while it is being learnt. */
export function skillLabel(nodeId: string): string {
	const type = skillInfo(nodeId)?.type
	if (type === 'branch') {
		const { skills, unlocked } = branchOf(nodeId)
		if (skills.length) return `${unlocked} of ${skills.length} unlocked`
	}
	const record = recordOf(nodeId)
	if (type === 'tier' && record?.open) return 'Passed'
	const state = skillState(nodeId)
	if (type === 'theory' && (state === 'unlocked' || record?.read)) return state === 'unlocked' ? 'Known' : 'Read'
	return sayState(state, record?.passes ?? 0, settings().rules)
}

/** How far a skill was before the log, in the words of its type. */
export function stoodLabel(nodeId: string, stood: Stood): string {
	const type = skillInfo(nodeId)?.type
	return type === 'theory' ? 'Known' : type === 'tier' ? 'Passed' : type === 'performance' ? 'Done' : sayStood(stood)
}

/** What a skill still waits for: the names of the nodes that must be unlocked first. */
export function missingFor(nodeId: string): string[] {
	const skill = skillInfo(nodeId)
	const def = skill && treeGraph(getTreeDefs()).nodes.get(nodeId)?.def
	const parsed = def && parseRequirements(def.requires)
	if (!parsed?.ok) return []
	return parsed.conditions
		.flatMap((c) => (c.key === 'node' || c.key === 'needs' ? (c.value as string[]) : []))
		.filter((id) => {
			const node = treeGraph(getTreeDefs()).nodes.get(id)
			const status = node && treeStatus(null, node.treeId).get(id)
			return !status || (status.state !== 'unlocked' && !status.standing?.through)
		})
}

export const nodeName = (nodeId: string): string => titleCase(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.name ?? '') || nodeId

/** The nodes a skill grows from and those that grow from it, for walking the tree. */
export function around(nodeId: string): { from: string[]; to: string[] } {
	const graph = treeGraph(getTreeDefs())
	const def = graph.nodes.get(nodeId)?.def
	return {
		from: def ? parentsOf(def).filter((id) => graph.nodes.has(id)) : [],
		to: [...new Set([...graph.prerequisites, ...graph.mounts].filter((e) => e.from === nodeId).map((e) => e.to))],
	}
}

/** The branch a skill is on: the first node out from its field's middle. */
const areas = computed('lifeboard:practice-areas', () => {
	const graph = treeGraph(getTreeDefs())
	const out = new Map<string, string>()
	for (const field of practiceFields.all()) {
		const root = graph.rootOf.get(field.id) ?? ''
		const first = [...graph.prerequisites, ...graph.mounts, ...graph.loose].filter((e) => e.from === root).map((e) => e.to)
		// Nearest branch first, so a skill two branches lead to is under the one it is closest to.
		let edge = [...new Set(first)].map((id) => ({ id, area: id }))
		while (edge.length) {
			const next: typeof edge = []
			for (const { id, area } of edge) {
				if (out.has(id) || id === root) continue
				out.set(id, area)
				for (const to of around(id).to) next.push({ id: to, area })
			}
			edge = next
		}
	}
	return out
})
export const areaOf = (nodeId: string): string => areas.get().get(nodeId) ?? ''

export const testOf = (nodeId: string): string => skillNotes(nodeId).test || treeTest(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.requires ?? '')

/** Who wrote the test shown for a skill, and what it is from. The tree's own is yours unless Claude's words are still in it. */
export function testWriter(nodeId: string): { by: WrittenBy; from: string } {
	const notes = skillNotes(nodeId)
	if (notes.test) return { by: notes.testBy, from: notes.testFrom }
	const def = treeGraph(getTreeDefs()).nodes.get(nodeId)?.def
	return def?.wrote && def.wrote.test === treeTest(def.requires) ? { by: 'claude', from: def.wrote.from } : { by: 'you', from: '' }
}

/** What to work on when nobody has written a drill: how to practise, not what, so it fits any skill. */
export const PLAIN_DRILL: Drill = {
	steps: ['Go through it slowly with the source open, until you no longer need to look.', 'Ten at an even pace. Check each one.', 'Ten at the pace you would really use.'],
	from: '',
	by: 'claude',
}
export const drillOf = (nodeId: string): Drill => skillNotes(nodeId).drill ?? PLAIN_DRILL

/** What a skill tree is told of a node (`TreeSource.standing`): it draws the passes, and how faded they are. */
export function standing(nodeId: string): NodeStanding | null {
	const skill = practised.get().get(nodeId)
	const record = recordOf(nodeId)
	if (skill?.type === 'tier') {
		const met = !!record?.open
		return { met, have: met ? 1 : 0, need: 1, through: !!record?.through, level: 0, fresh: 1, caption: met ? 'Passed' : 'Tier test', fraction: met ? 1 : 0 }
	}
	if (skill?.type === 'theory') {
		const met = !!record?.open
		return { met, have: met ? 1 : 0, need: 1, through: !!record?.through, level: 0, fresh: freshOf(nodeId), caption: met ? 'Known' : record?.read ? 'Read' : 'To read', fraction: met ? 1 : record?.read ? 0.5 : 0 }
	}
	// Shown to people, it is ticked by hand on its tree, unless the log has it from before.
	if (skill?.type === 'performance' && record?.before) return { met: true, have: 1, need: 1, through: true, level: 0, fresh: 1, caption: 'Done', fraction: 1 }
	if (skill?.type !== 'physical') return null
	const { rules } = settings()
	const passes = record?.passes ?? 0
	const stop = nextStop(passes, rules)
	return {
		met: !!record?.open,
		have: Math.min(passes, rules.unlock),
		need: rules.unlock,
		through: !!record?.through,
		level: passes >= rules.master ? 2 : passes >= rules.solid ? 1 : 0,
		fresh: freshOf(nodeId),
		caption: captionOf(record, rules),
		// Unlocked with passes lost since: its ring is full of what it needed, not of what is left.
		fraction: record?.open && passes < rules.unlock ? 1 : (stop?.fraction ?? 1),
	}
}

const captionOf = (record: SkillRecord | undefined, rules: Rules): string =>
	record?.open ? sayState(stateOf(record, true, rules), record.passes, rules) : `${record?.passes ?? 0} of ${rules.unlock}`

