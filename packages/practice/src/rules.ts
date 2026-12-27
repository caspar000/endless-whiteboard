import { daysBetween, type Day } from './days'

/**
 * How practice counts. Pure: the log in, where every skill stands out. Nothing here is saved, so
 * correcting or deleting an entry in the log corrects every skill it touched.
 *
 * A pass is nine clean of the first ten tries of the day, cold. Three passes unlock a skill, five make it
 * solid and ten mastered, and each waits longer after the last one. A skill never locks again: it fades.
 * What was learnt before the log began is a line in it too (`before`), so it is corrected the same way.
 */
export interface Rules {
	/** Tries in a cold test. */
	tries: number
	/** Clean tries that make a pass. */
	clean: number
	/** Fewer clean than this takes a pass away. */
	lost: number
	unlock: number
	solid: number
	master: number
	/** Days a pass waits after the pass before it: the first after pass one, and the last for all that follow. */
	gaps: readonly number[]
}

export const DEFAULT_RULES: Rules = { tries: 10, clean: 9, lost: 5, unlock: 3, solid: 5, master: 10, gaps: [1, 3, 7, 14, 30, 60, 90] }

/** What was done with one skill in an entry of the log. */
export type ItemKind =
	/** The first tries of the day, counted. */
	| 'cold'
	/** The same, to open a skill whose own prerequisites are not met. */
	| 'testout'
	/** Its drill, on a timer. */
	| 'work'
	/** Something known rather than done, said from memory. */
	| 'recall'
	/** The test that ends a tier: the cold tests beside it in the entry, on the skills it names. */
	| 'tier'
	/** Its pages, read. */
	| 'read'
	/** The questions that show it is known, on a later day than the reading. */
	| 'quiz'
	/** Flashcards of a skill that isn't known by them: a physical one, or theory still to pass. */
	| 'cards'
	/** Played or done without a plan. */
	| 'free'
	/** Nothing done that day: it was already this far (`stood`). */
	| 'before'

/** How far a skill was before the log: a stage, or a number of passes on the way to the first. */
export type Stood = 'unlocked' | 'solid' | 'mastered' | number

export interface LogItem {
	nodeId: string
	/** The skill's name then, for an entry whose tree has gone since. */
	name: string
	kind: ItemKind
	/** Each try of a cold test in order, `1` clean and `0` not. Each question of a quiz, `1` answered. */
	tries?: string
	/** How free practice or a recall went, and whether a quiz was passed. */
	how?: 'fine' | 'shaky'
	/** The skills a tier test picked. */
	skills?: string[]
	/** For `before`. Something known, performed or a tier test is `unlocked`, which reads as known or passed. */
	stood?: Stood
	/** For `before` with passes, on a skill that was locked: what builds on it may start, as after testing out. */
	out?: boolean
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

export type ResultKind =
	| 'pass'
	/** Clean enough, but before the gap was over: it freshens the skill and counts for nothing more. */
	| 'early'
	| 'shaky'
	| 'lost'
	/** Not the first test of the day, so not cold. */
	| 'again'

export interface Result {
	entryId: string
	day: Day
	tries: string
	clean: number
	result: ResultKind
	testOut: boolean
}

export interface SkillRecord {
	passes: number
	/** Unlocked once, by passes or by hand. It stays so whatever is lost after. */
	open: boolean
	/** Tested out of: what builds on it may start. */
	through: boolean
	/** How fresh it was when last practised, 0 to 1. Read it through `freshnessOn`. */
	freshness: number
	/** The day `freshness` is of, or '' for never practised. */
	freshOn: Day | ''
	lastDay: Day | ''
	lastPass: Day | ''
	/** The last day a cold test was taken. */
	lastCold: Day | ''
	/** Days it was recalled on, for something known rather than done. */
	recalled: number
	/** The first day its pages were read. */
	read: Day | ''
	/** Newest first. A tier test's tries are its skills, one each. */
	results: Result[]
	/** What was said of it from before the log. */
	before: { stood: Stood; day: Day } | null
}

const NEW: SkillRecord = { passes: 0, open: false, through: false, freshness: 0, freshOn: '', lastDay: '', lastPass: '', lastCold: '', recalled: 0, read: '', results: [], before: null }

/** The passes a stage takes. */
export const passesOf = (stood: Stood, rules: Rules): number => (typeof stood === 'number' ? stood : { unlocked: rules.unlock, solid: rules.solid, mastered: rules.master }[stood])

/** The days a pass waits, after this many passes. */
export const gapAfter = (passes: number, rules: Rules): number => (passes < 1 ? 0 : (rules.gaps[Math.min(passes, rules.gaps.length) - 1] ?? 0))

/** Days until a pass can count again; 0 is today. */
export function waitFor(record: SkillRecord | undefined, today: Day, rules: Rules): number {
	if (!record) return 0
	const tested = record.lastCold === today ? 1 : 0
	if (!record.passes || !record.lastPass) return tested
	return Math.max(tested, gapAfter(record.passes, rules) - daysBetween(record.lastPass, today))
}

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

/** Slower to fade the more it has been passed: half is gone after twice the gap its next pass waits, two weeks at least. */
const halfLife = (passes: number, rules: Rules): number => Math.max(14, 2 * gapAfter(passes, rules))

export function freshnessOn(record: SkillRecord, day: Day, rules: Rules, pauses: readonly Pause[] = []): number {
	if (!record.freshOn) return 0
	const days = Math.max(0, daysBetween(record.freshOn, day) - pausedDays(record.freshOn, day, pauses))
	return record.freshness * 0.5 ** (days / halfLife(Math.max(record.passes, record.recalled), rules))
}

/** How much practising a mastered skill freshens what it builds on. */
const PARENT_SHARE = 0.2

/** What the log is read against. */
export interface FoldContext {
	rules: Rules
	pauses?: readonly Pause[]
	/** The skills one grows from. */
	parentsOf?: (nodeId: string) => readonly string[]
	/** Skills ticked by hand and the day: unlocked without a pass. */
	ticked?: Readonly<Record<string, Day>>
}

const inOrder = (a: LogEntry, b: LogEntry) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1)

/** Where every skill in the log stands. */
export function readLog(entries: readonly LogEntry[], { rules, pauses = [], parentsOf, ticked = {} }: FoldContext): Map<string, SkillRecord> {
	const out = new Map<string, SkillRecord>()
	const of = (nodeId: string): SkillRecord => {
		let record = out.get(nodeId)
		if (!record) out.set(nodeId, (record = { ...NEW, results: [] }))
		return record
	}
	const freshen = (record: SkillRecord, day: Day, to: (now: number) => number) => {
		// Ticks and holidays are read first, so something can already be fresh on a later day than this.
		if (record.freshOn && record.freshOn > day) return
		record.freshness = Math.min(1, to(freshnessOn(record, day, rules, pauses)))
		record.freshOn = day
	}

	for (const [nodeId, day] of Object.entries(ticked)) {
		const record = of(nodeId)
		record.open = true
		freshen(record, day, () => 1)
	}

	for (const entry of [...entries].sort(inOrder)) {
		/** The skills with a clean cold test in this entry, for a tier test beside them. */
		const clear = new Set<string>()
		for (const item of entry.items) {
			// Cards about a skill are not the skill, so they freshen nothing.
			if (item.kind === 'tier' || item.kind === 'cards') continue
			const record = of(item.nodeId)
			if (item.kind === 'before') {
				const { stood = 'unlocked' } = item
				record.before = { stood, day: entry.day }
				record.passes = Math.max(record.passes, passesOf(stood, rules))
				if (record.passes >= rules.unlock) record.open = record.through = true
				if (item.out) record.through = true
				freshen(record, entry.day, () => 1)
				// It says where the skill was. It isn't practice, a test, or a pass the next one waits for.
				continue
			}
			if (item.kind === 'cold' || item.kind === 'testout') {
				const tries = item.tries ?? ''
				const clean = cleanIn(tries)
				const testOut = item.kind === 'testout'
				let result: ResultKind
				if (record.lastCold === entry.day) {
					result = 'again'
					freshen(record, entry.day, (now) => now + 0.15)
				} else if (clean >= rules.clean) {
					result = waitFor(record, entry.day, rules) > 0 && !testOut ? 'early' : 'pass'
					if (result === 'pass') {
						record.passes++
						record.lastPass = entry.day
						if (testOut) record.through = true
						if (record.passes >= rules.unlock) record.open = true
					}
					freshen(record, entry.day, () => 1)
				} else {
					result = clean < rules.lost ? 'lost' : 'shaky'
					// Failing to test out of something costs nothing: it wasn't yours yet.
					if (result === 'lost' && !testOut && record.passes) record.passes--
					freshen(record, entry.day, (now) => Math.max(now, 0.75))
				}
				if (result !== 'again' && clean >= rules.clean) clear.add(item.nodeId)
				record.lastCold = entry.day
				record.results.unshift({ entryId: entry.id, day: entry.day, tries, clean, result, testOut })
			} else if (item.kind === 'recall') {
				if (item.how !== 'shaky' && record.lastDay !== entry.day) record.recalled++
				freshen(record, entry.day, (now) => (item.how === 'shaky' ? now + 0.15 : 1))
			} else if (item.kind === 'quiz') {
				const tries = item.tries ?? ''
				const right = item.how !== 'shaky'
				// The day it was read, it shows what was just seen and not what stayed. Never read, it tests out.
				const early = record.read === entry.day
				if (right && !early) {
					record.open = true
					record.through = true
					if (record.lastDay !== entry.day) record.recalled++
				}
				freshen(record, entry.day, (now) => (right && !early ? 1 : now + 0.15))
				record.results.unshift({ entryId: entry.id, day: entry.day, tries, clean: cleanIn(tries), result: !right ? 'shaky' : early ? 'early' : 'pass', testOut: false })
			} else {
				if (item.kind === 'read') record.read ||= entry.day
				const by = item.kind === 'work' ? 0.25 : item.how === 'shaky' ? 0.15 : 0.35
				freshen(record, entry.day, (now) => now + by)
			}
			record.lastDay = entry.day
			if (record.passes >= rules.master) {
				for (const parent of parentsOf?.(item.nodeId) ?? []) {
					const above = out.get(parent)
					if (above?.open) freshen(above, entry.day, (now) => now + PARENT_SHARE)
				}
			}
		}
		for (const item of entry.items) {
			if (item.kind !== 'tier' || !item.skills?.length) continue
			const record = of(item.nodeId)
			const tries = item.skills.map((id) => (clear.has(id) ? '1' : '0')).join('')
			const passed = !tries.includes('0')
			if (passed) {
				record.open = true
				record.through = true
				freshen(record, entry.day, () => 1)
			}
			record.lastDay = entry.day
			record.results.unshift({ entryId: entry.id, day: entry.day, tries, clean: cleanIn(tries), result: passed ? 'pass' : 'shaky', testOut: false })
		}
	}
	return out
}

export type SkillState = 'locked' | 'available' | 'learning' | 'unlocked' | 'solid' | 'mastered'

/** Where a skill is. `reachable`: whether the tree has it in reach. */
export function stateOf(record: SkillRecord | undefined, reachable: boolean, rules: Rules): SkillState {
	const passes = record?.passes ?? 0
	if (passes >= rules.master) return 'mastered'
	if (passes >= rules.solid) return 'solid'
	if (record?.open) return 'unlocked'
	if (passes || record?.through) return 'learning'
	return reachable ? 'available' : 'locked'
}

export function sayState(state: SkillState, passes: number, rules: Rules): string {
	if (state === 'learning') return `${passes} of ${rules.unlock}`
	return { locked: 'Locked', available: 'Available', unlocked: 'Unlocked', solid: 'Solid', mastered: 'Mastered' }[state]
}

/** How far a skill was before the log, in words. */
export const sayStood = (stood: Stood): string => (typeof stood === 'number' ? (stood === 1 ? '1 pass' : `${stood} passes`) : { unlocked: 'Unlocked', solid: 'Solid', mastered: 'Mastered' }[stood])

/** The next thing to reach and how far it is, 0 to 1, from the last. */
export function nextStop(passes: number, rules: Rules): { at: number; name: string; fraction: number } | null {
	const stops = [
		{ from: 0, at: rules.unlock, name: 'unlocks it' },
		{ from: rules.unlock, at: rules.solid, name: 'makes it solid' },
		{ from: rules.solid, at: rules.master, name: 'masters it' },
	]
	const stop = stops.find((s) => passes < s.at)
	return stop ? { at: stop.at, name: stop.name, fraction: (passes - stop.from) / Math.max(1, stop.at - stop.from) } : null
}

/** What a result says of itself, in the session and in the log. */
export function sayResult(result: Pick<Result, 'result' | 'clean' | 'tries' | 'testOut'>): string {
	const score = `${result.clean} of ${result.tries.length}`
	const what = {
		pass: result.testOut ? 'tested out' : 'a pass',
		early: 'clean, too early to count',
		shaky: 'shaky',
		lost: 'lost a pass',
		again: 'not the first test that day',
	}[result.result]
	return `${score}, ${what}`
}

/** A quiz's result: how many of its questions were answered. */
export const sayQuiz = ({ clean, tries, result }: Pick<Result, 'result' | 'clean' | 'tries'>): string =>
	`${tries ? `${clean} of ${tries.length}, ` : ''}${{ pass: 'passed', early: 'right, on the day it was read' }[result as string] ?? 'not passed'}`

/** A tier test's result: how many of its skills held. */
export const sayTier = ({ clean, tries, result }: Pick<Result, 'result' | 'clean' | 'tries'>): string => `${clean} of ${tries.length} skills held${result === 'pass' ? ', passed' : ''}`
