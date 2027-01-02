import { atom } from '@lifeboard/canvas'
import type { LucideIcon } from 'lucide-react'
import type { DocTree } from './treeYaml'

/**
 * What other extensions give a skill tree (docs/skill-tree-plan.md, "The split"). A tree on its own
 * knows its nodes, their prerequisites and hand ticks. A source adds the rest: kinds of requirement a
 * node can name, evidence that counts toward a node, and items a view draws beside the nodes they are
 * tagged to. The syllabus is one source; the tree never imports it.
 *
 * Reads go through `getTreeSources()`, an atom, so anything reading a source inside a `useValue` or
 * `react` also follows the source's own atoms.
 */

/** A piece of finished work that counts toward the nodes it is tagged to. */
export interface Evidence {
	id: string
	title: string
	/** `YYYY-MM-DD`. */
	doneAt: string
	kind: string
	medium: string
	method: string
	/** The node ids it counts toward. */
	tags: readonly string[]
}

/** Something a tree view draws beside the skill nodes it is tagged to: an entry, and its works below it. */
export interface TreeItem {
	itemId: string
	/** The item it hangs from in the view, or '' for one that hangs from a skill node. */
	parent: string
	children: readonly string[]
	tags: readonly string[]
}

/** How an item is drawn. */
export interface TreeItemLook {
	title: string
	icon: LucideIcon
	done: boolean
	draft: boolean
	/** Works done of all, for an item with works. */
	progress: { done: number; total: number } | null
}

export interface ConditionStatus {
	label: string
	have: number
	need: number
	met: boolean
	/** Other nodes unlocked first (`node:`): what puts a node in reach, not part of meeting it. */
	prerequisite?: boolean
}

/** What a node's evaluation hands a requirement. */
export interface RequirementContext {
	nodeId: string
	/** Evidence for this node, oldest first. */
	evidence: readonly Evidence[]
	/** When the node was ticked by hand, `YYYY-MM-DD`, or ''. */
	tickedAt: string
}

/**
 * A kind of condition in a node's `requires:` list, by the key it is written under
 * (`- item: adler/homer`).
 */
export interface RequirementKind {
	key: string
	/** Checks what follows the key, and returns it in the form `evaluate` takes, or an error. */
	parse(value: unknown): { ok: true; value: unknown } | { ok: false; error: string }
	/** For YAML written with short ids: the value with them made full. */
	qualify?(value: unknown, ids: { goal: (id: string) => string; tree: (id: string) => string }): unknown
	/** `consumed`: how much of the node's evidence meeting it used up, so mastery counts only the rest. */
	evaluate(value: unknown, node: RequirementContext): ConditionStatus & { consumed?: number }
}

/**
 * Something a skill tree can be made from (Settings › Skill trees, or ⌘K › Make a skill tree): one
 * syllabus, say. Nothing becomes a tree until someone asks for it.
 */
export interface TreeMaker {
	/** Unique across sources and stable, as trees remember it (`syllabus:adler/canon`). */
	id: string
	name: string
	/** Where the person finds it: the source's own word for its kind ("Syllabi"). */
	group: string
	/**
	 * The trees to make, the first the main one (others may hang from its nodes), and every maker
	 * they are made from: a tree several syllabi share is made from all of them, and goes with the last.
	 */
	make(): { trees: DocTree[]; from: readonly string[] } | null
	/** Called once the trees are in the vault: to tag the source's items to their nodes, say. */
	made?(trees: readonly DocTree[]): void
}

/**
 * How a node someone works at stands, from a source that keeps score of it (Practice: XP and a rank from the
 * sets logged). It answers the node's hand tick, and the node shows it instead of its share of the tree and
 * of Bronze, Silver and Gold.
 */
export interface NodeStanding {
	/** Enough is done: the same as having ticked it by hand. */
	met: boolean
	have: number
	need: number
	/** What waits for this node may start, whatever this one still waits for. */
	through: boolean
	/** Its rank, a place in `RANKS` (ranks.ts), or null for one that has none: something known, or shown to people. */
	rank: number | null
	/** How much of what it had is left, 0 to 1. A node pales as this falls; it never locks again. */
	fresh: number
	/** What the node says under its name: `Silver`, `Known`. */
	caption: string
	/** The ring, 0 to 1: how far to the next thing. */
	fraction: number
}

/** What to look at while doing an exercise: part of a video or another page on the web, a page of a book, a picture. */
export interface ExerciseShow {
	url: string
	/** Seconds into a video, 0 for its start and its end. */
	from: number
	to: number
	/** Where it is in a book, in words: `Card College 1, p. 28`. */
	page: string
	/** An `https:` link, or a path the app serves. */
	picture: string
	/** What it is called, for the link. */
	title: string
}

export const COUNT_UNITS = ['reps', 'seconds', 'metres'] as const
export type CountUnit = (typeof COUNT_UNITS)[number]

/** What a set of an exercise is counted in, and how many a normal set has. */
export interface ExerciseCount {
	unit: CountUnit
	of: number
}

/** Something else to fill in with each set: `{ name: 'weight', unit: 'kg' }`. */
export interface ExerciseValue {
	name: string
	unit: string
}

/** Something to do to get better at a skill, as a syllabus writes it. */
export interface Exercise {
	id: string
	name: string
	/** The node it trains, which gets its XP. */
	skill: string
	/** Other nodes it uses: they count as practised with it. */
	uses: readonly string[]
	do: string
	/** How long one set takes. */
	minutes: number
	/** Without one it is a whole piece, judged rather than counted. */
	count?: ExerciseCount | null
	values?: readonly ExerciseValue[]
	/** What a set of it is a result of, for whoever compares results: `back-squat`. */
	measure?: string
	show: ExerciseShow | null
	/** What each answer means for it. '' where it says nothing. */
	results: { missed: string; got: string; clean: string; effortless: string }
}

export type RoutineStep =
	| {
			exercise: string
			sets: number
			minutes: number
			/** Each set as `parseSetLine` reads it, where they aren't all as the exercise says. */
			plan?: readonly string[]
			/** Exercises done in turn with it in every set. */
			with?: readonly string[]
			/** Seconds between sets. */
			rest?: number
	  }
	/** So many skills left longest, picked when the routine starts. */
	| { revise: number; minutes: number }

/** Skills learnt together, with a routine to learn them by. */
export interface Module {
	id: string
	title: string
	about: string
	skills: readonly string[]
	routine: readonly RoutineStep[]
}

export interface TreeSource {
	id: string
	/** How a node stands, or null for one the source keeps no score of. */
	standing?(nodeId: string): NodeStanding | null
	/** How everything that grows from a pillar stands, where it is practised: its ring and what it says. */
	area?(nodeId: string): { fraction: number; caption: string } | null
	/** Whether it has a window for a node, and opening it. */
	opens?(nodeId: string): boolean
	open?(nodeId: string): void
	requirements?: readonly RequirementKind[]
	/** Every piece of evidence the source has. */
	evidence?(): readonly Evidence[]
	/** Every item the source can put in a tree view, by id. */
	items?(): Readonly<Record<string, TreeItem>>
	/** How one of its items looks, or null if it isn't one of the source's. */
	look?(itemId: string): TreeItemLook | null
	/** What a tree can be made from. */
	makers?(): readonly TreeMaker[]
	/** Exercises for nodes, and the modules that group them, in the order they are learnt. */
	exercises?(): readonly Exercise[]
	modules?(): readonly Module[]
}

const sources = atom<readonly TreeSource[]>('lifeboard:tree-sources', [])

/** Adds a source, or replaces the one with its id. */
export function registerTreeSource(source: TreeSource): void {
	sources.set([...sources.get().filter((s) => s.id !== source.id), source])
}

export const getTreeSources = (): readonly TreeSource[] => sources.get()

/** Every source's evidence, together. */
export function allEvidence(): Evidence[] {
	return getTreeSources().flatMap((s) => s.evidence?.() ?? [])
}

/** Every source's items, together. */
export function allItems(): Readonly<Record<string, TreeItem>> {
	const out: Record<string, TreeItem> = {}
	for (const source of getTreeSources()) Object.assign(out, source.items?.())
	return out
}

export function getTreeItem(itemId: string): TreeItem | undefined {
	for (const source of getTreeSources()) {
		const item = source.items?.()[itemId]
		if (item) return item
	}
	return undefined
}

/** A pillar's ring as the first source that has one says, or null. */
export function areaStandingOf(nodeId: string): { fraction: number; caption: string } | null {
	for (const source of sources.get()) {
		const area = source.area?.(nodeId)
		if (area) return area
	}
	return null
}

export function standingOf(nodeId: string): NodeStanding | null {
	for (const source of getTreeSources()) {
		const standing = source.standing?.(nodeId)
		if (standing) return standing
	}
	return null
}

/** Whether a node has a window of its own, from whichever source. */
export const canOpenNode = (nodeId: string): boolean => getTreeSources().some((source) => source.opens?.(nodeId))
export const openNode = (nodeId: string): void => getTreeSources().find((source) => source.opens?.(nodeId))?.open?.(nodeId)

export function lookOf(itemId: string): TreeItemLook | null {
	for (const source of getTreeSources()) {
		const look = source.look?.(itemId)
		if (look) return look
	}
	return null
}

/** Everything a tree can be made from, every source's. */
export function allMakers(): TreeMaker[] {
	return getTreeSources().flatMap((s) => s.makers?.() ?? [])
}

export function requirementKind(key: string): RequirementKind | undefined {
	for (const source of getTreeSources()) {
		const kind = source.requirements?.find((k) => k.key === key)
		if (kind) return kind
	}
	return undefined
}

/** Every source's exercises and modules, together. */
export const allExercises = (): Exercise[] => getTreeSources().flatMap((s) => s.exercises?.() ?? [])
export const allModules = (): Module[] => getTreeSources().flatMap((s) => s.modules?.() ?? [])
