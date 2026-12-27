import { extensionStore, newRecordId, type StoreRecord } from '@lifeboard/node-kit'
import { isDay, type Day } from './days'
import { DEFAULT_RULES, type LogEntry, type LogItem, type Pause, type Rules, type Stood } from './rules'

/**
 * What Practice keeps, each a store the app saves to the vault record by record (`Extension.stores`).
 * How a skill stands is in none of them: it is read from the log (`rules.ts`).
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown, otherwise: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : otherwise)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/* ------------------------------------------------------------------------------------------- the log */

const readStood = (v: unknown): Stood => (v === 'solid' || v === 'mastered' ? v : typeof v === 'number' && v >= 1 ? Math.min(200, Math.round(v)) : 'unlocked')

function readItem(r: Record<string, unknown>): LogItem | null {
	const kind = (['cold', 'testout', 'work', 'recall', 'tier', 'read', 'quiz', 'cards', 'free', 'before'] as const).find((k) => k === r.kind)
	if (!str(r.nodeId) || !kind) return null
	return {
		nodeId: str(r.nodeId),
		name: str(r.name),
		kind,
		...(kind === 'cold' || kind === 'testout' || kind === 'quiz' ? { tries: str(r.tries).replace(/[^01]/g, '') } : {}),
		...(r.how === 'fine' || r.how === 'shaky' ? { how: r.how } : {}),
		...(kind === 'tier' && Array.isArray(r.skills) ? { skills: r.skills.filter((s): s is string => typeof s === 'string') } : {}),
		...(kind === 'before' ? { stood: readStood(r.stood), ...(r.out === true ? { out: true } : {}) } : {}),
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
	/** For once it is solid, and for when it is too easy. */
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

export interface Step {
	kind: 'cold' | 'testout' | 'work' | 'refresh' | 'recall' | 'note'
	/** '' for the note at the end. */
	nodeId: string
	minutes: number
	/** What to do, for work: one step of its drill. */
	text: string
}

export interface Routine extends StoreRecord {
	name: string
	/** The field it was made in, by its tree. */
	field: string
	steps: Step[]
}

const STEP_KINDS = ['cold', 'testout', 'work', 'refresh', 'recall', 'note'] as const

export const practiceRoutines = extensionStore<Routine>('ext.practice.routines', (r) => ({
	id: str(r.id),
	name: str(r.name),
	field: str(r.field),
	steps: list(r.steps).flatMap((s) => {
		const kind = STEP_KINDS.find((k) => k === s.kind)
		return kind && (kind === 'note' || str(s.nodeId)) ? [{ kind, nodeId: str(s.nodeId), minutes: Math.max(1, num(s.minutes, 2)), text: str(s.text) }] : []
	}),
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

interface Settings extends StoreRecord {
	rules: Rules
	/** The next step starts by itself when a timer ends. */
	moveOn: boolean
}

const whole = (v: unknown, otherwise: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(num(v, otherwise))))

/** Rules that hold together: passes to be solid come after those to unlock, and a pass can be reached. */
export function readRules(raw: unknown): Rules {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
	const d = DEFAULT_RULES
	const tries = whole(r.tries, d.tries, 1, 50)
	const clean = whole(r.clean, d.clean, 1, tries)
	const unlock = whole(r.unlock, d.unlock, 1, 50)
	const solid = whole(r.solid, d.solid, unlock + 1, 100)
	const gaps = (Array.isArray(r.gaps) ? r.gaps : []).filter((g): g is number => typeof g === 'number' && g >= 0).map((g) => Math.min(3650, Math.round(g)))
	return { tries, clean, lost: whole(r.lost, d.lost, 0, clean), unlock, solid, master: whole(r.master, d.master, solid + 1, 200), gaps: gaps.length ? gaps : d.gaps }
}

export const practiceSettings = extensionStore<Settings>('ext.practice.settings', (r) => ({ id: 'settings', rules: readRules(r.rules), moveOn: r.moveOn === true }))

export const settings = (): Settings => practiceSettings.one('settings') ?? { id: 'settings', rules: DEFAULT_RULES, moveOn: false }
export const editSettings = (patch: Partial<Omit<Settings, 'id'>>): void => practiceSettings.put({ ...settings(), ...patch })

export { newRecordId }
