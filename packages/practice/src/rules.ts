import { RANKS, type CountUnit } from '@lifeboard/skill-tree'
import { daysBetween, type Day } from './days'

/**
 * How practice counts (docs/practice-xp-plan.md). Pure: the log in, where every skill stands out. Nothing
 * here is saved, so correcting or deleting an entry corrects every skill it touched, and a changed number
 * scores the whole log again.
 *
 * Each set of a skill is graded with one of four answers and earns XP, which carries the skill from Iron to
 * Diamond. A skill left for a month begins to lose XP, down to the start of Bronze and never below it, so
 * what it opened stays open.
 */

/** How a set went, worst first. */
export const GRADES = ['missed', 'got', 'clean', 'effortless'] as const
export type Grade = (typeof GRADES)[number]
export const GRADE_NAMES: Record<Grade, string> = { missed: 'Missed', got: 'Got it', clean: 'Clean', effortless: 'Effortless' }

/** A place in `RANKS`: 0 is Iron and 5 Diamond. */
export type Rank = 0 | 1 | 2 | 3 | 4 | 5
export const BRONZE = 1
export const DIAMOND = 5

export const AREA_RANKS = ['Novice', 'Apprentice', 'Journeyman', 'Adept', 'Expert', 'Master'] as const

export interface Rules {
	/** The XP each rank starts at, Iron's first. */
	floors: readonly number[]
	/** The most XP a skill can have. What is above Diamond's start is a reserve against fading. */
	full: number
	/** XP for a set, by rank and then by grade. */
	xp: readonly (readonly number[])[]
	/** In a set that is counted: the share of a clean set's XP that is for its reps, and the rest for being clean. */
	repShare: number
	/** What reps are worth in a set that wasn't good enough for its rank. */
	loose: number
	/** The shares of a set's reps that make it clean, and got. */
	cleanShare: number
	gotShare: number
	/** What the first, second and later sets of a skill on one day count for. The last holds for the rest. */
	repeats: readonly number[]
	/** How much each doubling of the days since a skill was practised adds, and the most a rested set counts for. */
	rest: number
	restMost: number
	/** What one step of momentum adds, how many steps there are, and the minutes a day needs to add one. */
	step: number
	steps: number
	stepMinutes: number
	/** The minutes of a set the XP table is for. A longer set pays by the square root of its length. */
	setMinutes: number
	/** What sets count for while a skill is below the XP it once had. */
	recovery: number
	/** Days without fading, then the days until the XP is down to the start of its rank. */
	freeDays: number
	fadeDays: number
	/** What a check-up does to the days a skill takes to fade, and how far they can move. */
	held: number
	slipped: number
	fadeLeast: number
	fadeMost: number
	/** The score each rank of an area starts at, below Master. */
	areas: readonly number[]
	/** The shares of an area's skills at Platinum or above, and at Diamond, that make it Master. */
	masterHigh: number
	masterTop: number
}

export const DEFAULT_RULES: Rules = {
	floors: [0, 50, 150, 400, 900, 1800],
	full: 3000,
	xp: [
		[2, 6, 10, 14],
		[1, 6, 10, 14],
		[0, 6, 10, 14],
		[0, 0, 10, 14],
		[0, 0, 0, 14],
		[0, 0, 0, 14],
	],
	repShare: 0.8,
	loose: 0.25,
	cleanShare: 0.9,
	gotShare: 0.5,
	repeats: [1, 0.75, 0.5, 0.25, 0.1],
	rest: 0.25,
	restMost: 2,
	step: 0.05,
	steps: 5,
	stepMinutes: 5,
	setMinutes: 1.5,
	recovery: 3,
	freeDays: 30,
	fadeDays: 198,
	held: 1.25,
	slipped: 0.8,
	fadeLeast: 91,
	fadeMost: 548,
	areas: [0, 20, 40, 60, 70],
	masterHigh: 0.8,
	masterTop: 0.3,
}

/* ------------------------------------------------------------------------------------------- the log */

/** What was done with one skill in an entry of the log. */
export type ItemKind =
	/** One set, graded. */
	| 'set'
	/** Moved down to a rank after an assessment. */
	| 'moved'
	/** Played or used without being graded. */
	| 'free'
	/** Something known rather than done, said from memory. */
	| 'recall'
	/** Its pages, read. */
	| 'read'
	/** The questions that show it is known, on a later day than the reading. */
	| 'quiz'
	/** Flashcards of a skill that isn't known by them: a physical one, or theory still to pass. */
	| 'cards'
	/** Nothing done that day: it was already this far (`stood`). */
	| 'before'
	/** From before XP: ten first tries of a day, the same on a locked skill, a drill, and the test of a tier. */
	| 'cold'
	| 'testout'
	| 'work'
	| 'tier'

/** How far a skill was before the log: a rank, or a stage or number of passes from before there were ranks. */
export type Stood = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'unlocked' | 'solid' | 'mastered' | number
export const STOOD_RANKS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const

/** What was counted in a set. */
export interface Counted {
	unit: CountUnit
	/** The good ones, and the ones that failed or were left out. */
	did: number
	missed: number
	/** A normal set of the exercise when it was logged, which the XP goes by. */
	of: number
	/** How each rep went, in order, when they were judged one by one: its place in `GRADES`, such as `0223`. */
	reps?: string
}

export interface LogItem {
	nodeId: string
	/** The skill's name then, for an entry whose tree has gone since. */
	name: string
	kind: ItemKind
	/** For a set. */
	grade?: Grade
	/** For a set that was counted, whose grade follows from it. */
	count?: Counted
	/** What else was filled in, by name: `{ weight: 60 }`. */
	values?: Record<string, number>
	/** It got you ready: practised, and worth no XP. */
	warmup?: boolean
	/** The exercise a set was of, when it was one a syllabus has. */
	exercise?: string
	/** How long a set of it takes. */
	minutes?: number
	/** Other skills the exercise uses: practised with it, without XP of their own. */
	uses?: string[]
	/** A set of an assessment or a check-up: it says whether a rank held. */
	check?: boolean
	/** For `moved`. */
	to?: Rank
	/** Each question of a quiz, `1` answered. Each try of an old cold test in order, `1` clean. */
	tries?: string
	/** How free practice or a recall went, and whether a quiz was passed. */
	how?: 'fine' | 'shaky'
	/** The skills an old tier test picked. */
	skills?: string[]
	/** For `before`. Something known or performed is `unlocked`, which reads as known or done. */
	stood?: Stood
}

export interface LogEntry {
	id: string
	day: Day
	/** When it was made, ms: the order of a day's entries. */
	at: number
	minutes: number
	kind: 'session' | 'free'
	items: LogItem[]
	note: string
	/** Set when Claude wrote it down from what you told it. */
	by?: 'claude'
}

export const cleanIn = (tries: string): number => [...tries].filter((t) => t === '1').length

/** What a set earned, and what that was made of. */
export interface SetResult {
	entryId: string
	day: Day
	grade: Grade
	count: Counted | null
	values: Readonly<Record<string, number>>
	warmup: boolean
	exercise: string
	/** XP before it and after it. */
	from: number
	to: number
	/** What the set is worth at that rank, and what it was multiplied by. */
	base: number
	repeat: number
	rest: number
	momentum: number
	length: number
	/** More than 1 while the skill was below XP it once had. */
	recovery: number
	/** Whether the rank held, for a set of a check-up on a skill left long enough to tell. */
	held: boolean | null
}

export interface QuizResult {
	entryId: string
	day: Day
	tries: string
	clean: number
	/** `early`: right, on the day it was read, which shows nothing about what stayed. */
	result: 'pass' | 'early' | 'shaky'
}

export interface SkillRecord {
	/** XP on the day of `from`. Read it through `xpOn`. */
	xp: number
	/** The day its fading starts from, or '' for never practised. */
	from: Day | ''
	/** The most XP it has had. */
	best: number
	/** What the days it takes to fade are multiplied by, from its check-ups. */
	ease: number
	/** Bronze or above, or known, or ticked by hand. */
	open: boolean
	lastDay: Day | ''
	/** Newest first. */
	sets: SetResult[]
	/** For theory: the days it was recalled on, the last of them, the first reading and its quizzes, newest first. */
	recalled: number
	known: Day | ''
	read: Day | ''
	quizzes: QuizResult[]
	/** What was said of it from before the log. */
	before: { stood: Stood; day: Day } | null
}

const NEW: SkillRecord = { xp: 0, from: '', best: 0, ease: 1, open: false, lastDay: '', sets: [], recalled: 0, known: '', read: '', quizzes: [], before: null }

/* --------------------------------------------------------------------------------------------- ranks */

export const rankOf = (xp: number, { floors }: Rules): Rank => Math.max(0, floors.filter((floor) => xp >= floor).length - 1) as Rank

/** How far through its rank a skill is, 0 to 1, and the XP the next one starts at. */
export function towardsNext(xp: number, rules: Rules): { fraction: number; next: number } {
	const rank = rankOf(xp, rules)
	const from = rules.floors[rank]!
	const next = rules.floors[rank + 1] ?? rules.full
	return { fraction: Math.min(1, Math.max(0, (xp - from) / Math.max(1, next - from))), next }
}

/** Any stage or number of passes from before there were ranks is Bronze. */
export const rankOfStood = (stood: Stood): Rank => (1 + Math.max(0, STOOD_RANKS.findIndex((r) => r === stood))) as Rank

/* -------------------------------------------------------------------------------------------- fading */

/** Stretches in which nothing fades: holidays. `to` is '' while one is going on. */
export interface Pause {
	from: Day
	to: Day | ''
}

/** The days between two days that fall in a pause, a day in two of them counted once. */
function pausedDays(from: Day, to: Day, pauses: readonly Pause[]): number {
	let days = 0
	let upTo = from
	for (const pause of [...pauses].sort((a, b) => (a.from < b.from ? -1 : 1))) {
		const start = pause.from > upTo ? pause.from : upTo
		const end = pause.to && pause.to < to ? pause.to : to
		if (end <= start) continue
		days += daysBetween(start, end)
		upTo = end
	}
	return days
}

const daysAway = (from: Day, to: Day, pauses: readonly Pause[]) => Math.max(0, daysBetween(from, to) - pausedDays(from, to, pauses))

const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))

/** A skill's XP on a day: what it had, less what has faded since. */
export function xpOn(record: SkillRecord, day: Day, rules: Rules, pauses: readonly Pause[] = []): number {
	const rank = rankOf(record.xp, rules)
	if (rank < BRONZE || !record.from) return record.xp
	const away = daysAway(record.from, day, pauses)
	const whole = within(rules.fadeDays * record.ease, rules.fadeLeast, rules.fadeMost)
	const free = Math.min(rules.freeDays, whole / 2)
	if (away <= free) return record.xp
	const { floors } = rules
	if (away < whole) return record.xp - ((record.xp - floors[rank]!) * (away - free)) / (whole - free)
	// Then a rank for each stretch as long again, down to the start of Bronze.
	const ranks = (away - whole) / whole
	const at = rank - Math.floor(ranks)
	return at <= BRONZE ? floors[BRONZE]! : floors[at]! - (floors[at]! - floors[at - 1]!) * (ranks % 1)
}

/** How well something known is still known, 0 to 1: half is gone after two weeks, and twice that for each day it was recalled on. */
export function knownOn(record: SkillRecord, day: Day, pauses: readonly Pause[] = []): number {
	return record.known ? 0.5 ** (daysAway(record.known, day, pauses) / Math.min(180, 14 * 2 ** Math.max(0, record.recalled - 1))) : 0
}

/* ------------------------------------------------------------------------------------------ momentum */

/** The steps of momentum each of these days begins with: a day of practice adds one, and each day missed after the first takes one off. */
function stepsByDay(entries: readonly LogEntry[], also: readonly Day[], rules: Rules, pauses: readonly Pause[]): Map<Day, number> {
	const minutes = new Map<Day, number>(also.map((day) => [day, 0]))
	for (const e of entries) minutes.set(e.day, (minutes.get(e.day) ?? 0) + e.minutes)
	const out = new Map<Day, number>()
	let steps = 0
	let last: Day | '' = ''
	for (const day of [...minutes.keys()].sort()) {
		const missed = last ? daysAway(last, day, pauses) - 1 : 0
		const now = Math.max(0, steps - Math.max(0, missed - 1))
		out.set(day, now)
		if (minutes.get(day)! < rules.stepMinutes) continue
		steps = Math.min(rules.steps, now + 1)
		last = day
	}
	return out
}

export const stepsOn = (entries: readonly LogEntry[], day: Day, rules: Rules, pauses: readonly Pause[] = []): number => stepsByDay(entries, [day], rules, pauses).get(day) ?? 0

/* --------------------------------------------------------------------------------------- reading it */

/** What the log is read against. */
export interface FoldContext {
	rules: Rules
	pauses?: readonly Pause[]
	/** Skills ticked by hand and the day. */
	ticked?: Readonly<Record<string, Day>>
}

/** How many of the reps judged one by one went this way. */
export const repsAs = (reps: string, grade: Grade): number => [...reps].filter((r) => GRADES[Number(r)] === grade).length

/** What reps judged one by one come to. */
export const tally = (reps: string): Pick<Counted, 'did' | 'missed' | 'reps'> => {
	const missed = repsAs(reps, 'missed')
	return { did: reps.length - missed, missed, reps }
}

/** The reps of a set one by one. In one that was only counted, the good ones were clean. */
export const repsOf = ({ did, missed, reps }: Pick<Counted, 'did' | 'missed' | 'reps'>): string => reps ?? '2'.repeat(did) + '0'.repeat(missed)

/** The same reps with `n` of them as this grade. The last ones go first. */
export function withReps(reps: string, grade: Grade, n: number): string {
	const digit = String(GRADES.indexOf(grade))
	const more = Math.min(500, Math.max(0, Math.round(n))) - repsAs(reps, grade)
	if (more >= 0) return reps + digit.repeat(more)
	let drop = -more
	return [...reps].reverse().filter((r) => r !== digit || drop-- <= 0).reverse().join('')
}

/**
 * How a counted set went. Reps judged one by one say it all: nine of ten clean or better is Clean. In a set
 * that was only counted, doing it without thinking is yours to say.
 */
export const gradeOf = ({ did, missed, reps }: Pick<Counted, 'did' | 'missed' | 'reps'>, effortless: boolean, { cleanShare, gotShare }: Rules): Grade => {
	if (reps) {
		const least = (nth: number) => [...reps].filter((r) => Number(r) >= nth).length / reps.length
		return least(3) >= cleanShare ? 'effortless' : least(2) >= cleanShare ? 'clean' : least(1) >= gotShare ? 'got' : 'missed'
	}
	const share = did / Math.max(1e-9, did + missed)
	return share >= cleanShare ? (effortless ? 'effortless' : 'clean') : share >= gotShare ? 'got' : 'missed'
}

/**
 * What a counted set is worth at a rank before anything multiplies it. Each good rep pays, and a clean set
 * pays something on top, in full once it is as long as a normal one. A rank that has outgrown "Got it" pays
 * for reps in full only in a set that still earns there. Reps judged one by one each pay their share of a
 * set that went that way, whatever the rest of the set did.
 */
export function worthOf({ did, missed, of, reps: judged }: Counted, grade: Grade, rank: Rank, rules: Rules): number {
	const row = rules.xp[rank]!
	if (judged) return [...judged].reduce((sum, r) => sum + (row[Number(r)] || (r === '0' ? 0 : rules.xp[0]![Number(r)]! * rules.loose)), 0) / of
	const [, , clean, effortless] = rules.xp[0]! as [number, number, number, number]
	const nth = GRADES.indexOf(grade)
	const reps = (clean * rules.repShare * did) / of + (row[0]! * missed) / of
	if (!row[1] && !row[nth]) return reps * rules.loose
	const whole = Math.min(1, did / of)
	return reps + (nth >= 2 ? clean * (1 - rules.repShare) * whole : 0) + (nth === 3 ? (effortless - clean) * whole : 0)
}

/** What part of its XP is left for practice that starts after `from` normal sets of the day and is `size` of them long. */
function repeated(from: number, size: number, { repeats }: Rules): number {
	const last = repeats.length - 1
	let sum = 0
	let at = from
	const end = from + size
	while (end - at > 1e-9) {
		const nth = Math.floor(at + 1e-9)
		const upTo = nth >= last ? end : Math.min(end, nth + 1)
		sum += (upTo - at) * (repeats[Math.min(nth, last)] ?? 1)
		at = upTo
	}
	return size > 1e-9 ? sum / size : 1
}

const inOrder = (a: LogEntry, b: LogEntry) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1)

/** Nine of ten clean was a pass. */
const wasPass = (item: LogItem) => !!item.tries && cleanIn(item.tries) / item.tries.length >= 0.9

/** Where every skill in the log stands. */
export function readLog(entries: readonly LogEntry[], { rules, pauses = [], ticked = {} }: FoldContext): Map<string, SkillRecord> {
	const out = new Map<string, SkillRecord>()
	const of = (nodeId: string): SkillRecord => {
		let record = out.get(nodeId)
		if (!record) out.set(nodeId, (record = { ...NEW, sets: [], quizzes: [] }))
		return record
	}
	const steps = stepsByDay(entries, [], rules, pauses)
	/** The normal sets of each skill so far on the day being read, and when it was practised before that day. */
	let today: Day | '' = ''
	let done = new Map<string, { sets: number; before: Day | '' }>()

	/** What is left of its XP becomes its XP, and its fading starts over. */
	const visit = (record: SkillRecord, day: Day) => {
		record.xp = xpOn(record, day, rules, pauses)
		record.from = day
		record.lastDay = day
	}
	const raiseTo = (record: SkillRecord, day: Day, rank: Rank) => {
		record.xp = Math.max(xpOn(record, day, rules, pauses), rules.floors[rank]!)
		record.best = Math.max(record.best, record.xp)
		record.from = day
		record.open = true
	}

	const readSet = (record: SkillRecord, item: LogItem, entry: LogEntry) => {
		const grade = item.grade ?? 'got'
		const { count = null, values = {}, warmup = false } = item
		const so = done.get(item.nodeId) ?? { sets: 0, before: record.lastDay }
		if (warmup) {
			done.set(item.nodeId, so)
			visit(record, entry.day)
			record.sets.unshift({ entryId: entry.id, day: entry.day, grade, count, values, warmup, exercise: item.exercise ?? '', from: record.xp, to: record.xp, base: 0, repeat: 1, rest: 1, momentum: 1, length: 1, recovery: 1, held: null })
			return
		}
		const size = count ? (count.did + count.missed) / count.of : 1
		done.set(item.nodeId, { ...so, sets: so.sets + size })
		let held: boolean | null = null
		if (item.check && record.from && record.open && daysAway(record.from, entry.day, pauses) >= rules.freeDays) {
			held = grade === 'clean' || grade === 'effortless'
			record.ease = within(record.ease * (held ? rules.held : rules.slipped), rules.fadeLeast / rules.fadeDays, rules.fadeMost / rules.fadeDays)
			// It held, so nothing was lost after all.
			if (held) record.from = entry.day
		}
		visit(record, entry.day)
		const from = record.xp
		const rank = rankOf(from, rules)
		const base = count ? worthOf(count, grade, rank, rules) : (rules.xp[rank]?.[GRADES.indexOf(grade)] ?? 0)
		const repeat = rank < BRONZE ? 1 : repeated(so.sets, size, rules)
		const rest = so.before ? within(1 + rules.rest * Math.log2(Math.max(1, daysBetween(so.before, entry.day))), 1, Math.max(1, rules.restMost)) : 1
		const momentum = 1 + rules.step * (steps.get(entry.day) ?? 0)
		const length = Math.sqrt((item.minutes || rules.setMinutes) / rules.setMinutes)
		const earned = base * repeat * rest * momentum * length
		// Faster only up to where it was: what is left of the set after that counts once.
		const lost = Math.max(0, record.best - from)
		const gained = lost ? (earned * rules.recovery <= lost ? earned * rules.recovery : lost + earned - lost / rules.recovery) : earned
		record.xp = Math.min(rules.full, from + gained)
		record.best = Math.max(record.best, record.xp)
		record.sets.unshift({ entryId: entry.id, day: entry.day, grade, count, values, warmup, exercise: item.exercise ?? '', from, to: record.xp, base, repeat, rest, momentum, length, recovery: lost ? rules.recovery : 1, held })
	}

	/** A tick by hand is read among the entries, at the start of its day. */
	const ticks = Object.entries(ticked).map(([nodeId, day]) => ({ nodeId, day }))
	const lines = [...ticks.map((tick) => ({ day: tick.day, at: -1, tick, entry: null })), ...entries.map((entry) => ({ day: entry.day, at: entry.at, tick: null, entry }))]
	lines.sort((a, b) => (a.entry && b.entry ? inOrder(a.entry, b.entry) : a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1))

	for (const { day, tick, entry } of lines) {
		if (tick) {
			const record = of(tick.nodeId)
			raiseTo(record, day, BRONZE)
			record.known = day
			continue
		}
		if (day !== today) {
			today = day
			done = new Map()
		}
		for (const item of entry.items) {
			// Cards about a skill are not the skill.
			if (item.kind === 'cards') continue
			const record = of(item.nodeId)
			switch (item.kind) {
				case 'set':
					readSet(record, item, entry)
					for (const used of item.uses ?? []) if (used !== item.nodeId) visit(of(used), day)
					break
				case 'moved':
					record.xp = Math.min(xpOn(record, day, rules, pauses), rules.floors[Math.max(BRONZE, item.to ?? BRONZE)]!)
					record.from = day
					break
				case 'before':
					// It says where the skill was. It isn't practice, so nothing rests or repeats from it.
					record.before = { stood: item.stood ?? 'unlocked', day }
					raiseTo(record, day, rankOfStood(item.stood ?? 'unlocked'))
					record.known = day
					break
				case 'cold':
				case 'testout':
					visit(record, day)
					if (wasPass(item)) raiseTo(record, day, BRONZE)
					break
				case 'tier':
					visit(record, day)
					if (item.skills?.length && item.skills.every((id) => entry.items.some((i) => i.nodeId === id && (i.kind === 'cold' || i.kind === 'testout') && wasPass(i)))) raiseTo(record, day, BRONZE)
					break
				case 'recall':
					if (item.how !== 'shaky') {
						if (record.lastDay !== day) record.recalled++
						record.known = day
					}
					visit(record, day)
					break
				case 'quiz': {
					const tries = item.tries ?? ''
					const right = item.how !== 'shaky'
					// The day it was read, it shows what was just seen and not what stayed.
					const early = record.read === day
					if (right && !early) {
						record.open = true
						if (record.lastDay !== day) record.recalled++
						record.known = day
					}
					record.quizzes.unshift({ entryId: entry.id, day, tries, clean: cleanIn(tries), result: !right ? 'shaky' : early ? 'early' : 'pass' })
					record.lastDay = day
					break
				}
				default:
					if (item.kind === 'read') record.read ||= day
					visit(record, day)
			}
			if (record.xp >= rules.floors[BRONZE]!) record.open = true
		}
	}
	return out
}

/* --------------------------------------------------------------------------------------------- areas */

export interface AreaStanding {
	/** 0 to 100. */
	score: number
	/** A place in `AREA_RANKS`. */
	rank: number
	/** Skills at each rank, Iron first. */
	counts: number[]
}

/** How an area stands: the average of its skills, each rank worth the same step from 0 to 100. */
export function areaStanding(ranks: readonly Rank[], rules: Rules): AreaStanding {
	const counts = RANKS.map((_, rank) => ranks.filter((r) => r === rank).length)
	if (!ranks.length) return { score: 0, rank: 0, counts }
	const score = ranks.reduce<number>((n, rank) => n + (rank * 100) / DIAMOND, 0) / ranks.length
	const master = (counts[4]! + counts[5]!) / ranks.length >= rules.masterHigh && counts[5]! / ranks.length >= rules.masterTop
	return { score, rank: master ? AREA_RANKS.length - 1 : Math.max(0, rules.areas.filter((from) => score >= from).length - 1), counts }
}

/* --------------------------------------------------------------------------------------------- words */

/** `locked` until its tree has it in reach, `learning` while it is Iron and begun, `unlocked` from Bronze or once known. */
export type SkillState = 'locked' | 'available' | 'learning' | 'unlocked'

export function stateOf(record: SkillRecord | undefined, reachable: boolean): SkillState {
	if (record?.open) return 'unlocked'
	if (record?.xp) return 'learning'
	return reachable ? 'available' : 'locked'
}

/** How far a skill was before the log, in words. */
export const sayStood = (stood: Stood): string => (typeof stood === 'number' ? (stood === 1 ? '1 pass' : `${stood} passes`) : stood[0]!.toUpperCase() + stood.slice(1))

export const sayXp = (xp: number): string => `${Math.round(xp).toLocaleString()} XP`

const times = (n: number) => `× ${Math.round(n * 100) / 100}`

const UNIT = { reps: '', seconds: ' s', metres: ' m' }
/** `1 missed, 2 got it, 5 clean`. */
export const sayReps = (reps: string, grades: readonly Grade[] = GRADES): string => grades.flatMap((g) => (repsAs(reps, g) ? [`${repsAs(reps, g)} ${GRADE_NAMES[g].toLowerCase()}`] : [])).join(', ')
/** `8 of 10`, `45 s`, `12 reps`, and how the good ones went if each was judged: `8 of 10 (3 got it, 5 clean)`. */
export const sayCount = ({ unit, did, missed, reps }: Pick<Counted, 'unit' | 'did' | 'missed' | 'reps'>): string =>
	(missed ? `${did} of ${did + missed}${UNIT[unit]}` : unit === 'reps' ? `${did} ${did === 1 ? 'rep' : 'reps'}` : `${did}${UNIT[unit]}`) + (reps && did ? ` (${sayReps(reps, GRADES.slice(1))})` : '')
/** `weight 60`. The unit is the exercise's to know. */
export const sayValues = (values: Readonly<Record<string, number>>): string[] => Object.entries(values).map(([name, value]) => `${name} ${value}`)

/** What a set's XP was made of: `Clean 10 × 1.66 rested × 1.15 momentum`. */
export function saySet(set: SetResult, rules: Rules): string {
	const rank = rankOf(set.from, rules)
	const name = [...(set.count ? [sayCount(set.count)] : []), ...sayValues(set.values), set.warmup ? 'warm-up' : GRADE_NAMES[set.grade]].join(', ')
	if (set.warmup) return name
	if (!set.base) return `${name} earns nothing at ${RANKS[rank]}`
	return [
		`${name} ${Math.round(set.base * 10) / 10}`,
		...(set.repeat !== 1 ? [`${times(set.repeat)} for a repeat`] : []),
		...(set.rest > 1.005 ? [`${times(set.rest)} rested`] : []),
		...(set.momentum > 1 ? [`${times(set.momentum)} momentum`] : []),
		...(Math.abs(set.length - 1) > 0.005 ? [`${times(set.length)} for its length`] : []),
		...(set.recovery > 1 ? [`${times(set.recovery)} coming back`] : []),
	].join(' ')
}

/** A quiz's result: how many of its questions were answered. */
export const sayQuiz = ({ clean, tries, result }: Pick<QuizResult, 'result' | 'clean' | 'tries'>): string =>
	`${tries ? `${clean} of ${tries.length}, ` : ''}${{ pass: 'passed', early: 'right, on the day it was read', shaky: 'not passed' }[result]}`

/** An old cold test: how many tries were clean. */
export const sayTries = (tries = ''): string => `${cleanIn(tries)} of ${tries.length} clean`
