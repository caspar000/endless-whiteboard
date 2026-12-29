import { parseRequirements, treeGraph, getTreeDefs } from '@lifeboard/skill-tree'
import { dayOf, type Day } from './days'
import { rankOfStood, STOOD_RANKS, type LogEntry, type LogItem, type Stood } from './rules'
import { isOpen, nodeName, rankNow, skillInfo } from './skills'
import { newRecordId, practiceLog } from './store'

/** What you could do before the log began: a line in it that says how far each skill was, on a day. */

/** The answers there are for a skill. Only one done rather than known or shown to people has ranks. */
export const stoodOptions = (nodeId: string): readonly Stood[] => (skillInfo(nodeId)?.type === 'physical' ? STOOD_RANKS : ['unlocked'])

/** An answer in the words this skill has: a stage or passes from before there were ranks are Bronze. */
export function fitting(nodeId: string, stood: Stood): Stood {
	return skillInfo(nodeId)?.type === 'physical' ? STOOD_RANKS[rankOfStood(stood) - 1]! : 'unlocked'
}

export const beforeItem = (nodeId: string, stood: Stood): LogItem => ({ nodeId, name: nodeName(nodeId), kind: 'before', stood: fitting(nodeId, stood) })

/** Whether a skill is that far already, so there is nothing to say. */
export const isThatFar = (nodeId: string, stood: Stood): boolean => isOpen(nodeId) && (skillInfo(nodeId)?.type !== 'physical' || rankNow(nodeId) >= rankOfStood(stood))

const isBefore = (item: LogItem): boolean => item.kind === 'before'

/**
 * Says how far skills were, and takes back what was said of them before. `null` only takes it back. What
 * someone sets one by one on a day is one entry, or thirty skills would be thirty.
 */
export function setBefore(skills: ReadonlyMap<string, Stood | null>, { day = dayOf(), note = '', by }: { day?: Day; note?: string; by?: 'claude' } = {}): void {
	const changed: LogEntry[] = []
	const emptied: string[] = []
	for (const entry of practiceLog.all()) {
		const left = entry.items.filter((i) => !isBefore(i) || !skills.has(i.nodeId))
		if (left.length === entry.items.length) continue
		if (left.length || entry.note) changed.push({ ...entry, items: left })
		else emptied.push(entry.id)
	}
	practiceLog.put(...changed)
	practiceLog.remove(...emptied)
	const items = [...skills].flatMap(([nodeId, stood]) => (stood === null ? [] : [beforeItem(nodeId, stood)]))
	if (!items.length) return
	const same = note || by ? undefined : practiceLog.all().find((e) => e.day === day && !e.by && !e.note && e.items.length > 0 && e.items.every(isBefore))
	practiceLog.put(same ? { ...same, items: [...same.items, ...items] } : { id: newRecordId(), kind: 'free', day, at: Date.now(), minutes: 0, items, note, ...(by ? { by } : {}) })
}

/** The skills these build on that aren't unlocked, all the way back. */
export function lockedBefore(nodeIds: Iterable<string>): string[] {
	const { nodes } = treeGraph(getTreeDefs())
	const seen = new Set(nodeIds)
	const out: string[] = []
	// A set hands over what is added to it while it is walked.
	for (const id of seen) {
		const parsed = parseRequirements(nodes.get(id)?.def.requires ?? '')
		if (!parsed.ok) continue
		for (const parent of parsed.conditions.flatMap((c) => (c.key === 'node' || c.key === 'needs' ? (c.value as string[]) : []))) {
			const info = seen.has(parent) ? undefined : skillInfo(parent)
			if (!info) continue
			seen.add(parent)
			if (info.type !== 'branch' && !isOpen(parent)) out.push(parent)
		}
	}
	return out
}
