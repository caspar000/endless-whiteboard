import { getTreeDefs, setTicked, treeGraph } from '@lifeboard/skill-tree'
import { nodeName, skillInfo } from './skills'
import { editSkill, practiceCounts, practiceLog, practiceNotes, practiceRoutines, practiceSkills, skillNotes, type SkillNotes } from './store'

/**
 * Practice is kept under a skill's id. When a tree is rebuilt and a skill comes back under another id, or
 * two become one, what was practised is moved to it: the log, notes, routines and lists.
 */

/** What there is to move for a skill, in the log and beside it. */
export interface Kept {
	id: string
	name: string
	sets: number
	/** Other lines of the log: practice without a grade, quizzes, what was known before. */
	other: number
	notes: number
	/** Its last day in the log, or ''. */
	last: string
}

/** Everything kept of any skill, by id. */
export function keptPractice(): Map<string, Kept> {
	const out = new Map<string, Kept>()
	const of = (id: string, name = ''): Kept => {
		const had = out.get(id) ?? { id, name: '', sets: 0, other: 0, notes: 0, last: '' }
		had.name ||= name
		out.set(id, had)
		return had
	}
	for (const entry of practiceLog.all()) {
		for (const item of entry.items) {
			const kept = of(item.nodeId, item.name)
			if (item.kind === 'set') kept.sets++
			else kept.other++
			if (entry.day > kept.last) kept.last = entry.day
		}
	}
	for (const note of practiceNotes.all()) of(note.nodeId).notes++
	for (const skill of practiceSkills.all()) of(skill.id)
	for (const [id, kept] of out) kept.name = skillInfo(id)?.name || kept.name || id
	return out
}

/** Practice of skills that are in no tree any more. */
export const lostPractice = (): Kept[] => [...keptPractice().values()].filter((k) => !skillInfo(k.id)).sort((a, b) => a.name.localeCompare(b.name))

/** What the person said of the old skill goes along where the new one has nothing. Claude's words were for the old one. */
function carried(old: SkillNotes, now: SkillNotes): Partial<Omit<SkillNotes, 'id'>> {
	return {
		...(old.list && !now.list ? { list: old.list, order: old.order } : {}),
		...(old.more ? { more: true } : {}),
		...(old.about && old.aboutBy === 'you' && !now.about ? { about: old.about, aboutBy: 'you', aboutFrom: old.aboutFrom } : {}),
		...(old.test && old.testBy === 'you' && !now.test ? { test: old.test, testBy: 'you', testFrom: old.testFrom } : {}),
		...(old.drill?.by === 'you' && !now.drill ? { drill: old.drill, shorter: old.shorter, harder: old.harder } : {}),
	}
}

/** Moves what is kept of each skill to another. The XP follows, as it is read from the log. */
export function movePractice(moves: ReadonlyMap<string, string>): void {
	const to = (id: string): string => moves.get(id) ?? id
	const touched = (ids: readonly string[] = []): boolean => ids.some((id) => moves.has(id))
	practiceLog.put(
		...practiceLog
			.all()
			.filter((e) => e.items.some((i) => touched([i.nodeId, ...(i.uses ?? []), ...(i.skills ?? [])])))
			.map((e) => ({
				...e,
				items: e.items.map((i) => ({
					...i,
					...(moves.has(i.nodeId) ? { nodeId: to(i.nodeId), name: nodeName(to(i.nodeId)) } : {}),
					// Two skills that became one: it doesn't use itself.
					...(i.uses ? { uses: [...new Set(i.uses.map(to))].filter((id) => id !== to(i.nodeId)) } : {}),
					...(i.skills ? { skills: [...new Set(i.skills.map(to))] } : {}),
				})),
			}))
	)
	practiceNotes.put(...practiceNotes.all().filter((n) => moves.has(n.nodeId)).map((n) => ({ ...n, nodeId: to(n.nodeId) })))
	practiceRoutines.put(...practiceRoutines.all().filter((r) => touched(r.steps.flatMap((s) => [s.nodeId, ...(s.with ?? []).map((t) => t.nodeId)]))).map((r) => ({ ...r, steps: r.steps.map((s) => ({ ...s, nodeId: to(s.nodeId), ...(s.with ? { with: s.with.map((t) => ({ ...t, nodeId: to(t.nodeId) })) } : {}) })) })))
	const { nodes } = treeGraph(getTreeDefs())
	for (const [from, next] of moves) {
		const count = practiceCounts.one(from)
		if (count) {
			if (!practiceCounts.one(next)) practiceCounts.put({ ...count, id: next })
			practiceCounts.remove(from)
		}
		const old = practiceSkills.one(from)
		if (old) {
			editSkill(next, carried(old, skillNotes(next)))
			practiceSkills.remove(from)
		}
		// A tick from before it was practised counts as Bronze.
		const tree = Object.values(getTreeDefs()).find((t) => t.ticked[from])
		const into = nodes.get(next)?.treeId
		if (!tree || !into) continue
		if (!getTreeDefs()[into]!.ticked[next]) setTicked(into, next, tree.ticked[from]!)
		setTicked(tree.treeId, from, '')
	}
}

