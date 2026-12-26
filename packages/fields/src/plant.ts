import { linkSkill } from '@lifeboard/library'
import { getBoardBridge, runOperation } from '@lifeboard/node-kit'
import { chooseField, editSkill, practiceFields } from '@lifeboard/practice'
import { freeTreeId, getTreeDef, slug, updateTreeMeta, upsertNodeDefs, type NodeDef } from '@lifeboard/skill-tree'
import { parse, stringify } from 'yaml'
import { areaInWork, fieldDrafts, type AnyPart, type DraftArea, type DraftTier, type FieldDraft, type Said } from './draft'

/**
 * Making the draft a tree. The first area approved makes it whole: the field in the middle, every area
 * around it, every tier outward as the test that ends it, and the skills of that one area. Each area
 * approved after adds its skills. It touches only what it adds, so changes made to the tree since stay.
 */

const NO_TEST = 'Three skills of this tier, picked at random, nine clean of the first ten on each'

const requires = (after: readonly string[], test?: string): string =>
	stringify([...(after.length ? [{ node: [...after] }] : []), ...(test === undefined ? [] : [{ manual: test }])], { flowCollectionPadding: true, lineWidth: 0 }).trim()

const node = (nodeId: string, name: string, kind: string, needs: string, test?: Said): NodeDef => ({
	nodeId,
	name,
	kind,
	icon: '',
	sector: '',
	ring: '',
	requires: needs,
	...(test?.text && test.by === 'claude' ? { wrote: { test: test.text, from: test.from } } : {}),
})

/** The skills of a tier nothing else in it comes after: what its test waits for. */
const endsOf = (tier: DraftTier): string[] => {
	const followed = new Set(tier.skills.map((s) => s.after))
	return tier.skills.filter((s) => !followed.has(s.id)).map((s) => s.nodeId)
}

/** The draft with a node id for every part that has none, its name's, unlike any other in the tree. */
export function withNodeIds(draft: FieldDraft, treeId: string): FieldDraft {
	const taken = new Set([`${treeId}/root`, ...(getTreeDef(treeId)?.nodes.map((n) => n.nodeId) ?? [])])
	const id = <T extends AnyPart>(p: T, otherwise: string): T => {
		if (p.nodeId) return p
		const base = `${treeId}/${slug(p.name).replace(/\//g, '-') || otherwise}`
		let nodeId = base
		for (let n = 2; taken.has(nodeId); n++) nodeId = `${base}-${n}`
		taken.add(nodeId)
		return { ...p, nodeId }
	}
	return { ...draft, treeId, areas: draft.areas.map((a) => ({ ...id(a, 'area'), tiers: a.tiers.map((t) => ({ ...id(t, 'tier'), skills: t.skills.map((s) => id(s, 'skill')) })) })) }
}

/** The nodes of an area: itself, its tiers' tests and, once they are approved, its skills. */
export function areaNodes(area: DraftArea, treeId: string, skills: boolean): NodeDef[] {
	const out: NodeDef[] = [node(area.nodeId, area.name, 'skill', requires([`${treeId}/root`]))]
	let before = area.nodeId
	const byId = new Map(area.tiers.flatMap((t) => t.skills.map((s) => [s.id, s.nodeId] as const)))
	for (const tier of area.tiers) {
		if (skills) {
			for (const s of tier.skills) out.push(node(s.nodeId, s.name, s.theory ? 'theory' : 'skill', requires([byId.get(s.after) ?? before], s.test.text), s.test))
		}
		out.push(node(tier.nodeId, tier.name, 'keystone', requires(skills && tier.skills.length ? endsOf(tier) : [before], tier.test.text || NO_TEST), tier.test))
		before = tier.nodeId
	}
	return out
}

/** Puts the area being drafted in the tree, making the tree if this is the first. The draft goes with its last area. */
export function plant(draft: FieldDraft): { treeId: string; area: DraftArea } | null {
	const chosen = areaInWork(draft)
	if (!chosen) return null
	const fresh = !getTreeDef(draft.treeId) || !!getTreeDef(draft.treeId)?.deleted
	const treeId = fresh ? freeTreeId(draft.name) : draft.treeId
	const named = withNodeIds(fresh ? { ...draft, areas: draft.areas.map(forgetNodes) } : draft, treeId)
	const area = named.areas.find((a) => a.id === chosen.id)!
	if (fresh) {
		// Its nodes first: an empty tree is never seen, not for a moment.
		upsertNodeDefs(treeId, [node(`${treeId}/root`, named.name.trim(), 'root', ''), ...named.areas.flatMap((a) => areaNodes(a, treeId, a.planted || a.id === area.id))])
		updateTreeMeta(treeId, { name: named.name.trim(), goal: named.name.trim(), draft: '', deleted: false })
	} else {
		const had = new Map(getTreeDef(treeId)!.nodes.map((n) => [n.nodeId, n]))
		upsertNodeDefs(
			treeId,
			areaNodes(area, treeId, true).map((n) => {
				const old = had.get(n.nodeId)
				// A tier's test waits for its skills now. Its name and words may have been changed since.
				return old ? { ...old, requires: n.kind === 'keystone' ? waitingFor(n.requires, old.requires) : old.requires } : n
			})
		)
	}
	for (const p of [area, ...area.tiers, ...area.tiers.flatMap((t) => t.skills)]) if (p.link) linkSkill(p.nodeId, p.link)
	for (const s of area.tiers.flatMap((t) => t.skills)) {
		const steps = s.drill.text.split('\n').map((line) => line.trim()).filter(Boolean)
		if (steps.length) editSkill(s.nodeId, { drill: { steps, from: s.drill.from, by: s.drill.by === 'claude' && s.drill.from ? 'source' : s.drill.by } })
	}
	if (!practiceFields.one(treeId)) practiceFields.put({ id: treeId, at: Date.now() })
	chooseField(treeId)
	const areas = named.areas.map((a) => (a.id === area.id ? { ...a, planted: true } : a))
	if (areas.every((a) => a.planted)) fieldDrafts.remove(draft.id)
	else fieldDrafts.put({ ...named, areas, area: '', stop: 3, reached: 3 })
	return { treeId, area }
}

/** The old requirements, waiting for the nodes the new ones name. */
function waitingFor(next: string, old: string): string {
	const lines = (source: string) => (parse(source) as Record<string, unknown>[] | null) ?? []
	return stringify([...lines(next).filter((l) => 'node' in l), ...lines(old).filter((l) => !('node' in l))], { flowCollectionPadding: true, lineWidth: 0 }).trim()
}

/** Its tree was deleted: every part gets a node anew. */
const forgetNodes = (area: DraftArea): DraftArea => ({ ...area, nodeId: '', tiers: area.tiers.map((t) => ({ ...t, nodeId: '', skills: t.skills.map((s) => ({ ...s, nodeId: '' })) })) })

/** A new board, showing the tree. */
export async function showOnBoard(treeId: string): Promise<void> {
	const boards = getBoardBridge()
	const tree = getTreeDef(treeId)
	if (!boards || !tree) return
	const board = await boards.create(tree.name || treeId)
	const editor = await boards.open(board.id)
	if (!editor) return
	await runOperation('skill.tree.show', { editor, boards }, { tree: treeId })
	editor.zoomToFit()
	// Again once the board has said what its bars cover.
	setTimeout(() => editor.zoomToFit(), 150)
}
