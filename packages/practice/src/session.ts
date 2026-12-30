import { atom } from '@lifeboard/canvas'
import { closeWindow, newRecordId, openWindow, type WindowParams } from '@lifeboard/node-kit'
import type { OnBoard } from '@lifeboard/skill-tree'
import { dayOf } from './days'
import { nextTests, toAssess, type Tested } from './assess'
import { aimOf, exercisesIn, kindOf, planOf, plainSet, turnsOf, withPlan } from './exercises'
import { oneSet } from './plan'
import { gradeOf, type AreaStanding, type Counted, type Grade, type LogEntry, type LogItem, type Rank, type SetResult, type SkillState } from './rules'
import { areaOf, nodeName, practisedSkills, rankedIn, recordOf, skillState, standingOfSkills } from './skills'
import { editSettings, practiceLog, settings, type Step } from './store'

export const SESSION_WINDOW = 'practice.session'
export const REVIEW_WINDOW = 'practice.review'
export const NOTE_WINDOW = 'practice.note'
export const SKILL_WINDOW = 'practice.skill'

/** What a session or a review opened from a board is opened with: only that board's skills are picked for it. */
export const forBoard = (board?: OnBoard): WindowParams => (board ? { board: board.id, name: board.name, roots: board.roots } : {})
export const boardOf = ({ board, name, roots }: WindowParams): OnBoard | undefined => (board && roots ? { id: board, name: name ?? '', roots } : undefined)

/** One exercise of one set, done or being counted. */
export interface Done {
	step: number
	set: number
	/** Which of the exercises done in turn. */
	turn: number
	item: LogItem
	/** Rep by rep, in order: `1` a good one, `0` a miss. */
	tries?: string
	/** Still being counted. */
	open?: boolean
}

/**
 * The session going on. Each set is in the log as soon as it is graded, under one entry, so a closed tab
 * loses the place in the session and none of the practice.
 */
export interface Session {
	/** The log entry it writes, made with the first thing worth keeping. */
	entryId: string
	/** What it is called: the routine's name, or the skill's. */
	name: string
	steps: Step[]
	at: number
	/** Seconds spent on each step, up to when the timer was last started. */
	spent: number[]
	/** When the timer was started, ms, or null while paused. */
	since: number | null
	/** What was done, in order, and where. */
	done: Done[]
	note: string
	/** Finds out what is left: the monthly check-up, or an assessment of an area, whose next tests depend on the last. */
	check?: { area: string; skills: Tested[]; baseline: Rank | null }
	/** Skills moved down after an assessment, and to which rank. */
	moves: Record<string, Rank>
	over: boolean
	/** How things stood when it began, to say at the end what it changed. */
	before: { states: Record<string, SkillState>; areas: Record<string, number> }
}

const KEY = 'lifeboard:practice-session'
/** A session left alone this long is over. */
const STALE = 6 * 3600_000

const session = atom<Session | null>('lifeboard:practice-session', load())
export const getSession = (): Session | null => session.get()

function load(): Session | null {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; session: Session } | null
		// Paused: whoever comes back starts the timer.
		return saved && Date.now() - saved.at < STALE && Array.isArray(saved.session?.done) && saved.session.done.every((d) => typeof d.set === 'number') && saved.session.before?.areas ? { ...saved.session, since: null } : null
	} catch {
		return null
	}
}

function set(next: Session | null): void {
	session.set(next)
	try {
		if (next) localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), session: { ...next, spent: spentNow(next) } }))
		else localStorage.removeItem(KEY)
	} catch {
		// Without storage a reload ends the session. What was practised is in the log.
	}
}

/** Seconds on each step, the running one included. */
function spentNow(s: Session): number[] {
	const running = s.since === null ? 0 : Math.max(0, (Date.now() - s.since) / 1000)
	return s.spent.map((sec, i) => (i === s.at ? sec + running : sec))
}
export const secondsOn = (s: Session, step: number): number => spentNow(s)[step] ?? 0

const states = (): Record<string, SkillState> => Object.fromEntries([...practisedSkills().keys()].map((id) => [id, skillState(id)]))
const scores = (): Record<string, number> => Object.fromEntries([...new Set([...practisedSkills().keys()].map(areaOf))].map((area) => [area, standingOfSkills(rankedIn(area)).score]))

export function startSession(steps: readonly Step[], name = '', check?: Session['check']): void {
	if (!steps.length) return
	const running = session.get()
	if (running && !running.over) finish()
	set({ entryId: newRecordId(), name, steps: [...steps], at: 0, spent: steps.map(() => 0), since: Date.now(), done: [], note: '', moves: {}, ...(check ? { check } : {}), over: false, before: { states: states(), areas: scores() } })
	openWindow(SESSION_WINDOW)
}

/** An assessment of an area: its first tests, and the rest as it goes. */
export function startAssessment(area: string): void {
	const skills = toAssess(area)
	const next = nextTests(skills, new Map())
	if ('test' in next) startSession(next.test.map(oneSet), nodeName(area), { area, skills, baseline: null })
}

/** The monthly check-up. It counts as done for the month once it is begun. */
export function startCheckUp(steps: readonly Step[]): void {
	editSettings({ checked: dayOf() })
	startSession(steps, 'Monthly check-up', { area: '', skills: [], baseline: null })
}

/** Something more to do in the session that is on, right after the step it is at. */
export function addSteps(steps: readonly Step[]): void {
	const s = session.get()
	if (!s || s.over || !steps.length) return
	const at = s.at + 1
	set({
		...s,
		steps: [...s.steps.slice(0, at), ...steps, ...s.steps.slice(at)],
		spent: [...spentNow(s).slice(0, at), ...steps.map(() => 0), ...s.spent.slice(at)],
		since: s.since === null ? null : Date.now(),
		done: s.done.map((d) => (d.step >= at ? { ...d, step: d.step + steps.length } : d)),
	})
}

export function setRunning(running: boolean): void {
	const s = session.get()
	if (!s || s.over || (s.since !== null) === running) return
	set({ ...s, spent: spentNow(s), since: running ? Date.now() : null })
}

export function goToStep(at: number): void {
	const s = session.get()
	if (!s || s.over || at < 0) return
	if (at >= s.steps.length) return finish()
	const next = { ...s, spent: spentNow(s), at, since: s.since === null ? null : Date.now() }
	set(next)
	write(next)
}

export const doneAt = (s: Session, step: number, set: number, turn: number): Done | undefined => s.done.find((d) => d.step === step && d.set === set && d.turn === turn)

/** How many sets of a step are done, every exercise of them. */
export function setsDone(s: Session, at: number): number {
	const step = s.steps[at]!
	const turns = turnsOf(step).length
	const ends = s.done.filter((d) => d.step === at && !d.open)
	return [...new Set(ends.map((d) => d.set))].filter((set) => ends.filter((d) => d.set === set).length >= turns).length
}

/** Where a step is: the first exercise of the first set still to do. Past the last set it stands at one more. */
export function placeIn(s: Session, at: number): { set: number; turn: number } {
	const step = s.steps[at]!
	const turns = turnsOf(step).length
	for (let set = 0; ; set++) {
		for (let turn = 0; turn < turns; turn++) {
			const done = doneAt(s, at, set, turn)
			if (!done || done.open) return { set, turn }
		}
	}
}

/** Changes the step it is at: its sets, or how it is counted. */
export function editStep(patch: (step: Step) => Step): void {
	const s = session.get()
	if (s && !s.over) set({ ...s, steps: s.steps.map((step, i) => (i === s.at ? patch(step) : step)) })
}
export const recalledIn = (s: Session, step: number): 'fine' | 'shaky' | undefined => s.done.filter((d) => d.step === step).at(-1)?.item.how

function put(done: Session['done']): Session | null {
	const s = session.get()
	if (!s || s.over) return null
	const next = { ...s, done }
	set(next)
	write(next)
	return next
}

/** What the log made of something done. */
export function resultOf(s: Session, done: Done): SetResult | undefined {
	const before = s.done.slice(0, s.done.indexOf(done)).filter((d) => d.item.kind === 'set' && d.item.nodeId === done.item.nodeId).length
	return setsOf(s, done.item.nodeId)[before]
}

interface Place {
	set: number
	turn: number
}

/** Writes one exercise of a set of the step it is at, over what was there. */
function keep(place: Place, said: Partial<LogItem>, more: Pick<Done, 'tries' | 'open'> = {}): SetResult | undefined {
	const s = session.get()
	const step = s?.steps[s.at]
	const had = s && doneAt(s, s.at, place.set, place.turn)
	// A test is one set, taken as it comes.
	if (!s || s.over || step?.kind !== 'sets' || (s.check && s.done.some((d) => d.step === s.at && !d.open))) return undefined
	const exercise = exercisesIn(step)[place.turn]
	if (!exercise) return undefined
	const { id, uses, minutes, skill } = exercise
	const item: LogItem = {
		nodeId: skill,
		name: nodeName(skill),
		kind: 'set',
		minutes,
		...(id ? { exercise: id } : {}),
		...(uses.length ? { uses: [...uses] } : {}),
		...(s.check ? { check: true } : {}),
		...(planOf(step)[place.set]?.kind === 'warmup' ? { warmup: true } : {}),
		...said,
	}
	const done: Done = { step: s.at, ...place, item, ...more }
	const next = put(had ? s.done.map((d) => (d === had ? done : d)) : [...s.done, done])
	if (next?.check && !done.open) lookFurther(next)
	const now = session.get()
	return now ? resultOf(now, done) : undefined
}

/** A whole piece of the step it is at, judged. The log says what it earned: the result is what it made of it. */
export function addSet(grade: Grade, place?: Place): SetResult | undefined {
	const s = session.get()
	return s ? keep(place ?? placeIn(s, s.at), { grade }) : undefined
}

export interface CountSaid {
	did: number
	missed: number
	effortless?: boolean
	values?: Record<string, number>
	tries?: string
	/** More of the same set is coming. */
	open?: boolean
}

/** A set that was counted. One with nothing in it is taken out again. */
export function countSet(place: Place, { did, missed, effortless = false, values = {}, tries, open }: CountSaid): SetResult | undefined {
	const s = session.get()
	const step = s?.steps[s.at]
	const count = step && exercisesIn(step)[place.turn]?.count
	if (!s || !count) return undefined
	if (did + missed <= 0) {
		put(s.done.filter((d) => d !== doneAt(s, s.at, place.set, place.turn)))
		return undefined
	}
	const counted: Counted = { unit: count.unit, did, missed, of: count.of }
	return keep(place, { grade: gradeOf(counted, effortless, settings().rules), count: counted, ...(Object.keys(values).length ? { values } : {}) }, { ...(tries ? { tries } : {}), ...(open ? { open } : {}) })
}

/** One good rep or one miss. The set ends at as many as it asks for, but for one that goes on as long as you can. */
export function countRep(place: Place, good: boolean, values: Record<string, number> = {}): SetResult | undefined {
	const s = session.get()
	const step = s?.steps[s.at]
	if (!s || !step) return undefined
	const planned = planOf(step)[place.set] ?? plainSet(step)
	const exercise = exercisesIn(step)[place.turn]
	if (!exercise?.count) return undefined
	const tries = (doneAt(s, s.at, place.set, place.turn)?.tries ?? '') + (good ? '1' : '0')
	const did = [...tries].filter((t) => t === '1').length
	return countSet(place, { did, missed: tries.length - did, values, tries, open: kindOf(planned, place.turn) === 'max' || tries.length < aimOf(exercise, planned.of[place.turn] ?? 0) })
}

/** Ends a set that was being counted, short or not. */
export function endSet(place: Place): void {
	const s = session.get()
	if (s) put(s.done.map((d) => (d.step === s.at && d.set === place.set && d.turn === place.turn ? { ...d, open: false } : d)))
}

/** One set more in the step it is at, like its last, or one fewer when that one isn't begun. */
export function moreSets(by: 1 | -1): void {
	const s = session.get()
	if (!s) return
	editStep((step) => {
		const plan = planOf(step)
		if (by === 1) return withPlan(step, [...plan, plan.at(-1) ?? plainSet(step)])
		return plan.length > 1 && !s.done.some((d) => d.step === s.at && d.set >= plan.length - 1) ? withPlan(step, plan.slice(0, -1)) : step
	})
}

/** An assessment goes on by what it has found: more tests at the end, or the rank that holds. */
function lookFurther(s: Session): void {
	const check = s.check
	if (!check?.area || s.done.filter((d) => !d.open).length < s.steps.length) return
	const next = nextTests(check.skills, gradesOf(s))
	if ('baseline' in next) set({ ...s, check: { ...check, baseline: next.baseline } })
	else set({ ...s, steps: [...s.steps, ...next.test.map(oneSet)], spent: [...spentNow(s), ...next.test.map(() => 0)], since: s.since === null ? null : Date.now() })
}

/** How each skill's last set went. */
export const gradesOf = (s: Session): Map<string, Grade> => new Map(s.done.flatMap(({ item }) => (item.grade && !item.warmup ? [[item.nodeId, item.grade] as const] : [])))

/** Something known, said from memory. */
export function addRecall(how: 'fine' | 'shaky'): void {
	const s = session.get()
	const step = s?.steps[s.at]
	if (s && step?.kind === 'recall') put([...s.done.filter((d) => d.step !== s.at), { step: s.at, set: 0, turn: 0, item: { nodeId: step.nodeId, name: nodeName(step.nodeId), kind: 'recall', how } }])
}

/** Takes back the last thing done in the step it is at: a rep, or a set. */
export function undo(): void {
	const s = session.get()
	const last = s?.done.filter((d) => d.step === s.at).at(-1)
	// An assessment's next tests follow from the last one, so there it stands.
	if (!s || !last || s.check?.area) return
	if (last.tries && last.tries.length > 1) {
		const tries = last.tries.slice(0, -1)
		const did = [...tries].filter((t) => t === '1').length
		countSet(last, { did, missed: tries.length - did, tries, open: true, ...(last.item.values ? { values: last.item.values } : {}) })
	} else put(s.done.filter((d) => d !== last))
}

export function setNote(note: string): void {
	const s = session.get()
	if (!s) return
	const next = { ...s, note }
	set(next)
	write(next)
}

function write(s: Session): void {
	const items = [...s.done.map((d) => d.item), ...Object.entries(s.moves).map(([nodeId, to]): LogItem => ({ nodeId, name: nodeName(nodeId), kind: 'moved', to }))]
	const had = practiceLog.one(s.entryId)
	if (!items.length && !s.note.trim()) {
		if (had) practiceLog.remove(s.entryId)
		return
	}
	const minutes = Math.max(1, Math.round(spentNow(s).reduce((a, b) => a + b, 0) / 60))
	const entry: LogEntry = { id: s.entryId, day: had?.day ?? dayOf(), at: had?.at ?? Date.now(), minutes, kind: 'session', items, note: s.note.trim() }
	practiceLog.put(entry)
}

/** Ends it, with what was done in the log, and shows what it changed. */
export function finish(): void {
	const s = session.get()
	if (!s || s.over) return
	const next = { ...s, spent: spentNow(s), since: null, over: true }
	write(next)
	set(next)
}

export function leaveSession(): void {
	finish()
	set(null)
	closeWindow(SESSION_WINDOW)
}

/** Every set of it the log has scored, a skill's in the order they were done. */
export const setsOf = (s: Session, nodeId: string): SetResult[] => (recordOf(nodeId)?.sets ?? []).filter((r) => r.entryId === s.entryId).reverse()

/** What it came to for each skill that had a set. */
export const gains = (s: Session): { nodeId: string; from: number; to: number; sets: number }[] =>
	[...new Set(s.done.flatMap((d) => (d.item.kind === 'set' ? [d.item.nodeId] : [])))].flatMap((nodeId) => {
		const sets = setsOf(s, nodeId)
		return sets.length ? [{ nodeId, from: sets[0]!.from, to: sets.at(-1)!.to, sets: sets.filter((r) => !r.warmup).length }] : []
	})

/** Skills that came in reach or opened since it began, without those it had sets of. */
export function opened(s: Session): string[] {
	const now = states()
	const own = new Set(s.done.map((d) => d.item.nodeId))
	return Object.keys(now).filter((id) => s.before.states[id] === 'locked' && now[id] !== 'locked' && !own.has(id))
}

/** The areas it had sets in, with their score before and now. */
export function areasIn(s: Session): { area: string; before: number; now: AreaStanding }[] {
	return [...new Set(gains(s).map((g) => areaOf(g.nodeId)))].map((area) => ({ area, before: s.before.areas[area] ?? 0, now: standingOfSkills(rankedIn(area)) }))
}

/** Moves a skill down after an assessment, or with null leaves it where it was. In the same entry of the log. */
export function moveDown(nodeId: string, to: Rank | null): void {
	const s = session.get()
	if (!s) return
	const { [nodeId]: _, ...others } = s.moves
	const next = { ...s, moves: to === null ? others : { ...others, [nodeId]: to } }
	set(next)
	write(next)
}

export const openSkill = (nodeId: string): void => openWindow(SKILL_WINDOW, { nodeId })
