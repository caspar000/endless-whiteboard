import type { JsonValue } from '@lifeboard/node-kit'
import { liveTreeDefs } from '@lifeboard/skill-tree'
import { nodesWaiting, skillNames } from './changeSyllabus'
import { getItems, getTracks, isItemDone, type ItemDef, type TrackDef } from './syllabus'
import { makerId } from './syllabusTrees'
import { exerciseDoc, moduleDoc, syllabusExercises, syllabusModules } from './teaching'

/** The vault's syllabi for the agent, needing no board: what there is, one syllabus whole, and what nothing uses any more. */

/** Given to an agent at once. */
const MOST = 200

const plain = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue
const goalOf = (id: string): string => id.split('/')[0]!

/** A list cut to what fits, with how many were left out. */
const cut = <T>(name: string, all: readonly T[]): Record<string, unknown> => (all.length ? { [name]: all.slice(0, MOST), ...(all.length > MOST ? { [`${name}NotShown`]: all.length - MOST } : {}) } : {})

const allTracks = (): TrackDef[] => Object.values(getTracks()).sort((a, b) => (a.name || a.trackId).localeCompare(b.name || b.trackId))

const brief = (track: TrackDef): Record<string, unknown> => ({
	id: track.trackId,
	name: track.name,
	goal: track.goal,
	state: track.state,
	entries: track.order.length,
	done: track.order.filter((id) => isItemDone(id)).length,
	trees: liveTreeDefs().filter((t) => t.madeFrom.includes(makerId(track.trackId))).map((t) => t.treeId),
	...(track.draft ? { draft: 'Waits for Confirm on the board it was imported to' } : {}),
})

/**
 * What a rebuild leaves behind: entries no syllabus lists, tags, exercises and modules for skills that are
 * gone, and nodes that wait for an entry that is.
 */
export function leftovers(): Record<string, unknown> {
	const items = getItems()
	const skills = skillNames()
	const listed = new Set(Object.values(getTracks()).flatMap((t) => t.order))
	const missing = (ids: readonly string[]): string[] => [...new Set(ids)].filter((id) => !skills.has(id))
	const tagged = Object.values(items).flatMap((i) => (missing(i.tags).length ? [{ id: i.itemId, title: i.title, missing: missing(i.tags) }] : []))
	return {
		...cut('entriesInNoSyllabus', Object.values(items).filter((i) => (i.parent ? !items[i.parent] : !listed.has(i.itemId))).map((i) => ({ id: i.itemId, title: i.title, works: i.children.length }))),
		...cut('entriesTaggedToMissingSkills', tagged),
		...cut('exercisesOfMissingSkills', syllabusExercises.all().filter((e) => !skills.has(e.skill)).map((e) => ({ id: e.id, name: e.name, skill: e.skill }))),
		...cut('modulesWithMissingSkills', syllabusModules.all().flatMap((m) => (missing(m.skills).length ? [{ id: m.id, title: m.title, missing: missing(m.skills) }] : []))),
		...cut('nodesWaitingForMissingEntries', nodesWaiting().filter((n) => !items[n.itemId])),
	}
}

/** Every syllabus in a line, which goals have exercises and modules, and the leftovers. */
export function readSyllabi(): JsonValue {
	const goals = [...new Set([...syllabusExercises.all(), ...syllabusModules.all()].map((x) => goalOf(x.id)))].sort()
	const of = (all: readonly { id: string }[], goal: string) => all.filter((x) => goalOf(x.id) === goal).length
	return plain({
		syllabi: allTracks().map(brief),
		teaching: goals.map((goal) => ({ goal, exercises: of(syllabusExercises.all(), goal), modules: of(syllabusModules.all(), goal) })),
		leftovers: leftovers(),
	})
}

/** One syllabus by name or id, or everything under a goal's id: entries with their works, exercises and modules. */
export function readSyllabus(asked: string, find = ''): JsonValue | null {
	const want = asked.trim()
	const byName = allTracks().filter((t) => t.trackId === want || t.name.toLowerCase() === want.toLowerCase())
	const tracks = byName.length ? byName : allTracks().filter((t) => goalOf(t.trackId) === want)
	const goals = new Set(tracks.length ? tracks.map((t) => goalOf(t.trackId)) : [want])
	const words = find.toLowerCase().split(/\s+/).filter(Boolean)
	const match = (...said: string[]): boolean => words.every((w) => said.join(' ').toLowerCase().includes(w))
	const exercises = syllabusExercises.all().filter((e) => goals.has(goalOf(e.id)))
	const modules = syllabusModules.all().filter((m) => goals.has(goalOf(m.id)))
	if (!tracks.length && !exercises.length && !modules.length) return null
	const items = getItems()
	const outline = (id: string, depth = 0): Record<string, unknown>[] => {
		const item: ItemDef | undefined = items[id]
		if (!item || depth > 16) return []
		const works = item.children.flatMap((c) => outline(c, depth + 1))
		const { kind, medium, tags } = item
		const own = { id, title: item.title, ...(item.parent ? { in: item.parent } : {}), kind, medium, tags, done: isItemDone(id) }
		return [...(match(id, item.title, ...tags) ? [own] : []), ...works]
	}
	const inOrder = <T extends { order: number }>(all: readonly T[]) => [...all].sort((a, b) => a.order - b.order)
	return plain({
		syllabi: tracks.map((t) => ({ ...brief(t), ...cut('items', t.order.flatMap((id) => outline(id))) })),
		...cut('exercises', inOrder(exercises).filter((e) => match(e.id, e.name, e.skill, e.do)).map(exerciseDoc)),
		...cut('modules', inOrder(modules).filter((m) => match(m.id, m.title, ...m.skills)).map(moduleDoc)),
	})
}
