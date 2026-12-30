import { atom, computed } from '@lifeboard/canvas'
import { titleCase } from '@lifeboard/node-kit'
import { AGGREGATE_KINDS, asksForTick, getTreeDef, getTreeDefs, grownFrom, liveTreeDefs, parentsOf, parseRequirements, reachFrom, RANKS, treeGraph, treeStatus, type NodeDef, type NodeStanding } from '@lifeboard/skill-tree'
import { dayOf, daysBetween, type Day } from './days'
import { AREA_RANKS, areaStanding, BRONZE, DIAMOND, knownOn, rankOf, readLog, sayStood, stateOf, stepsOn, towardsNext, xpOn, type AreaStanding, type LogEntry, type Rank, type Rules, type SkillRecord, type SkillState, type Stood } from './rules'
import { practiceFields, practiceLog, practicePauses, practiceSkills, settings, skillNotes, type SkillType, type WrittenBy } from './store'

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
	/** `branch` for a node with nothing to tick by hand: a pillar, the middle of a tree, or one its tree opens by itself. */
	type: SkillType | 'branch'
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

const infoOf = (treeId: string, def: NodeDef): SkillInfo => ({
	nodeId: def.nodeId,
	treeId,
	name: titleCase(def.name),
	icon: def.icon,
	type: asksForTick(def.requires) ? typeOf(def) : 'branch',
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

const ticks = computed('lifeboard:practice-ticks', () => {
	const trees = getTreeDefs()
	const out: Record<string, Day> = {}
	for (const [nodeId, skill] of practised.get()) {
		const day = trees[skill.treeId]?.ticked[nodeId]
		if (day) out[nodeId] = day
	}
	return out
})

/** Where every practised skill stands, by these numbers and this log: yours, or others you are trying out. */
export const recordsBy = (rules: Rules, log: readonly LogEntry[] = practiceLog.all()): Map<string, SkillRecord> => readLog(log, { rules, pauses: practicePauses.all(), ticked: ticks.get() })
const records = computed('lifeboard:practice-records', () => recordsBy(settings().rules))

export const recordOf = (nodeId: string): SkillRecord | undefined => records.get().get(nodeId)

/** A skill's XP today, less what has faded. */
export function xpOf(nodeId: string): number {
	const record = recordOf(nodeId)
	return record ? xpToday(record) : 0
}
export const xpToday = (record: SkillRecord): number => xpOn(record, today(), settings().rules, practicePauses.all())
export const rankNow = (nodeId: string): Rank => rankOf(xpOf(nodeId), settings().rules)

/** The skills whose rank these numbers would change, scoring the whole log again by them. */
export function movedBy(rules: Rules): { nodeId: string; from: Rank; to: Rank }[] {
	const next = recordsBy(rules)
	return [...practised.get().values()].flatMap(({ nodeId, type }) => {
		const record = next.get(nodeId)
		if (type !== 'physical' || !record) return []
		const [from, to] = [rankNow(nodeId), rankOf(xpOn(record, today(), rules, practicePauses.all()), rules)]
		return from === to ? [] : [{ nodeId, from, to }]
	})
}

/** How much is left of a skill since it was last practised, 0 to 1. */
export function freshOf(nodeId: string): number {
	const record = recordOf(nodeId)
	if (!record) return 0
	return skillInfo(nodeId)?.type === 'theory' ? knownOn(record, today(), practicePauses.all()) : record.xp ? xpOf(nodeId) / record.xp : 1
}

/** The days since a skill was practised, or null for never. */
export const awayFrom = (nodeId: string): number | null => {
	const from = recordOf(nodeId)?.from || recordOf(nodeId)?.lastDay
	return from ? daysBetween(from, today()) : null
}

/** The steps of momentum today began with. */
const momentum = computed('lifeboard:practice-momentum', () => stepsOn(practiceLog.all(), today(), settings().rules, practicePauses.all()))
export const momentumNow = (): number => momentum.get()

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
	return stateOf(record, !!status && status.state !== 'locked')
}

/** Bronze or above, or known. */
export const isOpen = (nodeId: string): boolean => skillState(nodeId) === 'unlocked'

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

/** A skill's rank or state in a word or two. */
export function skillLabel(nodeId: string): string {
	const type = skillInfo(nodeId)?.type
	if (type === 'branch') {
		const { skills, unlocked } = branchOf(nodeId)
		if (skills.length) return `${unlocked} of ${skills.length} unlocked`
	}
	const state = skillState(nodeId)
	if (type === 'theory' && (state === 'unlocked' || recordOf(nodeId)?.read)) return state === 'unlocked' ? 'Known' : 'Read'
	if (type === 'performance' && state === 'unlocked') return 'Done'
	if (type === 'physical' && (state === 'unlocked' || state === 'learning')) return RANKS[Math.max(state === 'unlocked' ? BRONZE : 0, rankNow(nodeId))]!
	return { locked: 'Locked', available: 'Available', learning: 'Begun', unlocked: 'Unlocked' }[state]
}

/** How far a skill was before the log, in the words of its type. */
export function stoodLabel(nodeId: string, stood: Stood): string {
	const type = skillInfo(nodeId)?.type
	return type === 'theory' ? 'Known' : type === 'performance' ? 'Done' : sayStood(stood)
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

/** The branch a skill is on, its area: the first node out from its field's middle. */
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

/** The skills with ranks in each area, in the order their trees are walked. */
const ranked = computed('lifeboard:practice-ranked', () => {
	const out = new Map<string, string[]>()
	for (const { nodeId, type } of practised.get().values()) {
		if (type !== 'physical') continue
		const area = areaOf(nodeId)
		const skills = out.get(area)
		if (skills) skills.push(nodeId)
		else out.set(area, [nodeId])
	}
	return out
})
export const rankedIn = (area: string): readonly string[] => ranked.get().get(area) ?? []

/** How an area stands, or any other lot of skills: those that have a rank count. */
export const standingOfSkills = (nodeIds: readonly string[]): AreaStanding => areaStanding(nodeIds.map(rankNow), settings().rules)

/** How far everything that grows from some nodes is, themselves included and each skill once: what another extension reads a score from. */
export interface HowFar extends AreaStanding {
	/** How far it is to the next rank, 0 to 1. */
	within: number
	/** Skills it goes by. */
	skills: number
	/** Skills never practised, which are among those at Iron. */
	untouched: number
	/** Whether any of them has been practised. */
	begun: boolean
	/** It has only things to know, so `counts` are those not known and those known. */
	theory: boolean
}

export function howFar(...nodeIds: string[]): HowFar | null {
	const all = nodeIds.length ? skillsInView(nodeIds.join('\n')) : []
	const ranked = all.filter((s) => s.type === 'physical')
	const theory = !ranked.length
	const ids = (theory ? all.filter((s) => s.type === 'theory') : ranked).map((s) => s.nodeId)
	if (!ids.length) return null
	const { rules } = settings()
	const known = ids.filter(isOpen).length
	// Something known is worth as much as a skill at Diamond, and something unknown as little as one at Iron.
	const standing = theory ? areaStanding(ids.map((_, i) => (i < known ? DIAMOND : 0)), rules) : standingOfSkills(ids)
	const untouched = ids.filter((id) => !isOpen(id) && !recordOf(id)?.xp).length
	const [from = 0, to = 100] = [rules.areas[standing.rank] ?? rules.areas.at(-1), rules.areas[standing.rank + 1]]
	return {
		...standing,
		counts: theory ? [ids.length - known, known] : standing.counts,
		within: Math.min(1, Math.max(0, (standing.score - from) / Math.max(1, to - from))),
		skills: ids.length,
		untouched,
		begun: untouched < ids.length,
		theory,
	}
}

/** What can stand for a whole area: each tree you practise, then its branches. */
export function areasToPick(): { nodeId: string; name: string; note: string }[] {
	const graph = treeGraph(getTreeDefs())
	const seen = new Set<string>()
	return [
		...fields().flatMap(({ id, name }) => {
			const nodeId = graph.rootOf.get(id)
			return nodeId ? [{ nodeId, name, note: 'The whole tree' }] : []
		}),
		...[...practised.get().values()].flatMap(({ nodeId, field }) => {
			const area = areaOf(nodeId)
			if (!area || seen.has(area)) return []
			seen.add(area)
			return [{ nodeId: area, name: nodeName(area), note: `An area of ${getTreeDef(field)?.name || field}` }]
		}),
	]
}

export const testOf = (nodeId: string): string => skillNotes(nodeId).test || treeTest(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.requires ?? '')

/** What a node is, in words: yours or the agent's, or without any its tree's. An agent's tree says which source it is from. */
export function aboutOf(nodeId: string): { about: string; by: WrittenBy; from: string } {
	const notes = skillNotes(nodeId)
	if (notes.about) return { about: notes.about, by: notes.aboutBy, from: notes.aboutFrom }
	const def = treeGraph(getTreeDefs()).nodes.get(nodeId)?.def
	return { about: def?.about ?? '', by: def?.wrote ? 'claude' : 'you', from: def?.wrote?.from ?? '' }
}

/** Who wrote the test shown for a skill, and what it is from. The tree's own is yours unless Claude's words are still in it. */
export function testWriter(nodeId: string): { by: WrittenBy; from: string } {
	const notes = skillNotes(nodeId)
	if (notes.test) return { by: notes.testBy, from: notes.testFrom }
	const def = treeGraph(getTreeDefs()).nodes.get(nodeId)?.def
	return def?.wrote && def.wrote.test === treeTest(def.requires) ? { by: 'claude', from: def.wrote.from } : { by: 'you', from: '' }
}

/** What a pillar's ring shows: how the area under it stands (`TreeSource.area`). */
export function areaRing(nodeId: string): { fraction: number; caption: string } | null {
	const skills = rankedIn(nodeId)
	if (!skills.length) return null
	const { score, rank } = standingOfSkills(skills)
	return { fraction: score / 100, caption: AREA_RANKS[rank]! }
}

/** What a skill tree is told of a node (`TreeSource.standing`): it draws the rank, and how faded it is. */
export function standing(nodeId: string): NodeStanding | null {
	const skill = practised.get().get(nodeId)
	const record = recordOf(nodeId)
	if (skill?.type === 'theory') {
		const met = !!record?.open
		return { met, have: met ? 1 : 0, need: 1, through: met, rank: null, fresh: freshOf(nodeId), caption: met ? 'Known' : record?.read ? 'Read' : 'To read', fraction: met ? 1 : record?.read ? 0.5 : 0 }
	}
	// Shown to people, it is ticked by hand on its tree, unless the log has it from before.
	if (skill?.type === 'performance' && record?.before) return { met: true, have: 1, need: 1, through: true, rank: null, fresh: 1, caption: 'Done', fraction: 1 }
	if (skill?.type !== 'physical') return null
	const { rules } = settings()
	const xp = xpOf(nodeId)
	const met = !!record?.open
	const need = rules.floors[BRONZE]!
	return {
		met,
		have: Math.min(Math.round(xp), need),
		need,
		through: met,
		rank: rankOf(xp, rules),
		fresh: record ? freshOf(nodeId) : 1,
		// Not `skillLabel`, which asks the tree, which asks this.
		caption: met || record?.xp ? RANKS[Math.max(met ? BRONZE : 0, rankOf(xp, rules))]! : '',
		fraction: towardsNext(xp, rules).fraction,
	}
}
