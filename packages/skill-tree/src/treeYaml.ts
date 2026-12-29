import { stringify as stringifyYaml } from 'yaml'
import { MASTERY, MASTERY_NODE } from './board'
import { qualifyConditions, testIn } from './requirements'
import type { NodeDef } from './treeDefs'

/**
 * Trees written as YAML (docs/skill-tree-plan.md, "The YAML format"): the `tree:` or `trees:` part of
 * a document, whichever extension's document it is. Pure.
 *
 * Ids are written short and qualified on the way in: a node `greek-drama` in tree `adler` is
 * `adler/greek-drama`. An id that already has a `/` is taken as it is, which is how a node names a
 * prerequisite in another tree.
 */

export interface DocNode {
	nodeId: string
	name: string
	kind: string
	icon: string
	sector: string
	ring: string
	requires: string
	/** The node it grows from on a path, asking nothing of it (treeDefs.ts); '' for none. */
	after: string
	/** The item it stands for (treeDefs.ts), set by what made the tree, never written in YAML; '' for none. */
	item: string
	/** Where its test is from, as written under `source:`. */
	source?: string
	/** Who wrote its test, when Claude did (treeDefs.ts). */
	wrote?: NodeDef['wrote']
	/** What it is, in a sentence or three. */
	about?: string
}

export interface DocTree {
	treeId: string
	name: string
	goal: string
	layout: string
	sectors: string[]
	rings: string[]
	/** Nodes of other trees this one hangs from. */
	mounts: string[]
	nodes: DocNode[]
}

export const slug = (value: string) =>
	value
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9/]+/g, '-')
		.replace(/^-+|-+$/g, '')

export const qualify = (prefix: string, id: string) => (id.includes('/') ? id : `${prefix}/${id}`)

type Raw = Record<string, unknown>
export const isMap = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
export const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
export const list = (v: unknown): string[] =>
	Array.isArray(v) ? v.map(text).filter(Boolean) : typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []

/** A document's trees, raw: `tree:` (one) and `trees:` (several). */
export const treeRawsOf = (raw: Raw): Raw[] => [...(isMap(raw.tree) ? [raw.tree] : []), ...(Array.isArray(raw.trees) ? raw.trees.filter(isMap) : [])]

/** The id of a document's first tree: what its other parts' short node ids mean. */
export const firstTreeId = (raw: Raw, goal: string): string => slug(text(treeRawsOf(raw)[0]?.id)) || goal

/** A document's trees, with every id qualified. Problems go to `errors`, each with its place. */
export function parseTrees(raw: Raw, goal: string, errors: string[]): DocTree[] {
	const treeRaws = treeRawsOf(raw)
	const trees: DocTree[] = []
	for (const [t, treeRaw] of treeRaws.entries()) {
		const treeId = slug(text(treeRaw.id)) || (t === 0 ? goal : '')
		if (!treeId) {
			errors.push(`Tree ${t + 1}: a tree after the first needs an id`)
			continue
		}
		const nodes: DocNode[] = []
		for (const [i, value] of (Array.isArray(treeRaw.nodes) ? treeRaw.nodes : []).entries()) {
			const path = treeRaws.length > 1 ? `Tree ${t + 1} › node ${i + 1}` : `Tree node ${i + 1}`
			if (!isMap(value) || !text(value.id)) {
				errors.push(`${path}: a node needs an id`)
				continue
			}
			const requires = qualifyRequirements(value.requires, treeId, goal, `${path}`, errors)
			const nodeId = qualify(treeId, slug(text(value.id)))
			nodes.push({
				nodeId,
				name: text(value.name) || text(value.id),
				kind: kindOf(text(value.kind), nodeId),
				icon: text(value.icon),
				sector: text(value.sector),
				ring: text(value.ring),
				requires,
				after: text(value.after) ? qualify(treeId, slug(text(value.after))) : '',
				item: '',
				...(text(value.source) ? { source: text(value.source) } : {}),
				...(text(value.about) ? { about: text(value.about) } : {}),
			})
		}
		const layout = text(treeRaw.layout)
		// `mount: mastery/mental`, or several: `mounts: [mastery/mental, mastery/practical]`.
		const mounts = [...new Set([...list(treeRaw.mount), ...list(treeRaw.mounts)].map((m) => qualify(goal, slug(m))))]
		trees.push({
			treeId,
			name: text(treeRaw.name) || (t === 0 ? text(raw.name) : '') || treeId,
			goal: text(raw.name) || goal,
			layout: ['sectors', 'lineage', 'free'].includes(layout) ? layout : 'sectors',
			sectors: list(treeRaw.sectors),
			rings: list(treeRaw.rings),
			mounts,
			nodes,
		})
	}
	return trees
}

/** A document an agent wrote: each test marked as its own words, with the source it names, or as made up. */
export const asWritten = (trees: readonly DocTree[]): DocTree[] =>
	trees.map((tree) => ({ ...tree, nodes: tree.nodes.map((n) => (testIn(n.requires) ? { ...n, wrote: { test: testIn(n.requires), from: n.source ?? '' } } : n)) }))

/**
 * A node's kind. You (`mastery`) is only Mastery's root: Mastery is built in Settings › Skill trees
 * (mastery.ts), and anywhere else it is a skill. A pillar, a node whose ring is the share of
 * everything below it unlocked, can be in any tree (/mu/core's categories are).
 */
export function kindOf(kind: string, nodeId: string): string {
	if (kind === MASTERY) return nodeId === MASTERY_NODE ? MASTERY : 'skill'
	return ['root', 'skill', 'theory', 'method', 'keystone', 'pillar'].includes(kind) ? kind : 'skill'
}

/** Requirements written as YAML, with node ids and every kind's own ids qualified, back to stored YAML. */
export function qualifyRequirements(value: unknown, treeId: string, goal: string, path: string, errors: string[]): string {
	if (value === undefined || value === null || value === '') return ''
	const source = typeof value === 'string' ? value : stringifyYaml(value)
	const result = qualifyConditions(source, { goal: (id) => qualify(goal, slug(id)), tree: (id) => qualify(treeId, slug(id)) })
	if (!result.ok) {
		errors.push(`${path}: ${result.error}`)
		return ''
	}
	return stringifyYaml(result.conditions, { flowCollectionPadding: true }).trim()
}
