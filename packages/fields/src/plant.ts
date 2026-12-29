import { linkSkill } from '@lifeboard/library'
import { getBoardBridge, runOperation } from '@lifeboard/node-kit'
import { chooseField, editSkill, practiceFields, skillNotes } from '@lifeboard/practice'
import { freeTreeId, getTreeDef, slug, updateTreeMeta, upsertNodeDefs, type NodeDef } from '@lifeboard/skill-tree'
import { stringify } from 'yaml'
import { areaInWork, fieldDrafts, type AnyPart, type DraftArea, type FieldDraft, type Said } from './draft'

/**
 * Making the draft a tree. The first area approved makes it whole: the field in the middle, every area
 * around it, and the skills of that one area. Each area approved after adds its skills. It touches only what
 * it adds, so changes made to the tree since stay.
 */

const requires = (after: string, test?: string): string =>
	stringify([{ node: [after] }, ...(test === undefined ? [] : [{ manual: test }])], { flowCollectionPadding: true, lineWidth: 0 }).trim()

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
	return { ...draft, treeId, areas: draft.areas.map((a) => ({ ...id(a, 'area'), skills: a.skills.map((s) => id(s, 'skill')) })) }
}

/** The nodes of an area: itself, a pillar since it has a rank and no practice of its own, and its skills once they are approved. */
export function areaNodes(area: DraftArea, treeId: string, skills: boolean): NodeDef[] {
	const byId = new Map(area.skills.map((s) => [s.id, s.nodeId]))
	return [
		node(area.nodeId, area.name, 'pillar', requires(`${treeId}/root`)),
		...(skills ? area.skills.map((s) => node(s.nodeId, s.name, s.theory ? 'theory' : 'skill', requires(byId.get(s.after) ?? area.nodeId, s.test.text), s.test)) : []),
	]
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
			areaNodes(area, treeId, true).map((n) => had.get(n.nodeId) ?? n)
		)
	}
	for (const p of [...(fresh ? named.areas : [area]), ...area.skills]) {
		if (p.link) linkSkill(p.nodeId, p.link)
		// What you wrote on the tree since stays.
		if (p.about.trim() && !skillNotes(p.nodeId).about) editSkill(p.nodeId, { about: p.about.trim(), aboutBy: p.by, aboutFrom: p.from })
	}
	for (const s of area.skills) {
		const steps = s.drill.text.split('\n').map((line) => line.trim()).filter(Boolean)
		if (steps.length) editSkill(s.nodeId, { drill: { steps, from: s.drill.from, by: s.drill.by === 'claude' && s.drill.from ? 'source' : s.drill.by } })
	}
	if (!practiceFields.one(treeId)) practiceFields.put({ id: treeId, at: Date.now() })
	chooseField(treeId)
	const areas = named.areas.map((a) => (a.id === area.id ? { ...a, planted: true } : a))
	if (areas.every((a) => a.planted)) fieldDrafts.remove(draft.id)
	else fieldDrafts.put({ ...named, areas, area: '', stop: 2, reached: 2 })
	return { treeId, area }
}

/** Its tree was deleted: every part gets a node anew. */
const forgetNodes = (area: DraftArea): DraftArea => ({ ...area, nodeId: '', skills: area.skills.map((s) => ({ ...s, nodeId: '' })) })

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
