import { extensionStore, type StoreRecord } from '@lifeboard/node-kit'
import { COUNT_UNITS, isMap, list, parseSetLine, qualify, slug, text, type DocTree, type Exercise, type ExerciseCount, type ExerciseShow, type ExerciseValue, type Module, type RoutineStep } from '@lifeboard/skill-tree'

/**
 * The `exercises:` and `modules:` of a syllabus (docs/practice-xp-plan.md): what to do for a skill, what
 * each answer means for it, and routines to learn a few skills together by. They are kept in the vault
 * beside the syllabus, and reach whoever runs them through the skill tree's sources (syllabusSource.ts).
 * Nothing here knows what the skills are.
 */

interface Kept extends StoreRecord {
	/** Its place in the file. */
	order: number
	/** The board whose import brought it and has not confirmed it; '' once confirmed. */
	draft: string
}
export type KeptExercise = Exercise & Kept
export type KeptModule = Module & Kept

const num = (v: unknown, otherwise: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : otherwise)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])

const readShow = (v: unknown): ExerciseShow | null =>
	isMap(v) ? { url: str(v.url), from: Math.max(0, num(v.from, 0)), to: Math.max(0, num(v.to, 0)), page: str(v.page), picture: str(v.picture), title: str(v.title) } : null

const readStep = (v: unknown): RoutineStep[] => {
	if (!isMap(v)) return []
	const minutes = Math.max(1, num(v.minutes, 3))
	if (str(v.exercise)) return [{ exercise: str(v.exercise), sets: Math.max(1, Math.round(num(v.sets, 3))), minutes, ...(strs(v.plan).length ? { plan: strs(v.plan) } : {}), ...(strs(v.with).length ? { with: strs(v.with) } : {}), ...(num(v.rest, 0) > 0 ? { rest: num(v.rest, 0) } : {}) }]
	return num(v.revise, 0) >= 1 ? [{ revise: Math.round(num(v.revise, 1)), minutes }] : []
}

const readCount = (v: unknown): ExerciseCount | null => {
	const unit = isMap(v) && COUNT_UNITS.find((u) => u === v.unit)
	return isMap(v) && unit ? { unit, of: Math.max(1, num(v.of, 10)) } : null
}
const readValues = (v: unknown): ExerciseValue[] => (Array.isArray(v) ? v.flatMap((x) => (isMap(x) && str(x.name) ? [{ name: str(x.name), unit: str(x.unit) }] : [])) : [])

/** The parts of an exercise only some have, left out where there is nothing. */
const more = (count: ExerciseCount | null, values: readonly ExerciseValue[], measure: string): Pick<Exercise, 'count' | 'values' | 'measure'> => ({ ...(count ? { count } : {}), ...(values.length ? { values } : {}), ...(measure ? { measure } : {}) })

export const syllabusExercises = extensionStore<KeptExercise>('ext.syllabus.exercises', (r) => {
	if (!str(r.skill)) return null
	const results = isMap(r.results) ? r.results : {}
	return {
		id: str(r.id),
		order: num(r.order, 0),
		draft: str(r.draft),
		name: str(r.name),
		skill: str(r.skill),
		uses: strs(r.uses),
		do: str(r.do),
		minutes: Math.max(0.1, num(r.minutes, 1.5)),
		show: readShow(r.show),
		results: { missed: str(results.missed), got: str(results.got), clean: str(results.clean), effortless: str(results.effortless) },
		...more(readCount(r.count), readValues(r.values), str(r.measure)),
	}
})

export const syllabusModules = extensionStore<KeptModule>('ext.syllabus.modules', (r) => ({
	id: str(r.id),
	order: num(r.order, 0),
	draft: str(r.draft),
	title: str(r.title),
	about: str(r.about),
	skills: strs(r.skills),
	routine: Array.isArray(r.routine) ? r.routine.flatMap(readStep) : [],
}))

const inOrder = (a: Kept, b: Kept) => a.order - b.order
export const getExercises = (): KeptExercise[] => syllabusExercises.all().filter((e) => !e.draft).sort(inOrder)
export const getModules = (): KeptModule[] => syllabusModules.all().filter((m) => !m.draft).sort(inOrder)

/* ------------------------------------------------------------------------------------- reading a file */

/** `1:15`, `1:02:15` or a number of seconds; null for anything else. */
export function seconds(value: unknown): number | null {
	if (typeof value === 'number' && value >= 0) return value
	const said = text(value)
	if (!/^\d+(:[0-5]?\d){0,2}$/.test(said)) return null
	return said.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function parseShow(value: unknown, path: string, errors: string[]): ExerciseShow | null {
	if (value === undefined || value === null) return null
	if (!isMap(value)) {
		errors.push(`${path}: show is a map with url, page or picture`)
		return null
	}
	const url = text(value.url)
	const picture = text(value.picture)
	const page = text(value.page)
	if (url && !/^https:\/\/\S+$/.test(url)) errors.push(`${path}: url is an https: link`)
	if (picture && !/^(https:\/\/|\/(?!\/))\S+$/.test(picture)) errors.push(`${path}: picture is an https: link, or a path on this app`)
	if (!url && !picture && !page) errors.push(`${path}: show needs a url, a page or a picture`)
	const [from, to] = [seconds(value.from ?? 0), seconds(value.to ?? 0)]
	if (from === null || to === null) errors.push(`${path}: from and to are times such as "1:15"`)
	else if (to && to <= from) errors.push(`${path}: a clip ends after it starts`)
	return { url, from: from ?? 0, to: to ?? 0, page, picture, title: text(value.title) }
}

/** `10`, `10 reps`, `45 seconds` or `400 metres`. */
function parseCount(value: unknown, path: string, errors: string[]): ExerciseCount | null {
	if (value === undefined || value === null || value === '') return null
	const [, of, word] = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i.exec(text(value)) ?? []
	const unit = COUNT_UNITS.find((u) => u === (word?.toLowerCase() || 'reps'))
	if (Number(of) > 0 && unit) return { unit, of: Number(of) }
	errors.push(`${path}: count is how many a normal set has, such as "10", "45 seconds" or "400 metres"`)
	return null
}

/** `weight kg`: a name and what it is in. */
const parseValues = (value: unknown): ExerciseValue[] =>
	list(value).map((said) => {
		const at = said.lastIndexOf(' ')
		return at < 0 ? { name: said, unit: '' } : { name: said.slice(0, at).trim().replace(/\s+/g, '-'), unit: said.slice(at + 1) }
	})

export interface Teaching {
	exercises: Exercise[]
	modules: Module[]
}

/** The two parts of a document, with every id made full: an exercise's by the goal, a skill's by the first tree. */
export function parseTeaching(raw: Record<string, unknown>, goal: string, treeId: string, trees: readonly DocTree[], errors: string[]): Teaching {
	const nodes = new Set(trees.flatMap((t) => t.nodes.map((n) => n.nodeId)))
	const own = new Set(trees.map((t) => t.treeId))
	/** A skill of this file's own trees has to be in them. One of another file is taken as written. */
	const skill = (value: string, path: string): string => {
		const id = qualify(treeId, slug(value))
		if (own.has(id.split('/')[0]!) && !nodes.has(id)) errors.push(`${path}: there is no skill "${value}" in the tree`)
		return id
	}

	const exercises: Exercise[] = []
	for (const [i, value] of (Array.isArray(raw.exercises) ? raw.exercises : []).entries()) {
		const path = `Exercise ${i + 1}`
		if (!isMap(value) || !text(value.id) || !text(value.skill) || !text(value.do)) {
			errors.push(`${path}: an exercise needs an id, a skill and what to do`)
			continue
		}
		const results = isMap(value.results) ? value.results : {}
		const minutes = value.minutes === undefined ? 1.5 : Number(value.minutes)
		if (!(minutes > 0)) errors.push(`${path}: minutes is a number above 0`)
		const nodeId = skill(text(value.skill), path)
		exercises.push({
			id: qualify(goal, slug(text(value.id))),
			name: text(value.name),
			skill: nodeId,
			uses: list(value.uses).map((id) => skill(id, path)),
			do: text(value.do),
			minutes,
			show: parseShow(value.show, path, errors),
			results: { missed: text(results.missed), got: text(results.got), clean: text(results.clean), effortless: text(results.effortless) },
			...more(parseCount(value.count, path, errors), parseValues(value.values), text(value.measure)),
		})
	}
	const known = new Set(exercises.map((e) => e.id))
	if (known.size < exercises.length) errors.push('Two exercises have the same id')

	const modules: Module[] = []
	for (const [i, value] of (Array.isArray(raw.modules) ? raw.modules : []).entries()) {
		const path = `Module ${i + 1}`
		if (!isMap(value) || !(text(value.id) || text(value.title))) {
			errors.push(`${path}: a module needs an id or a title`)
			continue
		}
		const routine: RoutineStep[] = []
		for (const [j, part] of (Array.isArray(value.routine) ? value.routine : []).entries()) {
			const at = `${path} › step ${j + 1}`
			const step = isMap(part) ? part : {}
			const minutes = Number(step.minutes)
			if (!(minutes >= 1)) errors.push(`${at}: a step needs its minutes`)
			if (text(step.exercise)) {
				const find = (asked: string): string => {
					const id = qualify(goal, slug(asked))
					// Without exercises of its own the file may name another's.
					if (known.size && id.startsWith(`${goal}/`) && !known.has(id)) errors.push(`${at}: there is no exercise "${asked}"`)
					return id
				}
				const plan = Array.isArray(step.plan) ? step.plan.map(text) : []
				for (const line of plan) if (!parseSetLine(line)) errors.push(`${at}: "${line}" isn't a set such as "10", "warmup 10", "max" or "5 weight=60"`)
				const turns = list(step.with).map(find)
				const rest = Number(step.rest) || 0
				routine.push({ exercise: find(text(step.exercise)), sets: plan.length || Math.max(1, Math.round(Number(step.sets) || 3)), minutes, ...(plan.length ? { plan } : {}), ...(turns.length ? { with: turns } : {}), ...(rest > 0 ? { rest } : {}) })
			} else if (Number(step.revise) >= 1) routine.push({ revise: Math.round(Number(step.revise)), minutes })
			else errors.push(`${at}: a step names an exercise, or how many skills to revise`)
		}
		modules.push({ id: qualify(goal, slug(text(value.id) || text(value.title))), title: text(value.title) || text(value.id), about: text(value.about), skills: list(value.skills).map((id) => skill(id, path)), routine })
	}
	return { exercises, modules }
}

/* --------------------------------------------------------------------------- into the vault, and out */

/**
 * Keeps a file's exercises and modules. New ones are the importing board's draft. Ones the vault has are
 * replaced where they are, and ones the file no longer lists go, since nothing else could remove them.
 */
export function keepTeaching({ exercises, modules }: Teaching, goal: string, board: string): { created: number; updated: number } {
	const count = { created: 0, updated: 0 }
	const keep = <T extends { id: string }>(store: { all(): readonly (T & Kept)[]; one(id: string): (T & Kept) | undefined; put(...r: (T & Kept)[]): void; remove(...ids: string[]): void }, next: readonly T[]) => {
		if (!next.length) return
		const listed = new Set(next.map((x) => x.id))
		store.remove(...store.all().filter((x) => x.id.startsWith(`${goal}/`) && !listed.has(x.id)).map((x) => x.id))
		store.put(
			...next.map((x, order) => {
				const had = store.one(x.id)
				count[had ? 'updated' : 'created']++
				return { ...x, order, draft: had ? had.draft : board }
			})
		)
	}
	keep<Exercise>(syllabusExercises, exercises)
	keep<Module>(syllabusModules, modules)
	return count
}

const draftsOf = (board: string) => ({ exercises: syllabusExercises.all().filter((e) => e.draft === board), modules: syllabusModules.all().filter((m) => m.draft === board) })
export const hasTeachingDraft = (board: string): boolean => Object.values(draftsOf(board)).some((d) => d.length > 0)

export function confirmTeaching(board: string): number {
	const { exercises, modules } = draftsOf(board)
	syllabusExercises.put(...exercises.map((e) => ({ ...e, draft: '' })))
	syllabusModules.put(...modules.map((m) => ({ ...m, draft: '' })))
	return exercises.length + modules.length
}

export function discardTeaching(board: string): number {
	const { exercises, modules } = draftsOf(board)
	syllabusExercises.remove(...exercises.map((e) => e.id))
	syllabusModules.remove(...modules.map((m) => m.id))
	return exercises.length + modules.length
}

/** A syllabus has gone from the vault, and what it taught with it. */
export function dropTeaching(goal: string): void {
	syllabusExercises.remove(...syllabusExercises.all().filter((e) => e.id.startsWith(`${goal}/`)).map((e) => e.id))
	syllabusModules.remove(...syllabusModules.all().filter((m) => m.id.startsWith(`${goal}/`)).map((m) => m.id))
}

const said = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== 0 && !(Array.isArray(v) && !v.length)))

/** An exercise and a module as a document writes them, ids in full. */
export const exerciseDoc = (e: Exercise): Record<string, unknown> => ({
	...said({ id: e.id, name: e.name, skill: e.skill, uses: e.uses, do: e.do, minutes: e.minutes, count: e.count ? `${e.count.of} ${e.count.unit}` : '', values: (e.values ?? []).map((v) => `${v.name} ${v.unit}`.trim()), measure: e.measure ?? '' }),
	...(e.show ? { show: said({ ...e.show, from: e.show.from ? clock(e.show.from) : '', to: e.show.to ? clock(e.show.to) : '' }) } : {}),
	...(Object.values(e.results).some(Boolean) ? { results: said(e.results) } : {}),
})
export const moduleDoc = (m: Module): Record<string, unknown> => said({ id: m.id, title: m.title, about: m.about, skills: m.skills, routine: m.routine })

/** The two parts of a goal's document. */
export function teachingDoc(goal: string): Record<string, unknown> {
	const mine = <T extends { id: string }>(all: T[]) => all.filter((x) => x.id.startsWith(`${goal}/`))
	const exercises = mine(getExercises()).map(exerciseDoc)
	const modules = mine(getModules()).map(moduleDoc)
	return { ...(exercises.length ? { exercises } : {}), ...(modules.length ? { modules } : {}) }
}
