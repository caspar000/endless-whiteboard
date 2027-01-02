import { extensionStore, titleCase, type StoreRecord } from '@lifeboard/node-kit'
import { dayOf, isDay, type Day } from '@lifeboard/practice'
import { ATTRIBUTES, MY_PILLARS, VIEWS, type AttributeShape, type Group, type Part, type ViewShape } from './defaults'
import { MEASURES, type Measure, type Sex } from './measures'

/**
 * What the character page keeps, each a store the app saves to the vault record by record. No score is in
 * any of them: `standing.ts` works them out from the results, the log and the trees every time.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const strs = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && !!s))] : [])
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/* --------------------------------------------------------------------------------------- attributes */

/** A node of a skill tree, with everything that grows from it, counting towards an attribute. */
export interface Link {
	node: string
	/** It adds a little, and can't set the score by itself. */
	small: boolean
	/** The part of the attribute it is for, or '' for the whole of it. */
	part: string
}

export interface Attribute extends AttributeShape {
	id: string
	links: readonly Link[]
	/** Sets logged in Practice count as results. */
	log: boolean
	star: boolean
	/** The score to reach, or 0 for none. */
	target: number
	/** The app's own, removed: kept so that it stays away. */
	gone: boolean
}

/** Only what was changed is saved, over what the app comes with. */
export type SavedAttribute = StoreRecord & Partial<Omit<Attribute, 'id'>>

const readParts = (v: unknown): Part[] => list(v).flatMap((p) => (str(p.id) && str(p.name) ? [{ id: str(p.id), name: str(p.name), measures: strs(p.measures) }] : []))
const readLinks = (v: unknown): Link[] => list(v).flatMap((l) => (str(l.node) ? [{ node: str(l.node), small: l.small === true, part: str(l.part) }] : []))

export const attributeStore = extensionStore<SavedAttribute>('ext.character.attributes', (r) => ({
	id: str(r.id),
	...(str(r.name) ? { name: str(r.name) } : {}),
	...(typeof r.about === 'string' ? { about: r.about } : {}),
	...(Array.isArray(r.measures) ? { measures: strs(r.measures) } : {}),
	...(Array.isArray(r.parts) ? { parts: readParts(r.parts) } : {}),
	...(Array.isArray(r.links) ? { links: readLinks(r.links) } : {}),
	...(r.log === true ? { log: true } : {}),
	...(r.star === true ? { star: true } : {}),
	...(num(r.target) ? { target: Math.min(100, Math.max(0, num(r.target)!)) } : {}),
	...(r.gone === true ? { gone: true } : {}),
}))

const PLAIN: Omit<Attribute, 'id'> = { name: '', about: '', measures: [], parts: [], links: [], log: false, star: false, target: 0, gone: false }

/** An attribute, removed or not, or `undefined` for one that never was. Its name shows in title case, however it was typed. */
function anyAttribute(id: string): Attribute | undefined {
	const [own, saved] = [ATTRIBUTES.get(id), attributeStore.one(id)]
	const name = titleCase(saved?.name ?? own?.name ?? '')
	return name ? { ...PLAIN, ...own, ...saved, name, id } : undefined
}
export const attribute = (id: string): Attribute | undefined => {
	const found = anyAttribute(id)
	return found?.gone ? undefined : found
}
const allIds = (): string[] => [...new Set([...ATTRIBUTES.keys(), ...attributeStore.all().map((a) => a.id)])]
export const attributes = (): Attribute[] => allIds().flatMap((id) => attribute(id) ?? [])
export const removedAttributes = (): Attribute[] => allIds().flatMap((id) => {
	const found = anyAttribute(id)
	return found?.gone ? [found] : []
})

/** Saves a change, and no more of it than differs from the app's own. */
export function editAttribute(id: string, patch: Partial<Omit<Attribute, 'id'>>): void {
	const usual: Omit<Attribute, 'id'> = { ...PLAIN, ...ATTRIBUTES.get(id) }
	const next = { ...attributeStore.one(id), ...patch }
	const kept = Object.entries(next).filter(([key, value]) => key !== 'id' && JSON.stringify(value) !== JSON.stringify(usual[key as keyof typeof usual]))
	if (kept.length) attributeStore.put({ ...Object.fromEntries(kept), id })
	else attributeStore.remove(id)
}

/** The app's own is only put away, so it can come back with its trees. Results stay either way. */
export function removeAttribute(id: string): void {
	if (ATTRIBUTES.has(id)) return editAttribute(id, { gone: true })
	attributeStore.remove(id)
	for (const view of views()) if (view.groups.some((g) => g.attributes.includes(id))) saveView({ ...view, groups: view.groups.map((g) => ({ ...g, attributes: g.attributes.filter((a) => a !== id) })) })
}

/* -------------------------------------------------------------------------------------------- views */

export interface View extends StoreRecord, ViewShape {
	gone: boolean
}

export const viewStore = extensionStore<View>('ext.character.views', (r) =>
	str(r.name) || r.gone === true
		? { id: str(r.id), name: str(r.name), groups: list(r.groups).flatMap((g) => (str(g.id) ? [{ id: str(g.id), name: str(g.name), attributes: strs(g.attributes) }] : [])), gone: r.gone === true }
		: null
)

export const views = (): View[] =>
	[...new Set([...VIEWS.keys(), ...viewStore.all().map((v) => v.id)])].flatMap((id) => {
		const view = viewStore.one(id) ?? { id, gone: false, ...VIEWS.get(id)! }
		// One removed since is left out, and is in its place again when it comes back.
		return view.gone ? [] : [{ ...view, name: titleCase(view.name), groups: view.groups.map((g) => ({ ...g, name: titleCase(g.name), attributes: g.attributes.filter((a) => attribute(a)) })) }]
	})
export const currentView = (): View => views().find((v) => v.id === settings().view) ?? views()[0]!
/** Attributes hidden from the caller because they were removed keep their place. */
export function saveView(view: View): void {
	const before = viewStore.one(view.id) ?? VIEWS.get(view.id)
	const hidden = (g: Group): string[] => (before?.groups.find((b) => b.id === g.id)?.attributes ?? []).filter((a) => anyAttribute(a)?.gone && !g.attributes.includes(a))
	viewStore.put({ ...view, groups: view.groups.map((g) => ({ ...g, attributes: [...g.attributes, ...hidden(g)] })) })
}
export const removeView = (id: string): void => (VIEWS.has(id) ? viewStore.put({ id, name: '', groups: [], gone: true }) : viewStore.remove(id))
/** The view with an attribute put in one of its groups, and taken out of the others. */
export const placed = (view: View, id: string, group: string): View => ({
	...view,
	groups: view.groups.map((g) => ({ ...g, attributes: g.id === group ? [...g.attributes.filter((a) => a !== id), id] : g.attributes.filter((a) => a !== id) })),
})

/* ----------------------------------------------------------------------------------------- measures */

/** A measure of the user's own. There is nothing to compare it with, so it only keeps its history. */
export interface OwnMeasure extends StoreRecord {
	name: string
	unit: string
	lower: boolean
}

export const measureStore = extensionStore<OwnMeasure>('ext.character.measures', (r) => (str(r.name) ? { id: str(r.id), name: str(r.name), unit: str(r.unit), lower: r.lower === true } : null))

const asMeasure = ({ id, name, unit, lower }: OwnMeasure): Measure => ({ id, name: titleCase(name), unit, lower, written: unit === 'time' ? 'time' : 'number', least: -1e9, most: 1e9, needs: [], note: 'Your own. Nothing is published to compare it with, so it keeps a history and gives no score.' })
export const measure = (id: string): Measure | undefined => {
	const own = measureStore.one(id)
	return MEASURES.get(id) ?? (own && asMeasure(own))
}
export const measures = (): Measure[] => [...MEASURES.values(), ...measureStore.all().map(asMeasure)]

/* ------------------------------------------------------------------------------------------ results */

export interface Result extends StoreRecord {
	measure: string
	day: Day
	/** When it was written down, ms: the order of a day's results. */
	at: number
	value: number
	/** For a lift of several reps. */
	reps?: number
	/** Which one, for a measure that has several: the language. */
	label: string
	note: string
	/** Set when Claude wrote it down from what you told it. */
	by?: 'claude'
}

export const resultStore = extensionStore<Result>('ext.character.results', (r) => {
	const value = num(r.value)
	if (!str(r.measure) || !isDay(r.day) || value === undefined) return null
	const reps = num(r.reps)
	return { id: str(r.id), measure: str(r.measure), day: r.day, at: num(r.at) ?? 0, value, ...(reps && reps > 1 ? { reps: Math.round(reps) } : {}), label: str(r.label), note: str(r.note), ...(r.by === 'claude' ? { by: 'claude' as const } : {}) }
})

/* ----------------------------------------------------------------------------------------- settings */

export interface Settings extends StoreRecord {
	sex: Sex | ''
	born: Day | ''
	/** cm, or 0 for not said. */
	height: number
	/** Empty attributes count as 0 instead of being skipped. */
	zero: boolean
	/** Scores show the best ever, without fading. */
	bestEver: boolean
	targets: boolean
	view: string
}

export const settingsStore = extensionStore<Settings>('ext.character.settings', (r) => ({
	id: 'settings',
	sex: r.sex === 'male' || r.sex === 'female' ? r.sex : '',
	born: isDay(r.born) && r.born <= dayOf() ? r.born : '',
	height: Math.min(260, Math.max(0, num(r.height) ?? 0)),
	zero: r.zero === true,
	bestEver: r.bestEver === true,
	targets: r.targets === true,
	view: str(r.view) || MY_PILLARS,
}))

const NEW_SETTINGS: Settings = { id: 'settings', sex: '', born: '', height: 0, zero: false, bestEver: false, targets: false, view: MY_PILLARS }
export const settings = (): Settings => settingsStore.one('settings') ?? NEW_SETTINGS
export const editSettings = (patch: Partial<Omit<Settings, 'id'>>): void => settingsStore.put({ ...settings(), ...patch })
