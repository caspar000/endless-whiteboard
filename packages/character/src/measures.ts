import { along, oneRepMax, pointsOfZ, zOfShare } from './model'
import { FAT, FIDE, JUMP, LEAN, LIFT_AGES, LIFTS, REACTION, REP_AGES, REPS, RUNS, VO2, type BySex, type Levels, type Lms } from './tables'

/**
 * What a result can be a result of, and how it compares. Each measure with a table names where the table is
 * from and who is in it, because "better than 80%" means little without that.
 */

export type Sex = 'male' | 'female'

/** Who made a result, on the day of it. What isn't known is missing. */
export interface Person {
	sex?: Sex
	age?: number
	/** cm, kg, % and kg. */
	height?: number
	weight?: number
	fat?: number
}
export type Need = 'sex' | 'height' | 'weight'

/** How its number is written: a time as `m:ss`, a level as A1 to C2. */
export type Written = 'number' | 'time' | 'level'

export interface Measure {
	id: string
	name: string
	unit: string
	written: Written
	/** Less is better. */
	lower?: boolean
	/** It takes a number of reps too, and is compared as a one-rep max. */
	reps?: boolean
	/** The weight typed in is what hangs from you, so your own is added. */
	hung?: boolean
	/** It says how you are now, so the newest result counts and not the best. */
	latest?: boolean
	/** Each result has a name of its own (a language), and the best of them counts with a little from the others. */
	named?: string
	/** It is what you say of yourself rather than something measured. */
	estimate?: boolean
	/** What a number can be at all, against slips of the finger. */
	least: number
	most: number
	/** What has to be known of you to compare it. */
	needs: readonly Need[]
	/** How far from the middle this is, or a score at once. Without either it only keeps its history. */
	z?: (value: number, person: Required<Pick<Person, 'sex'>> & Person) => number
	points?: (value: number) => number
	/** Who it is compared with, after "better than 80% of". */
	among?: string
	source?: { name: string; url: string }
	note?: string
}

/** Someone whose age isn't known is taken for someone at their best. */
const AGE = 30
/** Where the levels of Strength Level and Running Level are: 5, 20, 50, 80 and 95%. */
const LEVEL_Z = [-1.645, -0.842, 0, 0.842, 1.645]
const VO2_Z = [-0.253, 0.253, 0.842, 1.645]

/** The row of a table for an age or a body weight, between two of its rows when it falls there. */
const rowAt = (table: readonly (readonly number[])[], at: number): number[] => table[0]!.slice(1).map((_, i) => along(table.map((row) => [row[0]!, row[i + 1]!] as const), at))

const byLevels = (levels: readonly number[], zs: readonly number[], value: number): number => {
	const line = levels.map((l, i) => [l, zs[i]!] as const).sort((a, b) => a[0] - b[0])
	return along(line, value, true)
}
const lms = (table: BySex<readonly Lms[]>, sex: Sex, age: number, value: number): number => {
	const [middle = 1, spread = 1, skew = 1] = rowAt(table[sex], age)
	return ((value / middle) ** skew - 1) / (skew * (spread / middle))
}

const STRENGTH_LEVEL = (page: string) => ({ name: 'Strength Level', url: `https://strengthlevel.com/strength-standards/${page}/kg` })
const RUNNING_LEVEL = (page: string) => ({ name: 'Running Level', url: `https://runninglevel.com/running-times/${page}` })
const KELLY = { name: 'Kelly, Wilson and Heymsfield 2009, from the US health survey', url: 'https://doi.org/10.1371/journal.pone.0007038' }

const lift = (id: string, name: string, page: string, hung = false): Measure => ({
	id,
	name,
	unit: 'kg',
	written: 'number',
	reps: true,
	hung,
	least: hung ? 0 : 1,
	most: 600,
	needs: ['sex', 'weight'],
	z: (value, { sex, age = AGE, weight = 0 }) => byLevels(rowAt(LIFTS[id]![sex], weight), LEVEL_Z, (hung ? value + weight : value) / along(LIFT_AGES, age)),
	among: 'people who log their lifts',
	source: STRENGTH_LEVEL(page),
	note: hung ? 'Type in the weight you hang from yourself, 0 for none. It is compared at your body weight.' : 'A set of several reps is worked out as a one-rep max and compared at your body weight.',
})
const reps = (id: string, name: string, page: string): Measure => ({
	id,
	name,
	unit: 'reps',
	written: 'number',
	least: 1,
	most: 1000,
	needs: ['sex', 'weight'],
	z: (value, { sex, age = AGE, weight = 0 }) => byLevels(rowAt(REPS[id]![sex], weight), LEVEL_Z, value / along(REP_AGES[id]!, age)),
	among: 'people who log their reps',
	source: STRENGTH_LEVEL(page),
	note: 'As many good reps as you can in one go.',
})
const run = (id: string, name: string, page: string, least: number, most: number): Measure => ({
	id,
	name,
	unit: '',
	written: 'time',
	lower: true,
	least,
	most,
	needs: ['sex'],
	// Times by their logarithm: ten seconds are worth more the faster you already are.
	z: (value, { sex, age = AGE }) => byLevels(rowAt(RUNS[id]![sex], age).map(Math.log), LEVEL_Z, Math.log(value)),
	among: 'runners your age who look up their times',
	source: RUNNING_LEVEL(page),
})

export const LANGUAGE_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
const LANGUAGE_POINTS = [20, 35, 50, 65, 80, 90]
/** Under these, less body fat is no longer better: about the middle of what the American Council on Exercise gives for athletes. */
const LEAN_ENOUGH: BySex<number> = { male: 10, female: 17 }

const MEASURE_LIST: readonly Measure[] = [
	lift('bench-press', 'Bench Press', 'bench-press'),
	lift('back-squat', 'Back Squat', 'squat'),
	lift('deadlift', 'Deadlift', 'deadlift'),
	lift('overhead-press', 'Overhead Press', 'shoulder-press'),
	lift('barbell-row', 'Barbell Row', 'bent-over-row'),
	lift('barbell-curl', 'Barbell Curl', 'barbell-curl'),
	lift('pull-up', 'Weighted Pull-Up', 'pull-ups', true),
	lift('dip', 'Weighted Dip', 'dips', true),
	reps('push-up-reps', 'Push-Ups in One Go', 'push-ups'),
	reps('pull-up-reps', 'Pull-Ups in One Go', 'pull-ups'),
	reps('dip-reps', 'Dips in One Go', 'dips'),
	reps('sit-up-reps', 'Sit-Ups in One Go', 'sit-ups'),
	run('run-mile', 'Mile Run', '1-mile-times', 220, 3600),
	run('run-5k', '5 km Run', '5k-times', 750, 7200),
	run('run-10k', '10 km Run', '10k-times', 1560, 14400),
	run('run-half', 'Half Marathon', 'half-marathon-times', 3400, 25200),
	run('run-marathon', 'Marathon', 'marathon-times', 7200, 43200),
	{
		id: 'vo2max',
		name: 'VO₂ Max',
		unit: 'ml/kg/min',
		written: 'number',
		latest: true,
		least: 10,
		most: 100,
		needs: ['sex'],
		z: (value, { sex, age = AGE }) => byLevels(rowAt(VO2[sex], age), VO2_Z, value),
		among: 'people your age who had it tested',
		source: { name: 'The Cooper Institute, as printed by Garmin', url: 'https://www8.garmin.com/manuals/webhelp/venu/EN-US/GUID-1FBCCD9E-19E1-4E4C-BD60-1793B5B97EB3.html' },
		note: 'A watch only guesses it. A lab test or a hard run is closer.',
	},
	{
		id: 'vertical-jump',
		name: 'Vertical Jump',
		unit: 'cm',
		written: 'number',
		least: 1,
		most: 130,
		needs: ['sex'],
		z: (value, { sex, age = AGE }) => {
			const [middle = 1, spread = 1] = rowAt(JUMP[sex], age)
			return (value - middle) / spread
		},
		among: 'people your age in a Finnish study',
		source: { name: 'Koivunen, Walker and others 2026', url: 'https://jyx.jyu.fi/jyx/Record/jyx_123456789_112417' },
		note: 'How high your hips rise from standing, after a quick dip. A phone app that films the jump gives it. The groups in the study were small, so take it as a guide.',
	},
	run('sprint-100m', '100 m Sprint', '100m-times', 9.5, 60),
	{
		id: 'reaction-time',
		name: 'Reaction Time',
		unit: 'ms',
		written: 'number',
		lower: true,
		least: 100,
		most: 1000,
		needs: [],
		z: (value, { age = AGE }) => {
			const [middle = 1, spread = 1] = rowAt(REACTION, age)
			return (middle - value) / spread
		},
		among: 'adults your age',
		source: { name: 'Woods and others 2015', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4374455/' },
		note: 'The average of at least five tries. A phone or a browser adds 20 to 100 ms of its own, so a result from a website looks slower than you are. If the site shows a percentile, keep that instead.',
	},
	{
		id: 'reaction-percentile',
		name: 'Reaction Time, Percentile from the Site',
		unit: '%',
		written: 'number',
		least: 0.1,
		most: 99.99,
		needs: [],
		z: (value) => zOfShare(value / 100),
		among: 'people who took the same test',
		source: { name: 'Human Benchmark shows it after its test', url: 'https://humanbenchmark.com/tests/reactiontime' },
		note: 'How many percent of people you were faster than.',
	},
	{ id: 'body-weight', name: 'Body Weight', unit: 'kg', written: 'number', latest: true, least: 25, most: 350, needs: [], note: 'Not a score. Lifts and reps are compared at your body weight.' },
	{
		id: 'body-fat',
		name: 'Body Fat',
		unit: '%',
		written: 'number',
		lower: true,
		latest: true,
		least: 2,
		most: 70,
		needs: ['sex'],
		z: (value, { sex, age = AGE }) => -lms(FAT, sex, age, Math.max(LEAN_ENOUGH[sex], value)),
		among: 'white American adults your age, the group the study has numbers for',
		source: KELLY,
		note: 'Below 10% for men and 17% for women, going lower earns nothing more. A home scale can be off by several percent, so compare it with itself.',
	},
	{
		id: 'muscle-mass',
		name: 'Muscle Mass',
		unit: 'kg',
		written: 'number',
		latest: true,
		least: 10,
		most: 200,
		needs: ['sex', 'height', 'weight'],
		z: (value, { sex, age = AGE, height = 1, weight = 0, fat }) => {
			// The study measured everything but fat and bone. Scales that mean that by muscle say so in kg,
			// and for one that counts only the muscles you move, it is worked out from the fat.
			const free = fat === undefined ? 0 : weight * (1 - fat / 100)
			const lean = !free || (value >= free * 0.75 && value <= free) ? value : free * 0.955
			return lms(LEAN, sex, age, lean / (height / 100) ** 2)
		},
		among: 'white American adults your age, the group the study has numbers for',
		source: KELLY,
		note: 'Compared as muscle for your height.',
	},
	{
		id: 'chess-fide',
		name: 'Chess Rating, FIDE Standard',
		unit: '',
		written: 'number',
		latest: true,
		least: 1000,
		most: 2900,
		needs: [],
		z: (value) => byLevels(FIDE.map(([, rating]) => rating), FIDE.map(([share]) => zOfShare(share / 100)), value),
		among: 'active players with a FIDE rating',
		source: { name: 'FIDE’s rating list of December 2026', url: 'https://ratings.fide.com/download_lists.phtml' },
	},
	{
		id: 'chess-online',
		name: 'Chess, Percentile from the Site',
		unit: '%',
		written: 'number',
		latest: true,
		least: 0.1,
		most: 99.99,
		needs: [],
		z: (value) => zOfShare(value / 100),
		among: 'players on the same site',
		source: { name: 'Your own stats page on chess.com or Lichess', url: 'https://www.chess.com/stats' },
		note: 'Both sites show how many percent of players you are ahead of, for each kind of game.',
	},
	{
		id: 'language',
		name: 'Language Level',
		unit: '',
		written: 'level',
		latest: true,
		named: 'Language',
		estimate: true,
		least: 1,
		most: 6,
		needs: [],
		points: (value) => LANGUAGE_POINTS[Math.round(value) - 1] ?? 0,
		source: { name: 'Council of Europe, the levels in words', url: 'https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale' },
		note: 'Compare yourself with the descriptions, or take the level of a certificate.',
	},
]
export const MEASURES: ReadonlyMap<string, Measure> = new Map(MEASURE_LIST.map((m) => [m.id, m]))

/** What the measure of an exercise is called when only its reps were counted. */
export const REPS_OF: Readonly<Record<string, string>> = { 'push-up': 'push-up-reps', 'pull-up': 'pull-up-reps', dip: 'dip-reps', 'sit-up': 'sit-up-reps' }

/** What isn't known of someone that a measure needs. */
export const missingFor = (measure: Measure, person: Person): Need[] => measure.needs.filter((need) => !person[need])

/** The score of a result, or null when there is nothing to compare it with or someone's details are missing. */
export function pointsFor(measure: Measure, { value, reps: did = 0 }: { value: number; reps?: number }, person: Person): number | null {
	if (measure.points) return measure.points(value)
	if (!measure.z || missingFor(measure, person).length) return null
	const { weight = 0 } = person
	const whole = measure.reps ? oneRepMax(value + (measure.hung ? weight : 0), did) - (measure.hung ? weight : 0) : value
	return pointsOfZ(measure.z(whole, { ...person, sex: person.sex ?? 'male' }))
}

/* ------------------------------------------------------------------------------------------ in words */

const tidy = (n: number): string => String(Math.round(n * 100) / 100)

/** 1294 s as `21:34`, 4042 as `1:07:22`, 12.4 as `12.4`. */
export function sayTime(seconds: number): string {
	if (seconds < 60) return `${tidy(seconds)} s`
	const s = Math.round(seconds)
	const two = (n: number) => String(n).padStart(2, '0')
	return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

export function sayValue({ written, unit }: Pick<Measure, 'written' | 'unit'>, value: number, reps?: number): string {
	if (written === 'time') return sayTime(value)
	if (written === 'level') return LANGUAGE_LEVELS[Math.round(value) - 1] ?? String(value)
	const said = unit === '%' ? `${tidy(value)}%` : `${tidy(value)}${unit && ` ${unit}`}`
	return reps && reps > 1 ? `${said}, ${reps} reps` : said
}

/** Reads `21:34`, `82,5` or `B2`. NaN for what it can't be. */
export function readValue({ written, least, most }: Pick<Measure, 'written' | 'least' | 'most'>, said: string): number {
	const text = said.trim().replace(',', '.')
	const value =
		written === 'level' ? LANGUAGE_LEVELS.findIndex((l) => l === text.toUpperCase()) + 1
		: !text ? NaN
		: written === 'time' && /^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(text) ? text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
		: Number(text)
	return value >= least && value <= most ? value : NaN
}
