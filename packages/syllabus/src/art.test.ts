import { describe, expect, it } from 'vitest'
import artYaml from '../../../syllabi/art.yaml?raw'
import { parentsOf, parseRequirements } from '@lifeboard/skill-tree'
import { parseSyllabus, type DocItem } from './syllabusYaml'

/** syllabi/art.yaml: it parses, every tag, exercise and module names a skill, and every skill is reached from the middle. */
describe('syllabi/art.yaml', () => {
	const result = parseSyllabus(artYaml)
	if (!result.ok) throw new Error(result.errors.slice(0, 20).join('\n'))
	const doc = result.doc
	const tree = doc.trees[0]!
	const ids = new Set(tree.nodes.map((n) => n.nodeId))
	const flat = (items: DocItem[]): DocItem[] => items.flatMap((i) => [i, ...flat(i.children)])

	it('has one track named as its tree', () => {
		expect(doc.tracks).toHaveLength(1)
		expect(tree.name).toBe(doc.tracks[0]!.name)
	})

	it('tags only skills that exist', () => {
		for (const item of flat(doc.tracks[0]!.items)) for (const tag of item.tags) expect(ids.has(tag), `${item.title} → ${tag}`).toBe(true)
	})

	it('reaches every node from the middle, with locks that parse', () => {
		const root = tree.nodes.find((n) => n.kind === 'root')!.nodeId
		const reached = new Set([root])
		for (let grew = true; grew; ) {
			grew = false
			for (const node of tree.nodes) {
				const pre = parentsOf(node)
				if (!reached.has(node.nodeId) && pre.length && pre.every((p) => reached.has(p))) {
					reached.add(node.nodeId)
					grew = true
				}
			}
		}
		expect([...ids].filter((id) => !reached.has(id))).toEqual([])
		for (const node of tree.nodes) expect(parseRequirements(node.requires).ok, node.nodeId).toBe(true)
	})

	it('gives every skill one exercise, and no skill two', () => {
		const count = new Map<string, number>()
		for (const e of doc.exercises) count.set(e.skill, (count.get(e.skill) ?? 0) + 1)
		const skills = tree.nodes.filter((n) => n.kind !== 'root' && n.kind !== 'pillar')
		expect(skills.filter((n) => count.get(n.nodeId) !== 1).map((n) => n.nodeId)).toEqual([])
	})

	it('gives every exercise a skill of the tree', () => {
		expect(doc.exercises.length).toBeGreaterThan(0)
		for (const e of doc.exercises) {
			expect(ids.has(e.skill), `${e.id} → ${e.skill}`).toBe(true)
			for (const u of e.uses) expect(ids.has(u), `${e.id} uses ${u}`).toBe(true)
		}
		console.log(`${tree.nodes.length} nodes, ${doc.exercises.length} exercises, ${flat(doc.tracks[0]!.items).length} items`)
	})

	it('says four different things for the four answers of every exercise', () => {
		for (const e of doc.exercises) expect(new Set(Object.values(e.results).filter(Boolean)).size, e.id).toBe(4)
	})

	it('builds modules of five to eight skills from exercises that exist', () => {
		const exercises = new Set(doc.exercises.map((e) => e.id))
		expect(doc.modules.length).toBeGreaterThan(0)
		for (const m of doc.modules) {
			expect(m.skills.length, m.id).toBeGreaterThanOrEqual(5)
			expect(m.skills.length, m.id).toBeLessThanOrEqual(8)
			for (const id of m.skills) expect(ids.has(id), `${m.id} → ${id}`).toBe(true)
			for (const step of m.routine) if ('exercise' in step) expect(exercises.has(step.exercise), `${m.id} → ${step.exercise}`).toBe(true)
		}
	})
})
