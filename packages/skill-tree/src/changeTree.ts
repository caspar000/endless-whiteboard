import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { parseRequirements, testIn } from './requirements'
import { getTreeDefs, liveTreeDefs, removeNodeDefs, updateTreeMeta, upsertNodeDefs, type NodeDef, type TreeDef, type TreeMeta } from './treeDefs'
import { isMap, kindOf, list, qualify, qualifyRequirements, slug, text } from './treeYaml'
import { treeGraph } from './views'

/**
 * A change to a tree written down, so it can be read before it is made: nodes to add, to change and to take
 * out, and the tree's own name. An agent proposes these (`skill.tree.change`).
 *
 * ```yaml
 * add:
 *   - { id: riffle-pass, name: Riffle Pass, requires: [{ node: [classic-pass] }, { manual: Ten clean }] }
 * change:
 *   - { id: classic-pass, test: Ten tries with no flash, source: "Card College 3, p. 495" }
 * remove: [old-node]
 * tree: { name: Card Work }
 * ```
 */
export interface TreePlan {
	put: NodeDef[]
	remove: string[]
	/** The tree's own name, goal, sectors or rings. */
	meta: Partial<TreeMeta>
	/** Each change in a line, for the person who says yes or no. */
	lines: string[]
}

const FIELDS = ['name', 'icon', 'sector', 'ring', 'about'] as const

/** The requirements with their `manual` line saying this instead. */
function withTest(requires: string, test: string): string {
	const parsed = parseRequirements(requires)
	const conditions = parsed.ok ? parsed.conditions.map((c) => ({ [c.key]: c.key === 'manual' ? test : c.value })) : []
	if (!conditions.some((c) => 'manual' in c)) conditions.push({ manual: test })
	return stringifyYaml(conditions, { flowCollectionPadding: true }).trim()
}

export function planTreeChange(def: TreeDef, source: string): TreePlan | { errors: string[] } {
	let raw: unknown
	try {
		raw = parseYaml(source)
	} catch (error) {
		return { errors: [`Not valid YAML: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`] }
	}
	if (!isMap(raw)) return { errors: ['Expected add, change and remove lists, or tree.'] }
	const errors: string[] = Object.keys(raw).flatMap((k) => (['add', 'change', 'remove', 'tree'].includes(k) ? [] : [`"${k}" is not add, change, remove or tree`]))
	const had = new Map(def.nodes.map((n) => [n.nodeId, n]))
	const put = new Map<string, NodeDef>()
	const lines: string[] = []
	const idOf = (value: unknown) => qualify(def.treeId, slug(text(value)))
	const goal = def.treeId.split('/')[0]!

	const meta: Partial<TreeMeta> = {}
	for (const [field, value] of Object.entries(isMap(raw.tree) ? raw.tree : {})) {
		if (field !== 'name' && field !== 'goal' && field !== 'sectors' && field !== 'rings') {
			errors.push(`tree: ${field} is not name, goal, sectors or rings`)
			continue
		}
		const next = field === 'sectors' || field === 'rings' ? list(value).join(', ') : text(value).trim()
		if (field === 'name' && !next) errors.push('A tree needs a name')
		if (next === def[field]) continue
		meta[field] = next
		lines.push(field === 'name' ? `Rename the tree ${def.name || def.treeId} to ${next}` : `The tree's ${field}: ${next || 'none'}`)
	}

	for (const [which, entries] of [['add', raw.add], ['change', raw.change]] as const) {
		for (const [i, entry] of (Array.isArray(entries) ? entries : []).entries()) {
			if (!isMap(entry) || !text(entry.id)) {
				errors.push(`${which} ${i + 1}: a node needs an id`)
				continue
			}
			const nodeId = idOf(entry.id)
			const old = had.get(nodeId)
			if (which === 'add' && old) errors.push(`${nodeId} is in the tree already: put it under change`)
			if (which === 'change' && !old) errors.push(`${nodeId} is not in ${def.name || def.treeId}`)
			const base: NodeDef = old ?? { nodeId, name: text(entry.name) || text(entry.id), kind: 'skill', icon: '', sector: '', ring: '', requires: '' }
			const next = { ...base }
			for (const field of FIELDS) if (field in entry) next[field] = text(entry[field])
			if ('kind' in entry) next.kind = kindOf(text(entry.kind), nodeId)
			if ('requires' in entry) next.requires = qualifyRequirements(entry.requires, def.treeId, goal, `${which} ${text(entry.id)}`, errors)
			if (text(entry.test)) next.requires = withTest(next.requires, text(entry.test))
			const test = testIn(next.requires)
			// A source on its own puts right where the test it has comes from.
			if (test && (test !== testIn(base.requires) || 'source' in entry)) next.wrote = { test, from: text(entry.source).trim() }
			if (!next.name) errors.push(`${nodeId} needs a name`)
			put.set(nodeId, next)
		}
	}
	const remove = (Array.isArray(raw.remove) ? raw.remove : []).map(idOf)
	for (const id of remove) if (!had.has(id)) errors.push(`${id} is not in ${def.name || def.treeId}`)

	// A name for every node a line speaks of, whether it is in this tree, another, or on its way in.
	const all = treeGraph(getTreeDefs()).nodes
	const nameOf = (id: string) => put.get(id)?.name ?? all.get(id)?.def.name ?? id
	for (const node of put.values()) {
		const parsed = parseRequirements(node.requires)
		for (const c of parsed.ok ? parsed.conditions : []) {
			if (c.key !== 'node' && c.key !== 'needs') continue
			for (const id of c.value as string[]) if ((!put.has(id) && !all.has(id)) || remove.includes(id)) errors.push(`${node.nodeId} asks for ${id}, which ${remove.includes(id) ? 'would be gone' : 'is no node'}`)
		}
		lines.push(...sayNode(had.get(node.nodeId), node, nameOf))
	}
	for (const id of remove) {
		lines.push(`Take out ${nameOf(id)}`)
		const left = def.nodes.filter((n) => !remove.includes(n.nodeId) && !put.has(n.nodeId) && asks(n.requires).includes(id))
		if (left.length) errors.push(`${left.map((n) => n.nodeId).join(', ')} still ask for ${id}: change what they require too`)
		const hung = liveTreeDefs().filter((t) => t.treeId !== def.treeId && t.mounts.includes(id))
		if (hung.length) errors.push(`${hung.map((t) => t.name || t.treeId).join(', ')} ${hung.length === 1 ? 'hangs' : 'hang'} from ${id}: move it first with skill.tree.mount`)
	}
	if (errors.length) return { errors }
	if (!lines.length) return { errors: ['Nothing would change.'] }
	return { put: [...put.values()], remove, meta, lines }
}

/** The nodes these requirements wait for. */
export const asks = (requires: string): string[] => {
	const parsed = parseRequirements(requires)
	return parsed.ok ? parsed.conditions.flatMap((c) => (c.key === 'node' || c.key === 'needs' ? (c.value as string[]) : [])) : []
}

const sayFrom = (node: NodeDef): string => (node.wrote?.from ? ` (${node.wrote.from})` : ' (not from a source)')

function sayNode(old: NodeDef | undefined, node: NodeDef, nameOf: (id: string) => string): string[] {
	const after = asks(node.requires).map(nameOf).join(', ')
	const test = testIn(node.requires)
	if (!old) return [`Add ${node.name}${after ? `, after ${after}` : ''}${node.about ? `. ${node.about.replace(/\.$/, '')}` : ''}${test ? `. Test: ${test}${sayFrom(node)}` : ''}`]
	const lines: string[] = []
	if (old.name !== node.name) lines.push(`Rename ${old.name} to ${node.name}`)
	if (testIn(old.requires) !== test) lines.push(test ? `${node.name}, new test: ${test}${sayFrom(node)}` : `${node.name} loses its test`)
	else if (test && (old.wrote?.from ?? '') !== (node.wrote?.from ?? '')) lines.push(`${node.name}, where its test is from: ${node.wrote?.from || 'no source'}${old.wrote?.from ? ` (was ${old.wrote.from})` : ''}`)
	if (JSON.stringify(asks(old.requires)) !== JSON.stringify(asks(node.requires))) lines.push(`${node.name} comes after ${after || 'nothing'}`)
	else if (old.requires !== node.requires && testIn(old.requires) === test) lines.push(`${node.name} asks for something else: ${node.requires.replace(/\s*\n\s*/g, ' ')}`)
	if ((old.about ?? '') !== (node.about ?? '')) lines.push(`${node.name}, what it is: ${node.about}`)
	if (old.kind !== node.kind) lines.push(`${node.name} becomes a ${node.kind}`)
	if (old.icon !== node.icon || old.sector !== node.sector || old.ring !== node.ring) lines.push(`${node.name} is drawn differently`)
	return lines
}

export function applyTreePlan(def: TreeDef, plan: TreePlan): void {
	upsertNodeDefs(def.treeId, plan.put)
	removeNodeDefs(new Map([[def.treeId, plan.remove]]))
	updateTreeMeta(def.treeId, plan.meta)
}
