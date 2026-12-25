import { drillOf, freshOf, practisedSkills, recordOf, skillInfo, skillState, tierSkills, today, waitOf } from './skills'
import { skillNotes, skillsIn, type SkillType, type Step } from './store'

/** What the planner knows of a skill. Pure below this, so the plan can be tested without a tree. */
export interface PlanSkill {
	nodeId: string
	/** Unlocked, solid or mastered. */
	open: boolean
	/** Whether a pass can count today. */
	ready: boolean
	fresh: number
	more: boolean
	drill: readonly string[]
}

export interface PlanInput {
	working: readonly PlanSkill[]
	/** Unlocked skills not being worked on. */
	open: readonly PlanSkill[]
	/** What to start when nothing is being worked on: the queue, then what is in reach. */
	next: readonly PlanSkill[]
}

/** The most faded first, those you asked to see more often sooner. */
export const byFaded = (a: PlanSkill, b: PlanSkill): number => a.fresh - (a.more ? 0.3 : 0) - (b.fresh - (b.more ? 0.3 : 0))

const COLD = 2
const REFRESH = 2

/**
 * A guided session of so many minutes: cold tests first, while they are still cold, then the drills of
 * what you are working on, a refresh of what has faded most, and a minute for notes.
 */
export function planSession(minutes: number, { working, open, next }: PlanInput): Step[] {
	const size = minutes >= 40 ? 2 : minutes >= 20 ? 1 : 0
	const focus = (working.length ? working : next).slice(0, size + 1)
	const faded = [...open].sort(byFaded)
	const cold = [...focus.filter((s) => s.ready), ...faded.filter((s) => s.ready)].slice(0, [2, 3, 5][size])
	const refresh = faded.filter((s) => !cold.includes(s)).slice(0, [0, 1, 3][size])

	const steps: Step[] = cold.map((s) => ({ kind: 'cold', nodeId: s.nodeId, minutes: COLD, text: '' }))
	let left = minutes - cold.length * COLD - refresh.length * REFRESH - 1
	// Every skill in focus gets its first drill step before any gets its second.
	const drills = Array.from({ length: Math.max(0, ...focus.map((s) => s.drill.length)) }, (_, i) => focus.flatMap((s) => (s.drill[i] ? [{ nodeId: s.nodeId, text: s.drill[i]! }] : []))).flat()
	const work = drills.slice(0, Math.max(0, left)).sort((a, b) => focus.findIndex((s) => s.nodeId === a.nodeId) - focus.findIndex((s) => s.nodeId === b.nodeId))
	for (const [i, step] of work.entries()) {
		const share = Math.max(1, Math.round(left / (work.length - i)))
		steps.push({ kind: 'work', ...step, minutes: share })
		left -= share
	}
	steps.push(...refresh.map((s): Step => ({ kind: 'refresh', nodeId: s.nodeId, minutes: REFRESH, text: '' })))
	if (steps.length) steps.push({ kind: 'note', nodeId: '', minutes: 1, text: '' })
	return steps
}

const isOpen = (nodeId: string): boolean => ['unlocked', 'solid', 'mastered'].includes(skillState(nodeId))

const planSkill = (nodeId: string): PlanSkill => ({
	nodeId,
	open: isOpen(nodeId),
	ready: waitOf(nodeId) === 0,
	fresh: freshOf(nodeId),
	more: skillNotes(nodeId).more,
	drill: drillOf(nodeId).steps,
})

/** The skills of a field, sorted into what a plan needs. Only what is done rather than known or performed. */
export function planInput(field: string): PlanInput {
	const all = [...practisedSkills().values()].filter((s) => s.field === field && s.type === 'physical').map((s) => s.nodeId)
	const inField = new Set(all)
	const working = skillsIn('working').filter((id) => inField.has(id))
	const reach = all.filter((id) => ['available', 'learning'].includes(skillState(id)))
	const queued = skillsIn('queue').filter((id) => reach.includes(id))
	return {
		working: working.map(planSkill),
		open: all.map(planSkill).filter((s) => s.open && !working.includes(s.nodeId)),
		// What was begun comes before what wasn't.
		next: [...new Set([...queued, ...reach.filter((id) => skillState(id) === 'learning'), ...reach])].slice(0, 3).map(planSkill),
	}
}

export const minutesOf = (steps: readonly Step[]): number => steps.reduce((n, s) => n + s.minutes, 0)

/** One skill alone: its cold test if a pass can count today, then its drill. */
export function planSkillSession(nodeId: string): Step[] {
	const skill = planSkill(nodeId)
	return [
		...(skill.ready ? [{ kind: 'cold' as const, nodeId, minutes: COLD, text: '' }] : []),
		...skill.drill.map((text) => ({ kind: 'work' as const, nodeId, minutes: 2, text })),
		{ kind: 'note', nodeId: '', minutes: 1, text: '' },
	]
}

export const coldStep = (nodeId: string, testOut = false): Step => ({ kind: testOut ? 'testout' : 'cold', nodeId, minutes: COLD, text: '' })

/* ------------------------------------------------------------------------------------------- reviews */

export const REVIEW_LENGTHS = { 10: 3, 20: 6, 40: 12 } as const
export type ReviewLength = keyof typeof REVIEW_LENGTHS
export type ReviewKind = Extract<SkillType, 'physical' | 'theory'> | 'both'

/** What could be reviewed in a field, the most faded first. Only skills that are yours, and never one you perform. */
export const reviewable = (field: string, kind: ReviewKind): string[] =>
	[...practisedSkills().values()]
		.filter((s) => s.field === field && (kind === 'both' ? s.type === 'physical' || s.type === 'theory' : s.type === kind) && isOpen(s.nodeId))
		.map((s) => planSkill(s.nodeId))
		.sort(byFaded)
		.map((s) => s.nodeId)

const testedToday = (nodeId: string): boolean => recordOf(nodeId)?.lastCold === today()

/** A review of these skills: something known is said from memory, something done is done cold while it still can be today. */
export const planReview = (nodeIds: readonly string[], minutes: number): Step[] =>
	nodeIds.map((nodeId) => ({
		kind: skillInfo(nodeId)?.type === 'theory' ? 'recall' : testedToday(nodeId) ? 'refresh' : 'cold',
		nodeId,
		minutes: Math.max(1, Math.round(minutes / nodeIds.length)),
		text: '',
	}))

/* ---------------------------------------------------------------------------------------- tier tests */

/** How many of a tier's skills its test picks. */
export const TIER_PICKS = 3

/** The cold tests of a tier test, on skills picked at random. Null when too few are still cold today. */
export function planTierTest(nodeId: string, random: () => number = Math.random): Step[] | null {
	const all = tierSkills(nodeId)
	const cold = all.filter((id) => !testedToday(id))
	const need = Math.min(TIER_PICKS, all.length)
	if (!need || cold.length < need) return null
	const picked: string[] = []
	while (picked.length < need) picked.push(...cold.splice(Math.floor(random() * cold.length), 1))
	return picked.map((id) => coldStep(id, skillState(id) === 'locked'))
}
