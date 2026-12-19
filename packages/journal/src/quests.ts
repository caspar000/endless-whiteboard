import { atom } from '@lifeboard/canvas'
import { keyedStore } from '@lifeboard/node-kit'
import { isDay, newId, readWidgets, today, type Day, type Widget } from './model'
import { journalSheets, questSheet } from './sheets'

/**
 * Quests: things to keep track of that have no place in a syllabus or a skill tree. They share the
 * notebook with the daily pages and the reviews and nothing else: no quest shows up on a day, and
 * nothing from a day shows up here.
 *
 * Two records, both in the vault: a quest, with its objectives and its spread's layout, and an errand,
 * which is one line. What is written and taped round a quest is its sheet (`sheets.ts`).
 */

export type QuestKind = 'main' | 'side'
export const QUEST_STATES = ['active', 'done', 'failed', 'abandoned'] as const
export type QuestState = (typeof QUEST_STATES)[number]

export interface Objective {
	id: string
	text: string
	/** The day it was ticked. */
	done?: Day
	optional?: true
}

export interface Quest {
	questId: string
	title: string
	kind: QuestKind
	description: string
	objectives: Objective[]
	reward: string
	state: QuestState
	started: Day
	/** The day it was finished, failed or abandoned. */
	ended?: Day
	/** The one whose tab comes first, with the ribbon. */
	tracked?: true
	/** Its place among the quests of its kind: when it was made. */
	order: number
	widgets: Widget[]
}

export interface Errand {
	errandId: string
	text: string
	/** The day it was ticked, which puts it in the archive. */
	done?: Day
	order: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function readObjectives(raw: unknown): Objective[] {
	const seen = new Set<string>()
	return (Array.isArray(raw) ? raw : []).flatMap((o: unknown): Objective[] => {
		const r = (o ?? {}) as Record<string, unknown>
		const id = str(r.id)
		if (!id || seen.has(id)) return []
		seen.add(id)
		return [{ id, text: str(r.text), ...(isDay(r.done) ? { done: r.done } : {}), ...(r.optional === true ? { optional: true as const } : {}) }]
	})
}

export function readQuest(r: Record<string, unknown>): Quest | null {
	if (!str(r.questId)) return null
	const state = QUEST_STATES.find((s) => s === r.state) ?? 'active'
	const started = isDay(r.started) ? r.started : today()
	return {
		questId: str(r.questId),
		title: str(r.title),
		kind: r.kind === 'side' ? 'side' : 'main',
		description: str(r.description),
		objectives: readObjectives(r.objectives),
		reward: str(r.reward),
		state,
		started,
		...(state !== 'active' ? { ended: isDay(r.ended) ? r.ended : started } : {}),
		...(state === 'active' && r.tracked === true ? { tracked: true as const } : {}),
		order: num(r.order),
		widgets: readWidgets(r.widgets, 'quest'),
	}
}

export function readErrand(r: Record<string, unknown>): Errand | null {
	if (!str(r.errandId)) return null
	return { errandId: str(r.errandId), text: str(r.text), ...(isDay(r.done) ? { done: r.done } : {}), order: num(r.order) }
}

export const journalQuests = keyedStore<Quest>('lifeboard:journal-quests', readQuest, (q) => q.questId)
export const journalErrands = keyedStore<Errand>('lifeboard:journal-errands', readErrand, (e) => e.errandId)

/* ---------------------------------------------------------------------------------------- reading */

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order

/** The quests of a kind still going, in the order they were made. */
export const activeQuests = (quests: Readonly<Record<string, Quest>>, kind: QuestKind): Quest[] =>
	Object.values(quests)
		.filter((q) => q.state === 'active' && q.kind === kind)
		.sort(byOrder)

/** The quests that are over, the last one first. */
export const endedQuests = (quests: Readonly<Record<string, Quest>>): Quest[] =>
	Object.values(quests)
		.filter((q) => q.state !== 'active')
		.sort((a, b) => (b.ended ?? '').localeCompare(a.ended ?? '') || b.order - a.order)

/** Every quest in the order its spread comes in the notebook: main, side, and then the ones that are over. */
export const questsInOrder = (quests: Readonly<Record<string, Quest>>): Quest[] => [...activeQuests(quests, 'main'), ...activeQuests(quests, 'side'), ...endedQuests(quests)]

export const trackedQuest = (quests: Readonly<Record<string, Quest>>): Quest | undefined => questsInOrder(quests).find((q) => q.tracked)

/** The errands still to do, and for now the ones ticked just now (`kept`). */
export const openErrands = (errands: Readonly<Record<string, Errand>>, kept: ReadonlySet<string> = new Set()): Errand[] =>
	Object.values(errands)
		.filter((e) => !e.done || kept.has(e.errandId))
		.sort(byOrder)

/** The errands that are done, the last one first. */
export const doneErrands = (errands: Readonly<Record<string, Errand>>): Errand[] =>
	Object.values(errands)
		.filter((e) => e.done)
		.sort((a, b) => b.done!.localeCompare(a.done!) || b.order - a.order)

/** How far a quest is: its objectives ticked, the optional ones not counted. Nothing without any. */
export function questProgress(quest: Quest): { done: number; of: number } | null {
	const needed = quest.objectives.filter((o) => !o.optional)
	return needed.length ? { done: needed.filter((o) => o.done).length, of: needed.length } : null
}

/** What to do next in a quest: its first open objective, one that isn't optional before one that is. */
export function nextObjective(quest: Quest): Objective | undefined {
	const open = quest.objectives.filter((o) => !o.done && o.text.trim())
	return open.find((o) => !o.optional) ?? open[0]
}

export const questName = (quest: Pick<Quest, 'title'>) => quest.title.trim() || 'Untitled quest'

/* --------------------------------------------------------------------------------------- changing */

/** A spread as a quest starts: everything about it on the left, and open paper on the right. */
function startWidgets(): Widget[] {
	const widget = (type: Widget['type'], row: number, h: number): Widget => ({ id: newId('wd'), type, col: 0, row, w: 2, h, config: {} })
	return [widget('questTitle', 0, 2), widget('questDescription', 2, 3), widget('questObjectives', 5, 5), widget('questReward', 10, 2)]
}

/** Starts a quest, and says its id. */
export function addQuest(kind: QuestKind): string {
	const questId = newId('q')
	journalQuests.put(questId, { questId, title: '', kind, description: '', objectives: [], reward: '', state: 'active', started: today(), order: Date.now(), widgets: startWidgets() })
	return questId
}

export function updateQuest(questId: string, change: (quest: Quest) => Quest): void {
	const quest = journalQuests.one(questId)
	if (quest) journalQuests.put(questId, change(quest))
}

/** Ends a quest, or takes it up again. One that is over isn't tracked. */
export function setQuestState(questId: string, state: QuestState): void {
	updateQuest(questId, ({ ended: _, tracked, ...quest }) => (state === 'active' ? { ...quest, state, ...(tracked ? { tracked } : {}) } : { ...quest, state, ended: today() }))
}

/** Tracks a quest in place of the one that was, or none. */
export function trackQuest(questId: string | null): void {
	journalQuests.set(Object.fromEntries(Object.entries(journalQuests.get()).map(([id, { tracked: _, ...quest }]) => [id, id === questId ? { ...quest, tracked: true as const } : quest])))
}

/** Deletes a quest and everything on its paper. Its pictures go with the next clean-up. */
export function deleteQuest(questId: string): void {
	journalQuests.put(questId, null)
	journalSheets.put(questSheet(questId), null)
}

export function tickObjective(quest: Quest, id: string): Quest {
	return { ...quest, objectives: quest.objectives.map(({ done, ...o }) => (o.id !== id ? { ...o, ...(done ? { done } : {}) } : done ? o : { ...o, done: today() })) }
}

export function addErrand(text: string): void {
	const errandId = newId('e')
	journalErrands.put(errandId, { errandId, text, order: Date.now() })
}

export function tickErrand(errandId: string): void {
	const errand = journalErrands.one(errandId)
	if (!errand) return
	const { done, ...rest } = errand
	journalErrands.put(errandId, done ? rest : { ...rest, done: today() })
}

/** Set by the New errand command, for the contents to put the cursor in its line for a new one. */
export const errandAsked = atom('lifeboard:journal-errand-asked', false)
