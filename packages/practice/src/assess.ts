import { awayFrom, isOpen, rankedIn, rankNow, today } from './skills'
import { oneSet } from './plan'
import { BRONZE, type Grade, type Rank } from './rules'
import { settings, type Step } from './store'

/**
 * Finding out what is left after a long time away, one area at a time, and the monthly check-up. Neither
 * changes a rank by itself: an assessment suggests, and you say yes or no to each skill.
 */

export interface Tested {
	nodeId: string
	/** Its rank before the test. */
	rank: Rank
	/** Left longest first. */
	away: number
}

export const heldUp = (grade: Grade): boolean => grade === 'clean' || grade === 'effortless'

/** How many skills of a rank are tested before going a rank down. */
const EACH = 2

/**
 * What an assessment does next: more skills to test, or the rank it found holds. It begins at the highest
 * rank there is. One of two skills done clean and that rank holds; neither, and it tries the one below.
 */
export function nextTests(skills: readonly Tested[], grades: ReadonlyMap<string, Grade>): { test: string[] } | { baseline: Rank } {
	for (const rank of [...new Set(skills.map((s) => s.rank))].sort((a, b) => b - a)) {
		const here = skills.filter((s) => s.rank === rank).sort((a, b) => b.away - a.away)
		const done = here.filter((s) => grades.has(s.nodeId))
		if (done.some((s) => heldUp(grades.get(s.nodeId)!))) return { baseline: rank }
		const more = here.filter((s) => !grades.has(s.nodeId)).slice(0, Math.max(0, EACH - done.length))
		if (more.length) return { test: more.map((s) => s.nodeId) }
	}
	return { baseline: BRONZE }
}

export interface Suggestion {
	nodeId: string
	rank: Rank
	/** null for one that wasn't tested. */
	grade: Grade | null
	/** The rank it would move down to, or null to leave it. */
	to: Rank | null
}

/** What an assessment suggests: skills above the rank that holds, tested or not, move down to it, unless they held themselves. */
export const suggest = (skills: readonly Tested[], grades: ReadonlyMap<string, Grade>, baseline: Rank): Suggestion[] =>
	skills
		.map(({ nodeId, rank }): Suggestion => {
			const grade = grades.get(nodeId) ?? null
			return { nodeId, rank, grade, to: rank > baseline && !(grade && heldUp(grade)) ? baseline : null }
		})
		.filter((s) => s.grade || s.to !== null)

/** The skills of an area an assessment is about: yours, above the first rank or not. */
export const toAssess = (area: string): Tested[] => rankedIn(area).filter(isOpen).map((nodeId) => ({ nodeId, rank: rankNow(nodeId), away: awayFrom(nodeId) ?? 0 }))

/** An area is worth assessing once its skills have all been left this long. */
export const LONG_AWAY = 60

export function longAway(area: string): number | null {
	const away = toAssess(area).map((s) => s.away)
	return away.length && Math.min(...away) >= LONG_AWAY ? Math.min(...away) : null
}

/* ---------------------------------------------------------------------------------- monthly check-up */

const CHECK_SKILLS = 5
const MONTH = 30

/** The skills a check-up is of: those left longest, for as long as it takes before fading begins. */
export function toCheck(nodeIds: readonly string[]): Step[] {
	return nodeIds
		.filter((id) => (awayFrom(id) ?? 0) >= settings().rules.freeDays)
		.slice(0, CHECK_SKILLS)
		.map(oneSet)
}

/** Whether the card for it shows: a month since the last one, or since it was put off. */
export function checkDue(): boolean {
	const { checked } = settings()
	return !checked || Date.parse(today()) - Date.parse(checked) >= MONTH * 864e5
}
