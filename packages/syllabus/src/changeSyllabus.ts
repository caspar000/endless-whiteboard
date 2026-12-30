import { getTreeDefs, isMap, list, liveTreeDefs, parseRequirements, text, treeGraph } from '@lifeboard/skill-tree'
import { parse as parseYaml } from 'yaml'
import { getItems, getTracks, isItemDone, putItems, putTracks, removeItems, type ItemDef, type TrackDef } from './syllabus'
import { deleteSyllabus, makerId } from './syllabusTrees'
import { parseItem, type DocItem } from './syllabusYaml'
import { exerciseDoc, moduleDoc, parseTeaching, syllabusExercises, syllabusModules, type KeptExercise, type KeptModule } from './teaching'
import { getTreePlans } from './treePlans'

/**
 * A change to the syllabi written down, so it can be read before it is made: what to add, change and take
 * out of the vault's syllabi, entries, exercises and modules. An agent proposes these
 * (`skill.syllabus.change`). An import only ever adds and updates, so this is what clears up after a tree
 * is rebuilt.
 *
 * ```yaml
 * add:
 *   entries: [{ in: cards/books, id: cards/royal-road, title: Royal Road, medium: book }]
 * change:
 *   syllabi: [{ id: cards/books, name: Books, order: [cards/royal-road] }]
 *   exercises: [{ id: cards/ten-passes, do: "Ten, looking away" }]
 * remove:
 *   entries: [cards/old-book]
 *   modules: [cards/week-one]
 * ```
 *
 * Ids are written in full, as `skill.syllabus.read` gives them.
 */
export interface SyllabusPlan {
	/** Each change in a line, for the person who says yes or no. */
	lines: string[]
	apply(): void
}

const PARTS = ['syllabi', 'entries', 'exercises', 'modules'] as const
type Part = (typeof PARTS)[number]
const STATES = ['active', 'paused', 'notStarted']
const ENTRY_FIELDS = ['title', 'kind', 'medium', 'cover', 'url', 'tracks', 'tags', 'core', 'childRule'] as const
const SHOWN = 10

const some = (names: readonly string[]): string => `${names.slice(0, SHOWN).join(', ')}${names.length > SHOWN ? ` and ${names.length - SHOWN} more` : ''}`
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const goalOf = (id: string): string => id.split('/')[0]!

const fromDoc = (d: DocItem, parent: string): ItemDef => ({ ...d, parent, children: d.children.map((c) => c.itemId), done: false, doneAt: '', draft: '' })
const flat = (d: DocItem, parent = ''): ItemDef[] => [fromDoc(d, parent), ...d.children.flatMap((c) => flat(c, d.itemId))]

/** The name of every skill an entry can teach or an exercise can train: the trees', and those of a file's tree nobody has made yet. */
export function skillNames(): Map<string, string> {
	const trees = getTreeDefs()
	const waiting = Object.values(getTreePlans()).filter((p) => !trees[p.treeId]).flatMap((p) => p.tree.nodes)
	return new Map([...waiting.map((n) => [n.nodeId, n.name] as const), ...[...treeGraph(trees).nodes].map(([id, n]) => [id, n.def.name] as const)])
}

/** The nodes that wait for an item (`item:` or `done:`), with the item each waits for. */
export function nodesWaiting(): { treeId: string; name: string; itemId: string }[] {
	return liveTreeDefs().flatMap((tree) =>
		tree.nodes.flatMap((n) => {
			const parsed = parseRequirements(n.requires)
			return (parsed.ok ? parsed.conditions : []).flatMap((c) => (c.key === 'item' || c.key === 'done' ? [{ treeId: tree.treeId, name: n.name, itemId: c.value as string }] : []))
		})
	)
}

export function planSyllabusChange(source: string): SyllabusPlan | { errors: string[] } {
	let raw: unknown
	try {
		raw = parseYaml(source)
	} catch (error) {
		return { errors: [`Not valid YAML: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`] }
	}
	if (!isMap(raw)) return { errors: ['Expected add, change and remove.'] }
	const errors: string[] = []
	const lines: string[] = []
	for (const [key, value] of Object.entries(raw)) {
		if (!['add', 'change', 'remove'].includes(key)) errors.push(`"${key}" is not add, change or remove`)
		else if (!isMap(value)) errors.push(`${key} holds lists of ${PARTS.join(', ')}`)
		else for (const [part, listed] of Object.entries(value)) {
			if (key === 'remove' && part === 'keep') continue
			if (!PARTS.includes(part as Part)) errors.push(`${key}: "${part}" is not one of ${PARTS.join(', ')}`)
			else if (!Array.isArray(listed)) errors.push(`${key} ${part} is a list`)
		}
	}
	if (errors.length) return { errors }

	const said = (which: 'add' | 'change' | 'remove', part: Part): unknown[] => {
		const group = (raw as Record<string, unknown>)[which]
		const listed = isMap(group) ? group[part] : undefined
		return Array.isArray(listed) ? listed : []
	}
	/** The maps of one list, each with its id: a full one, there already for `change` and not for `add`. */
	const entriesOf = (which: 'add' | 'change', part: Part, has: (id: string) => boolean): { id: string; said: Record<string, unknown>; at: string }[] =>
		said(which, part).flatMap((entry, i) => {
			const id = isMap(entry) ? text(entry.id) : ''
			const at = `${which} ${part} ${i + 1}`
			if (!isMap(entry) || !id) errors.push(`${at}: needs an id`)
			else if (which === 'add' && !/^[a-z0-9-]+(\/[a-z0-9-]+)+$/.test(id)) errors.push(`${at}: write the id in full, in lower case, such as cards/${id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
			else if (which === 'add' && has(id)) errors.push(`${id} is there already: put it under change`)
			else if (which === 'change' && !has(id)) errors.push(`There is no ${id} among the ${part}`)
			else return [{ id, said: entry, at }]
			return []
		})
	const removed = (part: Part, has: (id: string) => boolean): Set<string> => {
		const ids = new Set(said('remove', part).map(text))
		for (const id of ids) if (!has(id)) errors.push(`There is no ${id || 'entry without an id'} among the ${part}`)
		return ids
	}

	const hadItems = getItems()
	const hadTracks = getTracks()
	const items = new Map(Object.entries(hadItems))
	const tracks = new Map(Object.entries(hadTracks))
	const skills = skillNames()
	const nodeName = (id: string): string => skills.get(id) ?? id
	const checkNodes = (ids: readonly string[], at: string): void => {
		for (const id of ids) if (!skills.has(id)) errors.push(`${at}: there is no skill ${id}`)
	}
	const trackName = (t: TrackDef): string => t.name || t.trackId

	/* ---- syllabi and entries, on a copy */

	for (const { id, said: s } of entriesOf('add', 'syllabi', (x) => tracks.has(x))) {
		tracks.set(id, { trackId: id, name: text(s.name) || id, goal: text(s.goal), state: 'active', order: [], defaultTags: [], draft: '' })
		lines.push(`Add the syllabus ${text(s.name) || id}`)
	}

	/** Puts an item where `in` says: on these syllabi and no other, or under one entry as its work. */
	const place = (id: string, where: unknown, at: string): void => {
		const places = list(where)
		const parent = places.length === 1 && !tracks.has(places[0]!) ? items.get(places[0]!) : undefined
		if (!parent && (!places.length || places.some((p) => !tracks.has(p)))) return void errors.push(`${at}: in names a syllabus, several, or one entry`)
		for (let up = parent; up; up = items.get(up.parent)) if (up.itemId === id) return void errors.push(`${at}: an entry can't be a work of itself`)
		const item = items.get(id)!
		const before = item.parent ? items.get(item.parent) : undefined
		if (before && before !== parent) items.set(before.itemId, { ...before, children: before.children.filter((c) => c !== id) })
		items.set(id, { ...item, parent: parent?.itemId ?? '' })
		if (parent && !parent.children.includes(id)) items.set(parent.itemId, { ...parent, children: [...parent.children, id] })
		for (const track of tracks.values()) {
			const listed = track.order.includes(id)
			const wanted = !parent && places.includes(track.trackId)
			if (listed !== wanted) tracks.set(track.trackId, { ...track, order: wanted ? [...track.order, id] : track.order.filter((x) => x !== id) })
		}
	}
	const whereSaid = (where: unknown): string => list(where).map((p) => (tracks.has(p) ? trackName(tracks.get(p)!) : (items.get(p)?.title ?? p))).join(' and ')

	for (const { id, said: s, at } of entriesOf('add', 'entries', (x) => items.has(x))) {
		const doc = parseItem(s, goalOf(id), at, (t) => t, errors)
		if (!doc) continue
		const made = flat(doc)
		const taken = made.find((i) => items.has(i.itemId))
		if (taken) {
			errors.push(`${taken.itemId} is there already: put it under change`)
			continue
		}
		for (const item of made) {
			checkNodes(item.tags, at)
			items.set(item.itemId, item)
		}
		place(id, s.in, at)
		lines.push(`Add ${doc.title} to ${whereSaid(s.in)}${made.length > 1 ? `, with ${many(made.length - 1, 'work')}` : ''}`)
	}

	for (const { id, said: s, at } of entriesOf('change', 'entries', (x) => items.has(x))) {
		const unknown = Object.keys(s).filter((k) => k !== 'id' && k !== 'in' && !ENTRY_FIELDS.some((f) => f === k))
		if (unknown.length) errors.push(`${at}: an entry has no ${unknown.join(', ')}. Works are entries of their own`)
		const old = items.get(id)!
		const doc = parseItem({ title: old.title, ...s }, goalOf(id), at, (t) => t, errors)
		if (!doc) continue
		const next: ItemDef = { ...old, ...Object.fromEntries(ENTRY_FIELDS.filter((f) => f in s).map((f) => [f, doc[f]])) }
		if ('tags' in s) checkNodes(next.tags, at)
		items.set(id, next)
		if (old.title !== next.title) lines.push(`Rename ${old.title} to ${next.title}`)
		if (!same(old.tags, next.tags)) lines.push(`${next.title} teaches ${some(next.tags.map(nodeName)) || 'nothing'}`)
		const other = ENTRY_FIELDS.filter((f) => f !== 'title' && f !== 'tags' && !same(old[f], next[f]))
		if (other.length) lines.push(`${next.title}: ${other.map((f) => `${f === 'childRule' ? 'done when' : f} ${String(next[f]) || 'none'}`).join(', ')}`)
		if ('in' in s) {
			place(id, s.in, at)
			lines.push(`Move ${next.title} to ${whereSaid(s.in)}`)
		}
	}

	for (const { id, said: s, at } of entriesOf('change', 'syllabi', (x) => tracks.has(x))) {
		const old = tracks.get(id)!
		const next = { ...old, ...('name' in s ? { name: text(s.name) } : {}), ...('goal' in s ? { goal: text(s.goal) } : {}), ...('state' in s ? { state: text(s.state) } : {}) }
		if (!next.name) errors.push(`${at}: a syllabus needs a name`)
		if (!STATES.includes(next.state)) errors.push(`${at}: state is one of ${STATES.join(', ')}`)
		if ('order' in s) {
			const first = [...new Set(list(s.order))]
			const strange = first.filter((x) => !old.order.includes(x))
			if (strange.length) errors.push(`${at}: ${some(strange)} ${strange.length === 1 ? 'is' : 'are'} not in ${trackName(old)}`)
			next.order = [...first, ...old.order.filter((x) => !first.includes(x))]
		}
		tracks.set(id, next)
		if (old.name !== next.name) lines.push(`Rename the syllabus ${trackName(old)} to ${next.name}`)
		if (old.goal !== next.goal) lines.push(`${trackName(next)} is for ${next.goal || 'no goal'}`)
		if (old.state !== next.state) lines.push(`${trackName(next)} is ${next.state === 'notStarted' ? 'not started' : next.state}`)
		if (!same(old.order, next.order)) lines.push(`Put the entries of ${trackName(next)} in another order`)
	}

	/* ---- what goes */

	const removeGroup = isMap(raw.remove) ? raw.remove : {}
	const keep = removeGroup.keep === true
	const goneTracks = removed('syllabi', (x) => tracks.has(x))
	const goneEntries = removed('entries', (x) => items.has(x))
	const keptTracks = [...tracks.values()].filter((t) => !goneTracks.has(t.trackId))
	const listedElsewhere = new Set(keptTracks.flatMap((t) => t.order))
	const gone = new Set<string>()
	/** Takes an item and its works, and says how many of them went and were ticked. */
	const take = (id: string): { all: number; ticked: number } => {
		const count = { all: 0, ticked: 0 }
		const walk = (x: string): void => {
			const item = items.get(x)
			if (!item || gone.has(x)) return
			gone.add(x)
			count.all++
			if (!item.children.length && isItemDone(x)) count.ticked++
			item.children.forEach(walk)
		}
		walk(id)
		return count
	}
	const ticks = (n: number): string => (n ? `, ${n} of them ticked` : '')
	const goals = new Set<string>()
	const goingTrees = keep || !goneTracks.size ? [] : liveTreeDefs().filter((t) => t.madeFrom.length > 0 && t.madeFrom.every((m) => [...goneTracks].some((id) => makerId(id) === m)))
	for (const id of goneTracks) {
		const track = tracks.get(id)
		if (!track) continue
		const counts = track.order.filter((x) => !listedElsewhere.has(x)).map(take)
		const [entries, all, ticked] = [counts.filter((c) => c.all).length, counts.reduce((n, c) => n + c.all, 0), counts.reduce((n, c) => n + c.ticked, 0)]
		const stay = track.order.filter((x) => listedElsewhere.has(x)).length
		lines.push(`Delete the syllabus ${trackName(track)}${entries ? ` with its ${many(entries, 'entry', 'entries')}${all > entries ? ` and ${many(all - entries, 'work')}` : ''}${ticks(ticked)}` : ''}${stay ? `. ${many(stay, 'entry', 'entries')} other syllabi list ${stay === 1 ? 'stays' : 'stay'}` : ''}`)
		if (!keep && !keptTracks.some((t) => t.trackId.startsWith(`${goalOf(id)}/`))) goals.add(goalOf(id))
	}
	for (const tree of goingTrees) lines.push(`Delete the skill tree ${tree.name || tree.treeId}, made from it, with its ${many(tree.nodes.length, 'node')}`)
	for (const id of goneEntries) {
		if (gone.has(id) || !items.has(id)) continue
		const { all, ticked } = take(id)
		lines.push(`Delete ${items.get(id)!.title || id}${all > 1 ? ` with its ${many(all - 1, 'work')}` : ''}${ticks(ticked)}`)
	}
	// A node that waits for something gone could never be unlocked again.
	const goingIds = new Set(goingTrees.map((t) => t.treeId))
	const stuck = nodesWaiting().filter((n) => gone.has(n.itemId) && !goingIds.has(n.treeId))
	if (stuck.length) errors.push(`${some(stuck.map((n) => `${n.name} (${n.treeId}) waits for ${n.itemId}`))}: change what they require first, with skill.tree.change`)

	/* ---- exercises and modules */

	const exercises = new Map(syllabusExercises.all().map((e) => [e.id, e]))
	const modules = new Map(syllabusModules.all().map((m) => [m.id, m]))
	const goneExercises = removed('exercises', (x) => exercises.has(x))
	const goneModules = removed('modules', (x) => modules.has(x))
	// What a syllabus taught goes with it, said in one line.
	const taught = <T extends { id: string }>(all: Iterable<T>, listed: Set<string>): string[] => [...all].map((x) => x.id).filter((id) => goals.has(goalOf(id)) && !listed.has(id))
	const withIt = { exercises: taught(exercises.values(), goneExercises), modules: taught(modules.values(), goneModules) }
	if (withIt.exercises.length + withIt.modules.length) lines.push(`Delete the ${many(withIt.exercises.length, 'exercise')} and ${many(withIt.modules.length, 'module')} that came with ${some([...goals])}`)
	const goes = (id: string): boolean => goals.has(goalOf(id))

	const putExercises: KeptExercise[] = []
	const putModules: KeptModule[] = []
	const last = (all: Iterable<{ order: number }>): number => Math.max(-1, ...[...all].map((x) => x.order))
	for (const which of ['add', 'change'] as const) {
		for (const { id, said: s, at } of entriesOf(which, 'exercises', (x) => exercises.has(x))) {
			const old = exercises.get(id)
			const doc = old ? exerciseDoc(old) : {}
			const results = { ...(isMap(doc.results) ? doc.results : {}), ...(isMap(s.results) ? s.results : {}) }
			const problems: string[] = []
			const [read] = parseTeaching({ exercises: [{ ...doc, ...s, results }] }, goalOf(id), goalOf(id), [], problems).exercises
			errors.push(...problems.map((p) => p.replace(/^Exercise 1/, at)))
			if (!read) continue
			checkNodes([read.skill, ...read.uses], at)
			const next: KeptExercise = { ...read, order: old?.order ?? last(exercises.values()) + 1, draft: old?.draft ?? '' }
			if (old && same(exerciseDoc(old), exerciseDoc(next))) continue
			exercises.set(id, next)
			putExercises.push(next)
			lines.push(`${old ? 'Change' : 'Add'} the exercise ${next.name || id} of ${nodeName(next.skill)}${old && old.do === next.do ? '' : `: ${next.do}`}${old && same(old.count, next.count) ? '' : next.count ? `, counted, ${next.count.of} ${next.count.unit} a set` : old ? ', judged as a whole' : ''}`)
		}
	}
	for (const which of ['add', 'change'] as const) {
		for (const { id, said: s, at } of entriesOf(which, 'modules', (x) => modules.has(x))) {
			const old = modules.get(id)
			const problems: string[] = []
			const [read] = parseTeaching({ modules: [{ ...(old ? moduleDoc(old) : {}), ...s }] }, goalOf(id), goalOf(id), [], problems).modules
			errors.push(...problems.map((p) => p.replace(/^Module 1/, at)))
			if (!read) continue
			checkNodes(read.skills, at)
			for (const step of read.routine) for (const asked of 'exercise' in step ? [step.exercise, ...(step.with ?? [])] : []) if (!exercises.has(asked)) errors.push(`${at}: there is no exercise ${asked}`)
			const next: KeptModule = { ...read, order: old?.order ?? last(modules.values()) + 1, draft: old?.draft ?? '' }
			if (old && same(moduleDoc(old), moduleDoc(next))) continue
			modules.set(id, next)
			putModules.push(next)
			lines.push(`${old ? 'Change' : 'Add'} the module ${next.title}: ${some(next.skills.map(nodeName)) || 'no skills'}`)
		}
	}
	for (const m of modules.values()) {
		const missing = goneModules.has(m.id) || goes(m.id) ? [] : m.routine.flatMap((s) => ('exercise' in s && (goneExercises.has(s.exercise) || goes(s.exercise)) ? [s.exercise] : []))
		if (missing.length) errors.push(`The module ${m.id} uses ${some(missing)}: change its routine too, or remove it`)
	}
	for (const id of goneExercises) if (exercises.has(id)) lines.push(`Delete the exercise ${exercises.get(id)!.name || id} of ${nodeName(exercises.get(id)!.skill)}`)
	for (const id of goneModules) if (modules.has(id)) lines.push(`Delete the module ${modules.get(id)!.title || id}`)

	if (errors.length) return { errors }
	if (!lines.length) return { errors: ['Nothing would change.'] }
	return {
		lines,
		apply() {
			putItems([...items.values()].filter((i) => i !== hadItems[i.itemId]))
			putTracks([...tracks.values()].filter((t) => t !== hadTracks[t.trackId]))
			syllabusExercises.put(...putExercises)
			syllabusModules.put(...putModules)
			for (const id of goneTracks) deleteSyllabus(id, keep)
			removeItems([...gone])
			syllabusExercises.remove(...goneExercises)
			syllabusModules.remove(...goneModules)
		},
	}
}
