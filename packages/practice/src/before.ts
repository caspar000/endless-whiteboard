import { parseRequirements, treeGraph, getTreeDefs } from '@lifeboard/skill-tree'
import { dayOf, type Day } from './days'
import { passesOf, type LogEntry, type LogItem, type Stood } from './rules'
import { isOpen, nodeName, recordOf, skillInfo, skillState } from './skills'
import { newRecordId, practiceLog, settings } from './store'

/** What you could do before the log began: a line in it that says how far each skill was, on a day. */

/** The answers there are for a skill, with the one it has. Only one done cold has stages and passes. */
export function stoodOptions(nodeId: string, has?: Stood): Stood[] {
	if (skillInfo(nodeId)?.type !== 'physical') return ['unlocked']
	const passes = new Set(Array.from({ length: settings().rules.unlock - 1 }, (_, i) => i + 1))
	if (typeof has === 'number') passes.add(has)
	return [...[...passes].sort((a, b) => a - b), 'unlocked', 'solid', 'mastered']
}

/** An answer as a list's value, and back. */
export const readStoodValue = (value: string): Stood => (value === 'solid' || value === 'mastered' ? value : Number(value) || 'unlocked')

/** A number of passes that reaches a stage is that stage, and what has no stages is just done. */
function fitting(nodeId: string, stood: Stood): Stood {
	if (skillInfo(nodeId)?.type !== 'physical') return 'unlocked'
	const { rules } = settings()
	if (typeof stood !== 'number') return stood
	if (stood > rules.master) return 'mastered'
	return (['mastered', 'solid', 'unlocked'] as const).find((s) => stood === passesOf(s, rules)) ?? stood
}

export const beforeItem = (nodeId: string, stood: Stood): LogItem => {
	const fits = fitting(nodeId, stood)
	return { nodeId, name: nodeName(nodeId), kind: 'before', stood: fits, ...(typeof fits === 'number' && skillState(nodeId) === 'locked' ? { out: true } : {}) }
}

/** Whether a skill is that far already, so there is nothing to say. */
export function isThatFar(nodeId: string, stood: Stood): boolean {
	const fits = fitting(nodeId, stood)
	return fits === 'unlocked' ? isOpen(nodeId) : (recordOf(nodeId)?.passes ?? 0) >= passesOf(fits, settings().rules)
}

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
	// Read once the old ones are gone, since they decide which skills are locked.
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
