/**
 * The maths of the character page: from what someone did to a score of 0 to 100, and from a score to a letter.
 * Nothing here knows about stores or the screen.
 */

export interface Letter {
	name: string
	/** The score it starts at. */
	from: number
	/** The share of people it is better than, in %, and how many standard deviations over the middle that is. */
	better: number
	z: number
}

export const LETTERS: readonly Letter[] = [
	{ name: 'E', from: 0, better: 0, z: -2.326 },
	{ name: 'D', from: 20, better: 20, z: -0.842 },
	{ name: 'C', from: 35, better: 50, z: 0 },
	{ name: 'B', from: 50, better: 80, z: 0.842 },
	{ name: 'A', from: 65, better: 95, z: 1.645 },
	{ name: 'S', from: 80, better: 99, z: 2.326 },
	{ name: 'SS', from: 90, better: 99.9, z: 3.09 },
	{ name: 'SSS', from: 97, better: 99.99, z: 3.72 },
]
/** Where S starts: as far as a tree's extras and a bonus can take you. */
export const TOP_OF_TREES = 80
/** Where D starts: as far as fading goes. */
export const FADES_TO = 20
const BEST_Z = 4.26

const place = (points: number): number => Math.max(0, LETTERS.filter((l) => points >= l.from).length - 1)
export const letterOf = (points: number): Letter => LETTERS[place(points)]!

type Point = readonly [x: number, y: number]

/** The line through these points, `x` rising. Past its ends it stays level, or with `on` goes on as steeply as it ended. */
export function along(line: readonly Point[], x: number, on = false): number {
	const last = line.length - 1
	if (last < 1) return line[0]?.[1] ?? 0
	if (!on && x <= line[0]![0]) return line[0]![1]
	if (!on && x >= line[last]![0]) return line[last]![1]
	const after = line.findIndex(([at]) => at >= x)
	const i = after < 0 ? last : Math.max(1, after)
	const [[x0, y0], [x1, y1]] = [line[i - 1]!, line[i]!]
	return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

const CURVE: Point[] = [...LETTERS.map((l): Point => [l.z, l.from]), [BEST_Z, 100]]
export const pointsOfZ = (z: number): number => along(CURVE, z)
export const zOfPoints = (points: number): number => along(CURVE.map(([z, p]) => [p, z]), points)

/** The share of a bell curve below `z`, 0 to 1 (Abramowitz and Stegun 7.1.26). */
export function below(z: number): number {
	const x = Math.abs(z) / Math.SQRT2
	const t = 1 / (1 + 0.3275911 * x)
	const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
	return z < 0 ? (1 - erf) / 2 : (1 + erf) / 2
}

/** The `z` that this share of people is below, by halving. */
export function zOfShare(share: number): number {
	let [low, high] = [-5, 5]
	for (let i = 0; i < 40; i++) {
		const middle = (low + high) / 2
		if (below(middle) < share) low = middle
		else high = middle
	}
	return (low + high) / 2
}

export const average = (numbers: readonly number[]): number | null => (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null)

/** Days before a result fades, and the days each step of its fading takes from the day it was made. */
export const FRESH_DAYS = 30
export const FADE_DAYS = 198

/** A result so many days old: down to the start of its letter by 6.5 months, then a letter for each 6.5 months, never below D. */
export function faded(points: number, days: number): number {
	if (days <= FRESH_DAYS || points <= FADES_TO) return points
	const at = place(points)
	const { from } = LETTERS[at]!
	if (days <= FADE_DAYS) return points - ((points - from) * (days - FRESH_DAYS)) / (FADE_DAYS - FRESH_DAYS)
	return along(LETTERS.slice(1, at + 1).map((l, i): Point => [-(at - 1 - i), l.from]), -(days - FADE_DAYS) / FADE_DAYS)
}

/** What an area's rank is worth, Novice first, and how far into the next it is. A tree can't show SS. */
const TREE_FROM = [0, 20, 35, 50, 65, 80, 89]
export const pointsOfRank = (rank: number, within: number): number => TREE_FROM[rank]! + (TREE_FROM[rank + 1]! - TREE_FROM[rank]!) * within

const MAIN_EXTRA = 0.1
const SMALL_EXTRA = 0.05

/** Several sources: the best main one, and a little from each other, which can't lift it past the start of S. */
export function blend(main: readonly number[], small: readonly number[] = []): number | null {
	if (!main.length) return null
	const [best, ...others] = [...main].sort((a, b) => b - a)
	const extra = others.reduce((sum, p) => sum + p * MAIN_EXTRA, 0) + small.reduce((sum, p) => sum + p * SMALL_EXTRA, 0)
	return Math.max(best!, Math.min(TOP_OF_TREES, best! + extra))
}

/** The most that could be lifted once, from a set of several (Epley). Long sets say little about it, so they count as twelve. */
export const oneRepMax = (weight: number, reps: number): number => (reps <= 1 ? weight : weight * (1 + Math.min(12, reps) / 30))

/** "Better than 84%", with the decimal that matters near the top. */
export function sayShare(z: number): string {
	const share = below(z) * 100
	return share >= 99.95 ? 'more than 99.9' : share >= 99 ? share.toFixed(1) : share < 1 ? 'less than 1' : String(Math.round(share))
}
