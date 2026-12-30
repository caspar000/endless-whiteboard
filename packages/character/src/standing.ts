import { computed } from '@lifeboard/canvas'
import { daysBetween, howFar, practiceLog, today, type Day, type HowFar } from '@lifeboard/practice'
import { allExercises, type Exercise } from '@lifeboard/skill-tree'
import { missingFor, pointsFor, REPS_OF, type Measure, type Need, type Person } from './measures'
import { average, blend, faded, pointsOfRank } from './model'
import { attributes, currentView, measure, resultStore, settings, type Attribute, type Link, type Result, type View } from './store'

/** Where you stand, worked out from the results, the log and the trees each time any of them changes. */

/** A result with what it is worth. `logged` is one read from a set in Practice, which is corrected there. */
export interface Scored extends Omit<Result, 'by'> {
	by?: Result['by']
	logged: boolean
	/** On its day, and today after fading. Null without a table, or while something about you is missing. */
	was: number | null
	now: number | null
}

/** Seconds, kilograms and metres in one of the units a set's values can be written in. */
const IN: Readonly<Record<string, number>> = { min: 60, mins: 60, minutes: 60, h: 3600, hours: 3600, lb: 0.45359237, lbs: 0.45359237, km: 1000 }

/** What a set shows as a result, if anything: a lift by its weight and reps, a run by its time. */
function fromSet(exercise: Exercise, did: number, values: Readonly<Record<string, number>>): { measure: string; value: number; reps?: number } | null {
	const id = exercise.measure ?? ''
	const spec = exercise.values ?? []
	const unitOf = (name: string) => spec.find((v) => v.name === name)?.unit.toLowerCase() ?? ''
	const read = (name: string) => values[name]! * (IN[unitOf(name)] ?? 1)
	const weight = Object.keys(values).find((name) => /weight|load/i.test(name))
	const reps = exercise.count?.unit === 'reps' ? did : 0
	// Without a weight on you, it is how many that says something.
	if (REPS_OF[id] && !(weight && read(weight) > 0)) return reps ? { measure: REPS_OF[id], value: reps } : null
	const to = measure(id)
	if (!to) return null
	if (to.reps) return weight && reps ? { measure: id, value: read(weight), reps } : null
	if (to.unit === 'reps') return reps ? { measure: id, value: reps } : null
	const name = Object.keys(values).find((n) => (to.written === 'time' ? /time/i.test(n) : n !== weight))
	return name ? { measure: id, value: read(name) } : to.written === 'time' && exercise.count?.unit === 'seconds' && did ? { measure: id, value: did } : null
}

/** The results in the practice log, the best of a day for each measure. */
const logged = computed('lifeboard:character-logged', () => {
	const exercises = new Map(allExercises().filter((e) => e.measure).map((e) => [e.id, e]))
	const out = new Map<string, Result>()
	if (!exercises.size) return []
	for (const entry of practiceLog.all()) {
		entry.items.forEach((item, i) => {
			const exercise = exercises.get(item.exercise ?? '')
			if (!exercise || item.kind !== 'set' || item.warmup || item.grade === 'missed') return
			const found = fromSet(exercise, item.count?.did ?? 0, item.values ?? {})
			const to = found && measure(found.measure)
			if (!found || !to || found.value < to.least || found.value > to.most) return
			const result: Result = { id: `${entry.id}/${i}`, day: entry.day, at: entry.at, label: '', note: '', ...found }
			const key = `${entry.day} ${found.measure}`
			const before = out.get(key)
			if (!before || worth(to, result) > worth(to, before)) out.set(key, result)
		})
	}
	return [...out.values()]
})
/** For telling two results of one measure apart, whoever made them. */
const worth = (to: Measure, r: Result): number => (to.reps ? r.value * (1 + Math.min(12, r.reps ?? 1) / 30) : to.lower ? -r.value : r.value)

const byDay = (a: Result, b: Result): number => a.day.localeCompare(b.day) || a.at - b.at

/** You, on a day: the weight and fat last measured by then, or without any the first after it. */
export function personOn(day: Day): Person {
	const { sex, born, height } = settings()
	const at = (id: string): number | undefined => {
		const all = resultStore.all().filter((r) => r.measure === id).sort(byDay)
		return (all.filter((r) => r.day <= day).at(-1) ?? all[0])?.value
	}
	return { sex: sex || undefined, age: born ? daysBetween(born, day) / 365.25 : undefined, height: height || undefined, weight: at('body-weight'), fat: at('body-fat') }
}

const scored = computed('lifeboard:character-scored', () => {
	const out = new Map<string, Scored[]>()
	const add = (r: Result, isLogged: boolean) => {
		const to = measure(r.measure)
		if (!to) return
		const was = pointsFor(to, r, personOn(r.day))
		// A language is a level you have, not something you did on a day.
		const now = was === null || to.named ? was : faded(was, daysBetween(r.day, today()))
		out.set(r.measure, [...(out.get(r.measure) ?? []), { ...r, logged: isLogged, was, now }])
	}
	for (const r of resultStore.all()) add(r, false)
	for (const r of logged.get()) add(r, true)
	for (const all of out.values()) all.sort(byDay)
	return out
})

/** The results of a measure, oldest first. Those from the log only for an attribute that takes them. */
export const resultsOf = (measureId: string, withLog = true): Scored[] => (scored.get().get(measureId) ?? []).filter((r) => withLog || !r.logged)

const pointsOf = (r: Scored): number | null => (settings().bestEver ? r.was : r.now)

/** The result of a measure that counts: the newest of one that says how you are now, or the best. */
function counting(to: Measure, results: readonly Scored[]): Scored | undefined {
	const all = results.filter((r) => r.was !== null)
	return to.latest && !settings().bestEver ? all.at(-1) : all.reduce<Scored | undefined>((best, r) => (!best || pointsOf(r)! > pointsOf(best)! ? r : best), undefined)
}

/** One tree or area an attribute is fed by. */
export interface Fed extends Link {
	far: HowFar | null
	/** What it is worth, or null while nothing of it is practised. */
	points: number | null
}

export interface Standing {
	points: number | null
	/** From a tree or your own word for it, at least in part. */
	estimate: boolean
	/** The result that set it. */
	best: Scored | null
	/** What was counted besides, for languages. */
	also: readonly Scored[]
	links: readonly Fed[]
	/** Each part, for one made of parts. */
	parts: readonly { id: string; name: string; standing: Standing }[]
	/** What has to be known of you before the results it has can count. */
	needs: readonly Need[]
}

const fedBy = (link: Link): Fed => {
	const far = howFar(link.node)
	return { ...link, far, points: far?.begun ? pointsOfRank(far.rank, far.within) : null }
}

const NEEDS: readonly Need[] = ['sex', 'height', 'weight']

function standBy(measureIds: readonly string[], links: readonly Fed[], withLog: boolean): Standing {
	const missing = new Set<Need>()
	const all = measureIds.flatMap((id) => {
		const to = measure(id)
		if (!to) return []
		const results = resultsOf(id, withLog)
		for (const r of results) if (to.z) for (const need of missingFor(to, personOn(r.day))) missing.add(need)
		const groups = to.named ? [...new Set(results.map((r) => r.label.toLowerCase()))].map((label) => results.filter((r) => r.label.toLowerCase() === label)) : [results]
		return groups.flatMap((group) => {
			const r = counting(to, group)
			return r ? [{ to, r, points: pointsOf(r)! }] : []
		})
	})
	all.sort((a, b) => b.points - a.points)
	const needs = NEEDS.filter((n) => missing.has(n))
	const [best, ...others] = all
	if (best) {
		// Languages add to each other. Any other measure is one way of several to show the same thing.
		const also = best.to.named ? others.filter((o) => o.to.named) : []
		return { points: blend([best.points, ...also.map((o) => o.points)]), estimate: !!best.to.estimate, best: best.r, also: also.map((o) => o.r), links, parts: [], needs }
	}
	const known = (small: boolean) => links.flatMap((l) => (l.small === small && l.points !== null ? [l.points] : []))
	return { points: blend(known(false), known(true)), estimate: true, best: null, also: [], links, parts: [], needs }
}

/** An attribute's standing. A tree for the whole of one made of parts stands in for each part that has nothing of its own. */
function standOf({ measures, parts, links, log }: Attribute): Standing {
	const fed = links.map(fedBy)
	if (!parts.length) return standBy(measures, fed, log)
	const each = parts.map((part) => {
		const own = standBy(part.measures, fed.filter((l) => l.part === part.id), log)
		return { id: part.id, name: part.name, standing: own.points === null ? { ...standBy([], fed.filter((l) => l.part === part.id || !l.part), log), needs: own.needs } : own }
	})
	const known = each.filter((p) => p.standing.points !== null)
	const needs = NEEDS.filter((n) => each.some((p) => p.standing.needs.includes(n)))
	return { points: average(known.map((p) => p.standing.points!)), estimate: known.some((p) => p.standing.estimate), best: null, also: [], links: fed, parts: each, needs }
}

const standings = computed('lifeboard:character-standings', () => new Map(attributes().map((a) => [a.id, standOf(a)])))
const NONE: Standing = { points: null, estimate: true, best: null, also: [], links: [], parts: [], needs: [] }

export const standing = (id: string): Standing => standings.get().get(id) ?? NONE

/** An attribute's score as it counts in an average. */
export const scoreOf = (id: string): number | null => standing(id).points ?? (settings().zero ? 0 : null)
/** A group's: the plain average of its attributes. */
export const groupScore = (ids: readonly string[]): number | null => average(ids.flatMap((id) => scoreOf(id) ?? []))

/** What is asked of you for the results you have to count, in the attributes of a view. */
export const needsIn = (view: View = currentView()): Need[] => NEEDS.filter((n) => view.groups.some((g) => g.attributes.some((id) => standing(id).needs.includes(n))))
