import { stepOf, exercisesOf } from './exercises'
import { awayFrom, freshOf, isOpen, type PractisedSkill } from './skills'
import { skillNotes, type SkillType, type Step } from './store'

export const minutesOf = (steps: readonly Step[]): number => steps.reduce((n, s) => n + s.minutes, 0)

export type ReviewKind = Extract<SkillType, 'physical' | 'theory'> | 'both'

/** The skills of these that are yours, left longest first, with those you asked to see more often a while sooner. Never one you perform. */
export const leftLongest = (skills: readonly PractisedSkill[], kind: ReviewKind = 'physical'): string[] =>
	skills
		.filter((s) => (kind === 'both' ? s.type === 'physical' || s.type === 'theory' : s.type === kind) && isOpen(s.nodeId))
		.map(({ nodeId }) => ({ nodeId, away: (awayFrom(nodeId) ?? 0) + (skillNotes(nodeId).more ? 14 : 0), fresh: freshOf(nodeId) }))
		.sort((a, b) => b.away - a.away || a.fresh - b.fresh)
		.map((s) => s.nodeId)

/** One set of a skill, to see how it is: of its first exercise, or its own test. */
export const oneSet = (nodeId: string): Step => stepOf(nodeId, exercisesOf(nodeId)[0], 1)

/** So many minutes over these skills, one set of each. */
export const planReview = (nodeIds: readonly string[], minutes: number): Step[] => nodeIds.map((id) => ({ ...oneSet(id), minutes: Math.max(1, Math.round(minutes / nodeIds.length)) }))

/** The skills each `revise` step of a routine comes to: left longest, not in the routine already, and none you swapped `out`. */
export function picksFor(steps: readonly Step[], skills: readonly PractisedSkill[], out: readonly string[] = []): Map<number, string[]> {
	const taken = new Set([...steps.map((s) => s.nodeId), ...out])
	const next = leftLongest(skills).filter((id) => !taken.has(id))
	return new Map(steps.flatMap((step, i) => (step.kind === 'revise' ? [[i, next.splice(0, step.sets)] as const] : [])))
}

/** A routine ready to start, with those skills in it. */
export function filled(steps: readonly Step[], picks: ReadonlyMap<number, readonly string[]>): Step[] {
	return steps.flatMap((step, i) => (step.kind === 'revise' ? planReview(picks.get(i) ?? [], step.minutes) : [step]))
}
