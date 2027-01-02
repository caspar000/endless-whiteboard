import { extensionStore, newRecordId, type StoreRecord } from '@lifeboard/node-kit'
import { COUNT_UNITS, SET_KINDS, type CountUnit, type SetKind, type ExerciseValue } from '@lifeboard/skill-tree'
import { isDay, type Day } from './days'
import { BRONZE, DEFAULT_RULES, DIAMOND, GRADES, STOOD_RANKS, tally, type Counted, type LogEntry, type LogItem, type Pause, type Rank, type Rules, type Stood } from './rules'

/**
 * What Practice keeps, each a store the app saves to the vault record by record (`Extension.stores`).
 * How a skill stands is in none of them: it is read from the log (`rules.ts`).
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown, otherwise: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : otherwise)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/* ------------------------------------------------------------------------------------------- the log */

const KINDS = ['set', 'moved', 'free', 'recall', 'read', 'quiz', 'cards', 'before', 'cold', 'testout', 'work', 'tier'] as const
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s) : [])

const readStood = (v: unknown): Stood =>
	STOOD_RANKS.find((r) => r === v) ?? (v === 'solid' || v === 'mastered' ? v : typeof v === 'number' && v >= 1 ? Math.min(200, Math.round(v)) : 'unlocked')

const amount = (v: unknown): number => Math.min(1e5, Math.max(0, num(v, 0)))
const readCount = (v: unknown): Counted | null => {
	if (!v || typeof v !== 'object') return null
	const r = v as Record<string, unknown>
	const unit = COUNT_UNITS.find((u) => u === r.unit)
	const reps = str(r.reps)
	return unit ? { unit, did: amount(r.did), missed: amount(r.missed), of: Math.max(1, amount(r.of)), ...(/^[0-3]+$/.test(reps) ? tally(reps) : {}) } : null
}
const readValues = (v: unknown): Record<string, number> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => !!e[0] && typeof e[1] === 'number' && Number.isFinite(e[1]))) : {})

/** Entries from before there were ranks are read as they were written: what they come to is `readLog`'s to say. */
function readItem(r: Record<string, unknown>): LogItem | null {
	const kind = KINDS.find((k) => k === r.kind)
	if (!str(r.nodeId) || !kind) return null
	const uses = ids(r.uses)
	const count = readCount(r.count)
	const values = readValues(r.values)
	return {
		nodeId: str(r.nodeId),
		name: str(r.name),
		kind,
		...(kind === 'set'
			? {
					grade: GRADES.find((g) => g === r.grade) ?? 'got',
					minutes: Math.min(600, Math.max(0.1, num(r.minutes, 1.5))),
					...(str(r.exercise) ? { exercise: str(r.exercise) } : {}),
					...(uses.length ? { uses } : {}),
					...(r.check === true ? { check: true } : {}),
					...(count ? { count } : {}),
					...(Object.keys(values).length ? { values } : {}),
					...(r.warmup === true ? { warmup: true } : {}),
				}
			: {}),
		...(kind === 'moved' ? { to: Math.min(DIAMOND, Math.max(BRONZE, Math.round(num(r.to, BRONZE)))) as Rank } : {}),
		...(kind === 'cold' || kind === 'testout' || kind === 'quiz' ? { tries: str(r.tries).replace(/[^01]/g, '') } : {}),
		...(r.how === 'fine' || r.how === 'shaky' ? { how: r.how } : {}),
		...(kind === 'tier' ? { skills: ids(r.skills) } : {}),
		...(kind === 'before' ? { stood: readStood(r.stood) } : {}),
	}
}

export const practiceLog = extensionStore<LogEntry>('ext.practice.log', (r) =>
	isDay(r.day)
		? {
				id: str(r.id),
				day: r.day,
				at: num(r.at, 0),
				minutes: Math.max(0, num(r.minutes, 0)),
				kind: r.kind === 'session' ? 'session' : 'free',
				items: list(r.items).flatMap((i) => readItem(i) ?? []),
				note: str(r.note),
				...(r.by === 'claude' ? { by: 'claude' as const } : {}),
			}
		: null
)

/* ---------------------------------------------------------------------------- what you say of a skill */

/** Who wrote a test or a drill. Claude's own are marked wherever they show, unless they came from a source. */
export type WrittenBy = 'you' | 'claude' | 'source'

export type SkillType = 'physical' | 'theory' | 'performance'

export interface Drill {
	steps: string[]
	/** Where it comes from, for one taken from a source: `Card College 1, p. 28`. */
	from: string
	by: WrittenBy
}

export interface SkillNotes extends StoreRecord {
	/** The node id. */
	id: string
	list: 'working' | 'queue' | ''
	/** Its place in that list, low first. */
	order: number
	/** Reviews pick it sooner. */
	more: boolean
	/** Your answer to what kind of skill it is, or '' for what its test suggests. */
	type: SkillType | ''
	/** What it is, in words. */
	about: string
	aboutBy: WrittenBy
	aboutFrom: string
	/** Your wording of what counts as clean, or '' for the tree's. */
	test: string
	testBy: WrittenBy
	/** The source it is from. */
	testFrom: string
	drill: Drill | null
	/** For once it has a rank to keep, and for when it is too easy. */
	shorter: string
	harder: string
}

export const BLANK_SKILL: Omit<SkillNotes, 'id'> = { list: '', order: 0, more: false, type: '', about: '', aboutBy: 'you', aboutFrom: '', test: '', testBy: 'you', testFrom: '', drill: null, shorter: '', harder: '' }

const writer = (v: unknown): WrittenBy => (v === 'claude' || v === 'source' ? v : 'you')

function readDrill(raw: unknown): Drill | null {
	if (!raw || typeof raw !== 'object') return null
	const r = raw as Record<string, unknown>
	const steps = (Array.isArray(r.steps) ? r.steps : []).filter((s): s is string => typeof s === 'string' && !!s.trim())
	return steps.length ? { steps, from: str(r.from), by: writer(r.by) } : null
}

export const practiceSkills = extensionStore<SkillNotes>('ext.practice.skills', (r) => ({
	id: str(r.id),
	list: r.list === 'working' || r.list === 'queue' ? r.list : '',
	order: num(r.order, 0),
	more: r.more === true,
	type: r.type === 'physical' || r.type === 'theory' || r.type === 'performance' ? r.type : '',
	about: str(r.about),
	aboutBy: writer(r.aboutBy),
	aboutFrom: str(r.aboutFrom),
	test: str(r.test),
	testBy: writer(r.testBy),
	testFrom: str(r.testFrom),
	drill: readDrill(r.drill),
	shorter: str(r.shorter),
	harder: str(r.harder),
}))

export const skillNotes = (nodeId: string): SkillNotes => practiceSkills.one(nodeId) ?? { id: nodeId, ...BLANK_SKILL }

/** Changes what is kept of a skill. One with nothing left to say is dropped. */
export function editSkill(nodeId: string, patch: Partial<Omit<SkillNotes, 'id'>>): void {
	const next = { ...skillNotes(nodeId), ...patch }
	if (JSON.stringify({ ...next, order: 0 }) === JSON.stringify({ id: nodeId, ...BLANK_SKILL, aboutBy: next.aboutBy, aboutFrom: next.aboutFrom, testBy: next.testBy, testFrom: next.testFrom })) practiceSkills.remove(nodeId)
	else practiceSkills.put(next)
}

export const skillsIn = (which: 'working' | 'queue'): string[] =>
	practiceSkills
		.all()
		.filter((s) => s.list === which)
		.sort((a, b) => a.order - b.order)
		.map((s) => s.id)

/** Puts a skill at the end of a list, or takes it off with ''. */
export function putInList(nodeId: string, which: SkillNotes['list']): void {
	const last = Math.max(0, ...practiceSkills.all().map((s) => s.order))
	editSkill(nodeId, { list: which, order: which ? last + 1 : 0 })
}

/** Moves a skill one place in its list. */
export function moveInList(nodeId: string, by: -1 | 1): void {
	const { list: which } = skillNotes(nodeId)
	if (!which) return
	const ids = skillsIn(which)
	const at = ids.indexOf(nodeId)
	const to = at + by
	if (to < 0 || to >= ids.length) return
	ids.splice(to, 0, ...ids.splice(at, 1))
	practiceSkills.put(...ids.map((id, order) => ({ ...skillNotes(id), order: order + 1 })))
}

/* ------------------------------------------------------------------------------ notes, photos, videos */

export interface NoteFile {
	/** `asset:<hash>`, which is also what keeps it from the clean-up. */
	src: string
	type: string
	name: string
}

export interface PracticeNote extends StoreRecord {
	/** The skill it is about. */
	nodeId: string
	day: Day
	at: number
	text: string
	files: NoteFile[]
}

export const practiceNotes = extensionStore<PracticeNote>('ext.practice.notes', (r) =>
	str(r.nodeId) && isDay(r.day)
		? {
				id: str(r.id),
				nodeId: str(r.nodeId),
				day: r.day,
				at: num(r.at, 0),
				text: str(r.text),
				files: list(r.files).flatMap((f) => (str(f.src).startsWith('asset:') ? [{ src: str(f.src), type: str(f.type), name: str(f.name) }] : [])),
			}
		: null
)

export const notesOf = (nodeId: string): PracticeNote[] =>
	practiceNotes
		.all()
		.filter((n) => n.nodeId === nodeId)
		.sort((a, b) => b.at - a.at)

/* -------------------------------------------------------------------------------------------- routines */

/** One set of a step. */
export interface PlanSet {
	kind: SetKind
	/** How many of each exercise in turn. 0 goes by the exercise, and is all a whole piece has. */
	of: number[]
	/** What to fill in for each exercise in turn, by name. Without one it starts as it was last time. */
	values: Record<string, number>[]
}

/** An exercise done in turn with the step's own, in every set. */
export interface Turn {
	nodeId: string
	exercise: string
}

/** One part of a routine: sets of a skill, something known said from memory, or skills left longest, picked as it starts. */
export interface Step {
	kind: 'sets' | 'recall' | 'revise'
	/** '' for `revise`. */
	nodeId: string
	/** The exercise its sets are of, or '' to go by the skill's own test. */
	exercise: string
	/** How many sets, or for `revise` how many skills. */
	sets: number
	/** For the whole of it. */
	minutes: number
	/** Each set, as many as `sets`, when they aren't all as the exercise says. */
	plan?: PlanSet[]
	/** Exercises done in turn with it: a circuit. */
	with?: Turn[]
	/** Seconds between sets. */
	rest?: number
	/** Counted rep by rep. */
	each?: boolean
}

export interface Routine extends StoreRecord {
	name: string
	/** The field it was made in, by its tree. */
	field: string
	steps: Step[]
}

const readPlan = (v: unknown, turns: number): PlanSet[] =>
	list(v)
		.slice(0, 50)
		.map((s) => ({
			kind: SET_KINDS.find((k) => k === s.kind) ?? 'normal',
			of: Array.from({ length: turns }, (_, i) => amount(Array.isArray(s.of) ? s.of[i] : 0)),
			values: Array.from({ length: turns }, (_, i) => readValues(Array.isArray(s.values) ? s.values[i] : null)),
		}))

/** The parts of a step only some have. */
function readMore(s: Record<string, unknown>): Pick<Step, 'plan' | 'with' | 'rest' | 'each'> {
	const turns = list(s.with).flatMap((t) => (str(t.nodeId) ? [{ nodeId: str(t.nodeId), exercise: str(t.exercise) }] : []))
	const plan = readPlan(s.plan, turns.length + 1)
	const rest = Math.min(3600, Math.round(amount(s.rest)))
	return { ...(plan.length ? { plan } : {}), ...(turns.length ? { with: turns } : {}), ...(rest ? { rest } : {}), ...(s.each === true ? { each: true } : {}) }
}

/** The kinds a routine saved before there were exercises can hold, all of them now sets of the skill. */
const OLD_STEPS = ['cold', 'testout', 'work', 'refresh']

export const practiceRoutines = extensionStore<Routine>('ext.practice.routines', (r) => ({
	id: str(r.id),
	name: str(r.name),
	field: str(r.field),
	steps: list(r.steps).flatMap((s): Step[] => {
		const kind = OLD_STEPS.includes(str(s.kind)) ? 'sets' : (['sets', 'recall', 'revise'] as const).find((k) => k === s.kind)
		if (!kind || (kind !== 'revise' && !str(s.nodeId))) return []
		const more = kind === 'sets' ? readMore(s) : {}
		return [{ kind, nodeId: str(s.nodeId), exercise: str(s.exercise), sets: more.plan?.length ?? Math.min(50, Math.max(1, Math.round(num(s.sets, s.kind === 'cold' || s.kind === 'testout' ? 1 : 3)))), minutes: Math.max(1, num(s.minutes, 2)), ...more }]
	}),
}))

/* ------------------------------------------------------------------------------------ your own counts */

/** How you count an exercise, over what its syllabus says. */
export interface OwnCount extends StoreRecord {
	/** The exercise id, or the node id of a skill without one. */
	id: string
	/** '' for a whole piece. */
	unit: CountUnit | ''
	of: number
	values: ExerciseValue[]
}

export const practiceCounts = extensionStore<OwnCount>('ext.practice.counts', (r) => ({
	id: str(r.id),
	unit: COUNT_UNITS.find((u) => u === r.unit) ?? '',
	of: Math.max(1, amount(r.of) || 10),
	values: list(r.values).flatMap((v) => (str(v.name) ? [{ name: str(v.name), unit: str(v.unit) }] : [])),
}))

/* ------------------------------------------------------------------------------- fields and settings */

/** A tree you practise, with everything hung from it. Nothing else in the vault keeps score. */
export interface Field extends StoreRecord {
	/** The tree id. */
	id: string
	at: number
}

export const practiceFields = extensionStore<Field>('ext.practice.fields', (r) => ({ id: str(r.id), at: num(r.at, 0) }))

export interface PracticePause extends Pause, StoreRecord {}

export const practicePauses = extensionStore<PracticePause>('ext.practice.pauses', (r) => (isDay(r.from) ? { id: str(r.id), from: r.from, to: isDay(r.to) ? r.to : '' } : null))

export interface Settings extends StoreRecord {
	rules: Rules
	/** The next exercise starts by itself after the last set of one. */
	moveOn: boolean
	/** The day the monthly check-up was last done or put off, or ''. */
	checked: Day | ''
	/** The whole list of sets rather than one at a time. */
	asList: boolean
}

/** So many numbers, each within bounds, from what was stored or the usual ones. */
const row = (v: unknown, usual: readonly number[], least: number, most: number): number[] => usual.map((n, i) => clamp(Array.isArray(v) ? v[i] : undefined, n, least, most))
const clamp = (v: unknown, otherwise: number, least: number, most: number): number => Math.min(most, Math.max(least, num(v, otherwise)))
/** Each at least one more than the one before it. */
const rising = (numbers: number[]): number[] => numbers.reduce<number[]>((out, n) => [...out, out.length ? Math.max(n, out.at(-1)! + 1) : n], [])

/** Rules that hold together: each rank starts after the one below it, and nothing fades before it may. */
export function readRules(raw: unknown): Rules {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
	const d = DEFAULT_RULES
	const floors = rising([0, ...row(r.floors, d.floors, 0, 1e6).slice(1)])
	const table = Array.isArray(r.xp) ? r.xp : []
	const freeDays = clamp(r.freeDays, d.freeDays, 0, 3650)
	const fadeLeast = clamp(r.fadeLeast, d.fadeLeast, 1, 36500)
	const masterTop = clamp(r.masterTop, d.masterTop, 0, 1)
	return {
		floors,
		full: Math.max(floors.at(-1)! + 1, clamp(r.full, d.full, 1, 1e7)),
		xp: d.xp.map((usual, i) => row(table[i], usual, 0, 1e4)),
		repShare: clamp(r.repShare, d.repShare, 0, 1),
		loose: clamp(r.loose, d.loose, 0, 1),
		cleanShare: clamp(r.cleanShare, d.cleanShare, 0, 1),
		gotShare: Math.min(clamp(r.cleanShare, d.cleanShare, 0, 1), clamp(r.gotShare, d.gotShare, 0, 1)),
		repeats: row(r.repeats, d.repeats, 0, 10),
		rest: clamp(r.rest, d.rest, 0, 10),
		restMost: clamp(r.restMost, d.restMost, 1, 100),
		step: clamp(r.step, d.step, 0, 1),
		steps: Math.round(clamp(r.steps, d.steps, 0, 100)),
		stepMinutes: clamp(r.stepMinutes, d.stepMinutes, 0, 1440),
		setMinutes: clamp(r.setMinutes, d.setMinutes, 0.1, 600),
		recovery: clamp(r.recovery, d.recovery, 1, 100),
		freeDays,
		fadeDays: Math.max(freeDays + 1, clamp(r.fadeDays, d.fadeDays, 1, 36500)),
		held: clamp(r.held, d.held, 1, 10),
		slipped: clamp(r.slipped, d.slipped, 0.1, 1),
		fadeLeast,
		fadeMost: Math.max(fadeLeast, clamp(r.fadeMost, d.fadeMost, 1, 36500)),
		areas: rising([0, ...row(r.areas, d.areas, 0, 100).slice(1)]),
		masterHigh: Math.max(masterTop, clamp(r.masterHigh, d.masterHigh, 0, 1)),
		masterTop,
	}
}

const NEW_SETTINGS: Settings = { id: 'settings', rules: DEFAULT_RULES, moveOn: false, checked: '', asList: false }

export const practiceSettings = extensionStore<Settings>('ext.practice.settings', (r) => ({ id: 'settings', rules: readRules(r.rules), moveOn: r.moveOn === true, checked: isDay(r.checked) ? r.checked : '', asList: r.asList === true }))

export const settings = (): Settings => practiceSettings.one('settings') ?? NEW_SETTINGS
export const editSettings = (patch: Partial<Omit<Settings, 'id'>>): void => practiceSettings.put({ ...settings(), ...patch })

export { newRecordId }
