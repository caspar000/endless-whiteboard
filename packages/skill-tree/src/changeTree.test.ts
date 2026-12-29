import { beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { applyTreePlan, planTreeChange, type TreePlan } from './changeTree'
import { getTreeDef, replaceTreeDefs, updateTreeMeta, upsertNodeDefs } from './treeDefs'
import { asWritten, parseTrees } from './treeYaml'

const node = (id: string, requires: string, kind = 'skill') => ({ nodeId: `cards/${id}`, name: id, kind, icon: '', sector: '', ring: '', requires })

beforeEach(() =>
	replaceTreeDefs({
		cards: {
			treeId: 'cards',
			name: 'Cards',
			nodes: [node('root', '', 'root'), node('Grip', '- node: [cards/root]\n- manual: Ten clean'), node('pass', '- node: [cards/Grip]\n- manual: Ten clean')],
		},
	})
)
const plan = (yaml: string) => planTreeChange(getTreeDef('cards')!, yaml)

it('a tree the agent imports has its tests marked as the agent’s, with the source it names', () => {
	const trees = parseTrees({ tree: parse('id: draw\nname: Drawing\nnodes:\n  - { id: root, name: Drawing, kind: root }\n  - { id: line, name: Lines, source: "Dodson, p. 9", requires: [{ manual: Ten lines }] }\n  - { id: box, name: Boxes, requires: [{ manual: Ten boxes }] }') }, 'draw', [])
	expect(asWritten(trees)[0]!.nodes.map((n) => n.wrote)).toEqual([undefined, { test: 'Ten lines', from: 'Dodson, p. 9' }, { test: 'Ten boxes', from: '' }])
})

describe('a change to a tree', () => {
	it('is said in words, then made', () => {
		const p = plan(`
add: [{ id: riffle, name: Riffle Pass, requires: [{ node: [pass] }, { manual: Ten quiet }] }]
change: [{ id: pass, name: Classic Pass, test: Ten with no flash, source: "Card College 3, p. 495" }]`) as TreePlan
		expect(p.lines).toEqual(['Add Riffle Pass, after Classic Pass. Test: Ten quiet (not from a source)', 'Rename pass to Classic Pass', 'Classic Pass, new test: Ten with no flash (Card College 3, p. 495)'])
		expect(getTreeDef('cards')!.nodes).toHaveLength(3)
		applyTreePlan(getTreeDef('cards')!, p)
		expect(getTreeDef('cards')!.nodes.map((n) => n.name)).toEqual(['root', 'Grip', 'Classic Pass', 'Riffle Pass'])
		expect(getTreeDef('cards')!.nodes[2]!.requires).toContain('Ten with no flash')
		expect(getTreeDef('cards')!.nodes[2]!.requires).toContain('cards/Grip')
		expect(getTreeDef('cards')!.nodes.map((n) => n.wrote?.from)).toEqual([undefined, undefined, 'Card College 3, p. 495', ''])
	})

	it('says what a skill is, and keeps it through later edits', () => {
		applyTreePlan(getTreeDef('cards')!, plan('change: [{ id: pass, about: The halves trade places unseen. }]') as TreePlan)
		expect((plan('change: [{ id: pass, about: Another. }]') as TreePlan).lines).toEqual(['pass, what it is: Another.'])
		upsertNodeDefs('cards', [node('pass', '- node: [cards/Grip]')])
		expect(getTreeDef('cards')!.nodes[2]!.about).toBe('The halves trade places unseen.')
	})

	it('corrects a source on its own, and leaves the test', () => {
		applyTreePlan(getTreeDef('cards')!, plan('change: [{ id: pass, test: Ten quiet, source: "Card College 3, p. 495" }]') as TreePlan)
		const p = plan('change: [{ id: pass, source: "Card College 3, p. 501" }]') as TreePlan
		expect(p.lines).toEqual(['pass, where its test is from: Card College 3, p. 501 (was Card College 3, p. 495)'])
		const { requires } = getTreeDef('cards')!.nodes[2]!
		applyTreePlan(getTreeDef('cards')!, p)
		expect(getTreeDef('cards')!.nodes[2]).toMatchObject({ requires, wrote: { test: 'Ten quiet', from: 'Card College 3, p. 501' } })
		expect(plan('change: [{ id: pass, source: "Card College 3, p. 501" }]')).toEqual({ errors: ['Nothing would change.'] })
		expect((plan('change: [{ id: pass, source: "" }]') as TreePlan).lines).toEqual(['pass, where its test is from: no source (was Card College 3, p. 501)'])
	})

	it('is refused with every reason, before anyone is asked', () => {
		expect(plan('change: [{ id: nope, name: X }]\nremove: [pass]')).toEqual({ errors: ['cards/nope is not in Cards'] })
		expect(plan('add: [{ id: pass, name: Again }]')).toEqual({ errors: ['cards/pass is in the tree already: put it under change'] })
		expect(plan('add: [{ id: x, name: X, requires: [{ node: [gone] }] }]')).toEqual({ errors: ['cards/x asks for cards/gone, which is no node'] })
		expect(plan('nodes: []')).toEqual({ errors: ['"nodes" is not add, change, remove or tree'] })
		expect(plan('change: [{ id: pass, name: pass }]')).toEqual({ errors: ['Nothing would change.'] })
	})

	it('takes a node out only when nothing left asks for it', () => {
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', '', 'root'), node('a', '- node: [cards/root]'), node('b', '- node: [cards/a]')] } })
		expect(plan('remove: [a]')).toEqual({ errors: ['cards/b still ask for cards/a: change what they require too'] })
		const p = plan('remove: [a]\nchange: [{ id: b, requires: [{ node: [root] }] }]') as TreePlan
		expect(p.lines).toEqual(['b comes after root', 'Take out a'])
		applyTreePlan(getTreeDef('cards')!, p)
		expect(getTreeDef('cards')!.nodes.map((n) => n.nodeId)).toEqual(['cards/root', 'cards/b'])
	})

	it('renames the tree, and leaves a node another tree hangs from', () => {
		const p = plan('tree: { name: Card Work, sectors: [Grips, Passes] }') as TreePlan
		expect(p.lines).toEqual(['Rename the tree Cards to Card Work', "The tree's sectors: Grips, Passes"])
		applyTreePlan(getTreeDef('cards')!, p)
		expect(getTreeDef('cards')).toMatchObject({ name: 'Card Work', sectors: 'Grips, Passes' })
		expect(plan('tree: { id: other }')).toEqual({ errors: ['tree: id is not name, goal, sectors or rings'] })

		upsertNodeDefs('flips', [{ ...node('root', '', 'root'), nodeId: 'flips/root' }])
		updateTreeMeta('flips', { name: 'Flips', mounts: ['cards/pass'] })
		expect(plan('remove: [pass]')).toEqual({ errors: ['Flips hangs from cards/pass: move it first with skill.tree.mount'] })
	})
})
