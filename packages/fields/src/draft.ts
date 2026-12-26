import { extensionStore, newRecordId, type StoreRecord } from '@lifeboard/node-kit'

/**
 * A field being drafted: its sources, its areas and tiers, their tests, then its skills one area at a time.
 * It is no tree until the first area is approved (`plant.ts`), so nothing here changes anything else.
 */

export const STOPS = ['Sources', 'Areas and tiers', 'Tests', 'First area'] as const
export type Stop = 0 | 1 | 2 | 3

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
	theory: boolean
	/** The skill of the area it comes after, by id. */
	after: string
	test: Said
	drill: Said
}
export interface DraftTier extends Part {
	test: Said
	skills: DraftSkill[]
}
export interface DraftArea extends Part {
	tiers: DraftTier[]
	/** Its skills are in the tree. */
	planted: boolean
}
export type AnyPart = DraftArea | DraftTier | DraftSkill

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
const stopOf = (v: unknown): Stop => (v === 1 || v === 2 || v === 3 ? v : 0)
const said = (v: unknown): Said => {
	const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
	return { text: str(r.text), by: by(r.by), from: str(r.from) }
}
const part = (r: Record<string, unknown>): Part => ({ id: str(r.id) || newRecordId(), name: str(r.name), by: by(r.by), from: str(r.from), link: str(r.link), notes: strs(r.notes), nodeId: str(r.nodeId) })

export const fieldDrafts = extensionStore<FieldDraft>('ext.fields.drafts', (r) => ({
	id: str(r.id),
	name: str(r.name),
	sources: strs(r.sources),
	stop: stopOf(r.stop),
	reached: stopOf(r.reached),
	areas: maps(r.areas).map((a) => ({
		...part(a),
		planted: a.planted === true,
		tiers: maps(a.tiers).map((t) => ({
			...part(t),
			test: said(t.test),
			skills: maps(t.skills).map((s) => ({ ...part(s), theory: s.theory === true, after: str(s.after), test: said(s.test), drill: said(s.drill) })),
		})),
	})),
	area: str(r.area),
	treeId: str(r.treeId),
	at: typeof r.at === 'number' ? r.at : 0,
}))

export const blankDraft = (): FieldDraft => ({ id: newRecordId(), name: '', sources: [], stop: 0, reached: 0, areas: [], area: '', treeId: '', at: Date.now() })
export const draftsByAge = (): FieldDraft[] => [...fieldDrafts.all()].sort((a, b) => b.at - a.at)

const NOTHING: Said = { text: '', by: 'you', from: '' }
const newPart = (name: string, over: Partial<Part> = {}): Part => ({ id: newRecordId(), name, by: 'you', from: '', link: '', notes: [], nodeId: '', ...over })
export const newSkill = (name: string, over: Partial<DraftSkill> = {}): DraftSkill => ({ ...newPart(name), theory: false, after: '', test: NOTHING, drill: NOTHING, ...over })
export const newTier = (name: string, over: Partial<DraftTier> = {}): DraftTier => ({ ...newPart(name), test: NOTHING, skills: [], ...over })
export const newArea = (name: string, over: Partial<DraftArea> = {}): DraftArea => ({ ...newPart(name), tiers: [], planted: false, ...over })

/* ------------------------------------------------------------------------------------------ reading it */

/** The area whose skills are drafted at the last stop: the one you chose, or the first not in the tree yet. */
export const areaInWork = (draft: FieldDraft): DraftArea | undefined => draft.areas.find((a) => a.id === draft.area && !a.planted) ?? draft.areas.find((a) => !a.planted)

export function partsOf(areas: readonly DraftArea[]): AnyPart[] {
	return areas.flatMap((a) => [a, ...a.tiers.flatMap((t) => [t, ...t.skills])])
}
export const findPart = (draft: FieldDraft, id: string): AnyPart | undefined => partsOf(draft.areas).find((p) => p.id === id)

/** Claude's own, from no source. */
export const isMade = (p: { by: 'you' | 'claude'; from: string }): boolean => p.by === 'claude' && !p.from

/** What stands in the way of approving a stop, in words, or ''. */
export function missingAt(draft: FieldDraft): string {
	if (draft.stop === 0) return draft.name.trim() ? '' : 'Give the field a name first.'
	if (partsOf(draft.areas).some((p) => !p.name.trim())) return 'Something has no name yet.'
	if (draft.stop < 3) {
		if (!draft.areas.length) return 'Add an area first.'
		const bare = draft.areas.find((a) => !a.tiers.length)
		return bare ? `${bare.name} has no tiers yet.` : ''
	}
	const area = areaInWork(draft)
	if (!area) return 'Every area is in the tree.'
	const bare = area.tiers.find((t) => !t.skills.length)
	if (bare) return `${bare.name} has no skills yet.`
	const untested = area.tiers.flatMap((t) => t.skills).find((s) => !s.test.text.trim())
	return untested ? `${untested.name} has no test yet.` : ''
}

/* ----------------------------------------------------------------------------------------- changing it */

type Change = (p: AnyPart) => AnyPart

/** The areas with one part changed. */
export function changePart(areas: readonly DraftArea[], id: string, change: Change): DraftArea[] {
	const at = <T extends AnyPart>(p: T): T => (p.id === id ? (change(p) as T) : p)
	return areas.map((a) => {
		const area = at(a)
		return { ...area, tiers: area.tiers.map((t) => ({ ...at(t), skills: at(t).skills.map(at) })) }
	})
}

/** The areas without one part. What came after a skill comes after what it came after. */
export function dropPart(areas: readonly DraftArea[], id: string): DraftArea[] {
	const all = partsOf(areas)
	const gone = all.find((p) => p.id === id)
	const before = gone && 'after' in gone ? gone.after : ''
	const under = new Set(gone ? partsOf(areas.filter((a) => a.id === id)).concat('skills' in gone ? gone.skills : [], gone).map((p) => p.id) : [])
	return areas
		.filter((a) => a.id !== id)
		.map((a) => ({
			...a,
			tiers: a.tiers.filter((t) => t.id !== id).map((t) => ({ ...t, skills: t.skills.filter((s) => s.id !== id).map((s) => (under.has(s.after) ? { ...s, after: s.after === id ? before : '' } : s)) })),
		}))
}

const swapped = <T extends { id: string }>(list: readonly T[], id: string, by: -1 | 1): T[] | null => {
	const at = list.findIndex((x) => x.id === id)
	if (at < 0) return null
	const next = [...list]
	const to = at + by
	if (to < 0 || to >= next.length) return next
	next.splice(to, 0, ...next.splice(at, 1))
	return next
}

/** One place up or down. Past the end of its tier or area, it goes to the next one. */
export function movePart(areas: readonly DraftArea[], id: string, by: -1 | 1): DraftArea[] {
	const whole = swapped(areas, id, by)
	if (whole) return whole
	const across = <K extends DraftTier | DraftSkill, P extends { id: string }>(parents: readonly P[], kids: (p: P) => readonly K[], put: (p: P, kids: K[]) => P): P[] | null => {
		const at = parents.findIndex((p) => kids(p).some((k) => k.id === id))
		if (at < 0) return null
		const parent = parents[at]!
		const list = kids(parent)
		const last = by < 0 ? list[0] : list[list.length - 1]
		const next = parents[at + by]
		if (last!.id !== id || !next) return parents.map((p, i) => (i === at ? put(p, swapped(list, id, by)!) : p))
		return parents.map((p) => (p === parent ? put(p, list.filter((k) => k.id !== id)) : p === next ? put(p, by < 0 ? [...kids(p), last!] : [last!, ...kids(p)]) : p))
	}
	const tiers = across<DraftTier, DraftArea>(areas, (a) => a.tiers, (a, kids) => ({ ...a, tiers: kids }))
	if (tiers) return tiers
	return areas.map((a) => {
		const moved = across<DraftSkill, DraftTier>(a.tiers, (t) => t.skills, (t, kids) => ({ ...t, skills: kids }))
		return moved ? { ...a, tiers: moved } : a
	})
}
