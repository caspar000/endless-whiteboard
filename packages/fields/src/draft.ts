import { extensionStore, newRecordId, type StoreRecord } from '@lifeboard/node-kit'

/**
 * A field being drafted: its sources, its areas, then its skills one area at a time. It is no tree until the
 * first area is approved (`plant.ts`), so nothing here changes anything else.
 */

export const STOPS = ['Sources', 'Areas', 'First area'] as const
export type Stop = 0 | 1 | 2

/**
 * How the skills of an area get harder: by the kind of task (packages/skill-tree/guide/SKILL.md). They sort
 * the draft and are no nodes. How good someone is has names of its own, the ranks in Practice.
 */
export const STEPS = [
	{ name: 'Basics', about: 'One problem at a time, in its simplest form.' },
	{ name: 'Whole Tasks', about: 'An ordinary whole thing, done correctly, then again from memory.' },
	{ name: 'Without Help', about: 'You decide or invent it yourself, then check it.' },
	{ name: 'Hard Cases', about: 'Speed, awkward positions, movement, several things at once.' },
	{ name: 'Your Own', about: 'It serves an idea of yours and still holds when the task changes.' },
] as const

/** Words, and who wrote them. Claude's that name no source are marked as added by it. */
export interface Said {
	text: string
	by: 'you' | 'claude'
	/** The source, in words: `Card College 1, p. 28`. */
	from: string
}

interface Part {
	id: string
	name: string
	/** What a skill is, or what an area holds and leaves to its neighbours. */
	about: string
	by: 'you' | 'claude'
	from: string
	/** Opens the place it is from in the Library. */
	link: string
	/** Your comments, for Claude to act on. */
	notes: string[]
	/** The node it became. */
	nodeId: string
}
export interface DraftSkill extends Part {
	/** Where it is in `STEPS`. */
	step: number
	theory: boolean
	/** The skill of the area it comes after, by id. */
	after: string
	test: Said
	drill: Said
}
export interface DraftArea extends Part {
	/** By step, the easiest first. */
	skills: DraftSkill[]
	/** Its skills are in the tree. */
	planted: boolean
}
export type AnyPart = DraftArea | DraftSkill

export interface FieldDraft extends StoreRecord {
	name: string
	/** Library sources, by id. */
	sources: string[]
	stop: Stop
	/** The furthest stop reached: those before it are approved. */
	reached: Stop
	areas: DraftArea[]
	/** The area whose skills are being drafted. */
	area: string
	/** The tree it became. */
	treeId: string
	at: number
}

/* ------------------------------------------------------------------------------------------ the store */

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const maps = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) : [])
const by = (v: unknown): 'you' | 'claude' => (v === 'claude' ? 'claude' : 'you')
/** A draft from when there was a stop for tests has one more: both it and the last are the last now. */
const stopOf = (v: unknown): Stop => (v === 1 ? 1 : v === 2 || v === 3 ? 2 : 0)
const said = (v: unknown): Said => {
	const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
	return { text: str(r.text), by: by(r.by), from: str(r.from) }
}
const part = (r: Record<string, unknown>): Part => ({ id: str(r.id) || newRecordId(), name: str(r.name), about: str(r.about), by: by(r.by), from: str(r.from), link: str(r.link), notes: strs(r.notes), nodeId: str(r.nodeId) })

const stepOf = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.min(Math.floor(v), STEPS.length - 1) : 0)
const skillOf = (s: Record<string, unknown>, step: unknown): DraftSkill => ({ ...part(s), step: stepOf(step), theory: s.theory === true, after: str(s.after), test: said(s.test), drill: said(s.drill) })

export const fieldDrafts = extensionStore<FieldDraft>('ext.fields.drafts', (r) => ({
	id: str(r.id),
	name: str(r.name),
	sources: strs(r.sources),
	stop: stopOf(r.stop),
	reached: stopOf(r.reached),
	areas: maps(r.areas).map((a) => ({
		...part(a),
		planted: a.planted === true,
		// Skills were once under tiers of the area's own.
		skills: [...maps(a.skills).map((s) => skillOf(s, s.step)), ...maps(a.tiers).flatMap((t, i) => maps(t.skills).map((s) => skillOf(s, i)))],
	})),
	area: str(r.area),
	treeId: str(r.treeId),
	at: typeof r.at === 'number' ? r.at : 0,
}))

export const blankDraft = (): FieldDraft => ({ id: newRecordId(), name: '', sources: [], stop: 0, reached: 0, areas: [], area: '', treeId: '', at: Date.now() })
export const draftsByAge = (): FieldDraft[] => [...fieldDrafts.all()].sort((a, b) => b.at - a.at)

const NOTHING: Said = { text: '', by: 'you', from: '' }
const newPart = (name: string, over: Partial<Part> = {}): Part => ({ id: newRecordId(), name, about: '', by: 'you', from: '', link: '', notes: [], nodeId: '', ...over })
export const newSkill = (name: string, over: Partial<DraftSkill> = {}): DraftSkill => ({ ...newPart(name), step: 0, theory: false, after: '', test: NOTHING, drill: NOTHING, ...over })
export const newArea = (name: string, over: Partial<DraftArea> = {}): DraftArea => ({ ...newPart(name), skills: [], planted: false, ...over })

/* ------------------------------------------------------------------------------------------ reading it */

/** The area whose skills are drafted at the last stop: the one you chose, or the first not in the tree yet. */
export const areaInWork = (draft: FieldDraft): DraftArea | undefined => draft.areas.find((a) => a.id === draft.area && !a.planted) ?? draft.areas.find((a) => !a.planted)

export function partsOf(areas: readonly DraftArea[]): AnyPart[] {
	return areas.flatMap((a) => [a, ...a.skills])
}
export const findPart = (draft: FieldDraft, id: string): AnyPart | undefined => partsOf(draft.areas).find((p) => p.id === id)

/** Claude's own, from no source. */
export const isMade = (p: { by: 'you' | 'claude'; from: string }): boolean => p.by === 'claude' && !p.from

/** What stands in the way of approving a stop, in words, or ''. */
export function missingAt(draft: FieldDraft): string {
	if (draft.stop === 0) return draft.name.trim() ? '' : 'Give the field a name first.'
	if (partsOf(draft.areas).some((p) => !p.name.trim())) return 'Something has no name yet.'
	if (draft.stop === 1) return draft.areas.length ? '' : 'Add an area first.'
	const area = areaInWork(draft)
	if (!area) return 'Every area is in the tree.'
	if (!area.skills.length) return `${area.name} has no skills yet.`
	const untested = area.skills.find((s) => !s.test.text.trim())
	return untested ? `${untested.name} doesn’t say what it asks for yet.` : ''
}

/* ----------------------------------------------------------------------------------------- changing it */

type Change = (p: AnyPart) => AnyPart

/** The areas with one part changed. */
export function changePart(areas: readonly DraftArea[], id: string, change: Change): DraftArea[] {
	const at = <T extends AnyPart>(p: T): T => (p.id === id ? (change(p) as T) : p)
	return areas.map((a) => {
		const area = at(a)
		return { ...area, skills: area.skills.map(at) }
	})
}

export const byStep = (skills: readonly DraftSkill[]): DraftSkill[] => [...skills].sort((a, b) => a.step - b.step)

/** The areas without one part. What came after a skill comes after what it came after. */
export function dropPart(areas: readonly DraftArea[], id: string): DraftArea[] {
	return areas
		.filter((a) => a.id !== id)
		.map((a) => {
			const gone = a.skills.find((s) => s.id === id)
			return gone ? { ...a, skills: a.skills.filter((s) => s !== gone).map((s) => (s.after === id ? { ...s, after: gone.after } : s)) } : a
		})
}

const swapped = <T,>(list: readonly T[], at: number, to: number): T[] => {
	const next = [...list]
	if (to >= 0 && to < next.length) next.splice(to, 0, ...next.splice(at, 1))
	return next
}

/** One place up or down. A skill past the end of its step goes to the next one. */
export function movePart(areas: readonly DraftArea[], id: string, by: -1 | 1): DraftArea[] {
	const whole = areas.findIndex((a) => a.id === id)
	if (whole >= 0) return swapped(areas, whole, whole + by)
	return areas.map((a) => {
		const at = a.skills.findIndex((s) => s.id === id)
		const skill = a.skills[at]
		if (!skill) return a
		if (a.skills[at + by]?.step === skill.step) return { ...a, skills: swapped(a.skills, at, at + by) }
		const step = Math.min(STEPS.length - 1, Math.max(0, skill.step + by))
		return { ...a, skills: a.skills.map((s) => (s === skill ? { ...s, step } : s)) }
	})
}
