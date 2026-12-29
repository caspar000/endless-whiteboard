import { pageOf, type JsonValue } from '@lifeboard/node-kit'
import { liveTreeDefs } from '@lifeboard/skill-tree'
import { nodesWaiting, skillNames } from './changeSyllabus'
import { getItems, getTracks, isItemDone, type ItemDef, type TrackDef } from './syllabus'
import { makerId } from './syllabusTrees'
import { exerciseDoc, moduleDoc, syllabusExercises, syllabusModules } from './teaching'
import { skillLine, videoKey, videoNotes } from './videoNotes'

/** The vault's syllabi for the agent, needing no board: what there is, one syllabus whole, and what nothing uses any more. */

/** Of each kind of leftover, given to an agent at once. */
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

/** What a name or an id stands for: that syllabus, or everything under a goal's id. */
function asked(syllabus: string) {
	const want = syllabus.trim()
	const byName = allTracks().filter((t) => t.trackId === want || t.name.toLowerCase() === want.toLowerCase())
	const tracks = byName.length ? byName : allTracks().filter((t) => goalOf(t.trackId) === want)
	const goals = new Set(tracks.length ? tracks.map((t) => goalOf(t.trackId)) : [want])
	const inOrder = <T extends { id: string; order: number }>(all: readonly T[]) => all.filter((x) => goals.has(goalOf(x.id))).sort((a, b) => a.order - b.order)
	const [exercises, modules] = [inOrder(syllabusExercises.all()), inOrder(syllabusModules.all())]
	return tracks.length || exercises.length || modules.length ? { tracks, exercises, modules } : null
}

const matcher = (find: string) => {
	const words = find.toLowerCase().split(/\s+/).filter(Boolean)
	return (...said: string[]): boolean => words.every((w) => said.join(' ').toLowerCase().includes(w))
}

/** An entry with its works after it. */
function outline(id: string, depth = 0): ItemDef[] {
	const item = getItems()[id]
	return item && depth <= 16 ? [item, ...item.children.flatMap((c) => outline(c, depth + 1))] : []
}

/** The skills it teaches: its own, or else those of the entry it is a work of. */
function taught(item: ItemDef): readonly string[] {
	let at: ItemDef | undefined = item
	for (let up = 0; at && !at.tags.length && up <= 16; up++) at = getItems()[at.parent]
	return at?.tags ?? []
}

/** One syllabus by name or id, or everything under a goal's id: entries with their works, exercises and modules, a part at a time. */
export function readSyllabus(syllabus: string, find = '', from = 0): JsonValue | null {
	const all = asked(syllabus)
	if (!all) return null
	const match = matcher(find)
	const rows = [
		...all.tracks.flatMap((t) =>
			t.order.flatMap((id) => outline(id)).filter((i) => match(i.itemId, i.title, ...i.tags)).map(({ itemId, title, parent, kind, medium, tags, url }) => ({
				part: t.trackId,
				row: { id: itemId, title, ...(parent ? { in: parent } : {}), kind, medium, tags, ...(url ? { url } : {}), done: isItemDone(itemId) } as object,
			}))
		),
		...all.exercises.filter((e) => match(e.id, e.name, e.skill, e.do)).map((e) => ({ part: 'exercises', row: exerciseDoc(e) as object })),
		...all.modules.filter((m) => match(m.id, m.title, ...m.skills)).map((m) => ({ part: 'modules', row: moduleDoc(m) as object })),
	]
	const { shown, next } = pageOf(rows, from)
	const under = (name: string, part: string) => {
		const own = shown.filter((r) => r.part === part).map((r) => r.row)
		return own.length ? { [name]: own } : {}
	}
	return plain({
		syllabi: all.tracks.map((t) => ({ ...brief(t), ...under('items', t.trackId) })),
		...under('exercises', 'exercises'),
		...under('modules', 'modules'),
		...(next ? { next } : {}),
	})
}

/** Every video a syllabus points at, once, with the entries and exercises it belongs to. */
export function readVideos(syllabus: string, find = '', from = 0): JsonValue | null {
	const all = asked(syllabus)
	if (!all) return null
	const match = matcher(find)
	const videos = new Map<string, { url: string; title: string; entries: string[]; exercises: string[]; skills: string[] }>()
	const add = (url: string, title: string, list: 'entries' | 'exercises', id: string, skills: readonly string[]) => {
		const key = videoKey(url)
		// Books and shops have addresses too.
		if (key === url.trim()) return
		const video = videos.get(key) ?? { url: `https://www.youtube.com/watch?v=${key}`, title, entries: [], exercises: [], skills: [] }
		if (!video[list].includes(id)) video[list].push(id)
		video.skills = [...new Set([...video.skills, ...skills])]
		videos.set(key, video)
	}
	for (const item of all.tracks.flatMap((t) => t.order.flatMap((id) => outline(id)))) if (item.url) add(item.url, item.title, 'entries', item.itemId, taught(item))
	for (const e of all.exercises) if (e.show?.url) add(e.show.url, e.show.title || e.name, 'exercises', e.id, [e.skill])
	const found = [...videos.values()].filter((v) => match(v.url, v.title, ...v.entries, ...v.skills))
	const { shown, next } = pageOf(found.map(({ entries, exercises, ...v }) => ({ ...v, ...(entries.length ? { entries } : {}), ...(exercises.length ? { exercises } : {}), ...(videoNotes.one(videoKey(v.url)) ? { noted: true } : {}) })), from)
	return plain({ videos: shown, of: found.length, ...(next ? { next } : {}) })
}

/** Named at once as still without a note. */
const MOST_WITHOUT = 25

/** The notes taken from videos, of one syllabus or all, a line for each skill. */
export function readNotes(syllabus = '', find = '', from = 0): JsonValue | null {
	const all = syllabus ? asked(syllabus) : null
	if (syllabus && !all) return null
	const match = matcher(find)
	const urls = all ? [...all.tracks.flatMap((t) => t.order.flatMap((id) => outline(id))).map((i) => i.url), ...all.exercises.map((e) => e.show?.url ?? '')].filter((url) => videoKey(url) !== url.trim()) : []
	const keys = [...new Set(urls.map(videoKey))]
	const without = keys.filter((key) => !videoNotes.one(key))
	const notes = all ? keys.flatMap((key) => videoNotes.one(key) ?? []) : videoNotes.all()
	const rows = notes.flatMap(({ url, title, skills, note }) => {
		const whole = match(url, title, note)
		const lines = skills.map(skillLine).filter((line) => whole || match(title, line))
		return whole || lines.length ? [{ video: url, title, skills: lines, ...(note ? { note } : {}) }] : []
	})
	const { shown, next } = pageOf(rows, from)
	return plain({
		notes: shown,
		of: rows.length,
		...(next ? { next } : {}),
		...(without.length ? { videosWithoutNotes: without.length, nextWithout: without.slice(0, MOST_WITHOUT).map((key) => `https://www.youtube.com/watch?v=${key}`) } : {}),
	})
}
