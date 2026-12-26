import { atom } from '@lifeboard/canvas'
import { closeWindow, newRecordId, openWindow, type WindowParams } from '@lifeboard/node-kit'
import type { OnBoard } from '@lifeboard/skill-tree'
import { dayOf } from './days'
import type { LogEntry, LogItem, Result, SkillState } from './rules'
import { nodeName, practisedSkills, recordOf, skillState } from './skills'
import { practiceLog, settings, type Step } from './store'

export const SESSION_WINDOW = 'practice.session'
export const REVIEW_WINDOW = 'practice.review'
export const NOTE_WINDOW = 'practice.note'
export const SKILL_WINDOW = 'practice.skill'

/** What a session or a review opened from a board is opened with: only that board's skills are picked for it. */
export const forBoard = (board?: OnBoard): WindowParams => (board ? { board: board.id, name: board.name, roots: board.roots } : {})
export const boardOf = ({ board, name, roots }: WindowParams): OnBoard | undefined => (board && roots ? { id: board, name: name ?? '', roots } : undefined)

/**
 * The session going on. Each result is in the log as soon as it is known, under one entry, so a closed tab
 * loses the place in the session and none of the practice.
 */
export interface Session {
	/** The log entry it writes, made with the first thing worth keeping. */
	entryId: string
	steps: Step[]
	at: number
	/** Seconds spent on each step, up to when the timer was last started. */
	spent: number[]
	/** When the timer was started, ms, or null while paused. */
	since: number | null
	/** The tries of each cold test so far, by step. */
	tries: Record<number, string>
	note: string
	/** The node whose tier test this is. */
	tier?: string
	done: boolean
	/** How the skills stood when it began, to say at the end what it changed. */
	before: Record<string, SkillState>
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
		return saved && Date.now() - saved.at < STALE && Array.isArray(saved.session?.steps) ? { ...saved.session, since: null } : null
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

export function startSession(steps: readonly Step[], tier?: string): void {
	if (!steps.length) return
	const running = session.get()
	if (running && !running.done) finish()
	set({ entryId: newRecordId(), steps: [...steps], at: 0, spent: steps.map(() => 0), since: Date.now(), tries: {}, note: '', ...(tier ? { tier } : {}), done: false, before: states() })
	openWindow(SESSION_WINDOW)
}

export function setRunning(running: boolean): void {
	const s = session.get()
	if (!s || s.done || (s.since !== null) === running) return
	set({ ...s, spent: spentNow(s), since: running ? Date.now() : null })
}

export function goToStep(at: number): void {
	const s = session.get()
	if (!s || s.done || at < 0) return
	if (at >= s.steps.length) return finish()
	const next = { ...s, spent: spentNow(s), at, since: s.since === null ? null : Date.now() }
	set(next)
	write(next)
}

export const isTest = (step: Step | undefined): boolean => step?.kind === 'cold' || step?.kind === 'testout'
/** How many tries a step takes: a recall is one answer. */
const triesOf = (step: Step | undefined): number => (isTest(step) ? settings().rules.tries : step?.kind === 'recall' ? 1 : 0)

export function addTry(clean: boolean): void {
	const s = session.get()
	const had = s?.tries[s.at] ?? ''
	if (s && had.length < triesOf(s.steps[s.at])) setTries(had + (clean ? '1' : '0'))
}

export const undoTry = (): void => setTries((getSession()?.tries[getSession()!.at] ?? '').slice(0, -1))

/** All tries of the test at once, for someone who counted them with their hands full. */
export const setClean = (clean: number): void => setTries('1'.repeat(clean) + '0'.repeat(settings().rules.tries - clean))

function setTries(tries: string): void {
	const s = session.get()
	if (!s || s.done || !triesOf(s.steps[s.at])) return
	const next = { ...s, tries: { ...s.tries, [s.at]: tries } }
	set(next)
	write(next)
}

export function setNote(note: string): void {
	const s = session.get()
	if (!s) return
	const next = { ...s, note }
	set(next)
	write(next)
}

/** What the session has to say for itself so far. A test counts once all its tries are in, other work once it was stayed with. */
function itemsOf(s: Session): LogItem[] {
	const spent = spentNow(s)
	const { tries: need } = settings().rules
	const out: LogItem[] = []
	s.steps.forEach((step, i) => {
		const base = { nodeId: step.nodeId, name: nodeName(step.nodeId) }
		if (step.kind === 'cold' || step.kind === 'testout') {
			const tries = s.tries[i] ?? ''
			if (tries.length >= need) out.push({ ...base, kind: step.kind, tries })
		} else if (step.kind === 'recall') {
			if (s.tries[i]) out.push({ ...base, kind: 'recall', how: s.tries[i] === '1' ? 'fine' : 'shaky' })
		} else if (step.kind !== 'note' && (spent[i] ?? 0) >= 20) {
			// Three steps of one drill are one piece of work on that skill.
			if (!out.some((o) => o.nodeId === step.nodeId && o.kind === 'work')) out.push({ ...base, kind: 'work' })
		}
	})
	// Left halfway it was some cold tests and no tier test.
	if (s.tier && out.filter((o) => o.kind === 'cold' || o.kind === 'testout').length === s.steps.length) {
		out.push({ nodeId: s.tier, name: nodeName(s.tier), kind: 'tier', skills: s.steps.map((step) => step.nodeId) })
	}
	return out
}

function write(s: Session): void {
	const items = itemsOf(s)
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
	if (!s || s.done) return
	const next = { ...s, spent: spentNow(s), since: null, done: true }
	write(next)
	set(next)
}

export function leaveSession(): void {
	finish()
	set(null)
	closeWindow(SESSION_WINDOW)
}

/** The result of a step's test, once all its tries are in: the log has judged it. */
export function resultOf(s: Session, step: number): Result | undefined {
	const nodeId = s.steps[step]?.nodeId
	const nth = s.steps.slice(0, step).filter((x, i) => x.nodeId === nodeId && isTest(x) && (s.tries[i] ?? '').length >= settings().rules.tries).length
	if ((s.tries[step] ?? '').length < settings().rules.tries) return undefined
	return recordOf(nodeId ?? '')
		?.results.filter((r) => r.entryId === s.entryId)
		.reverse()[nth]
}

/** What changed since it began: skills that moved up, and those now in reach. */
export function changes(s: Session): { nodeId: string; from: SkillState; to: SkillState }[] {
	return Object.entries(states()).flatMap(([nodeId, to]) => {
		const from = s.before[nodeId]
		return from && from !== to ? [{ nodeId, from, to }] : []
	})
}

export const openSkill = (nodeId: string): void => openWindow(SKILL_WINDOW, { nodeId })
