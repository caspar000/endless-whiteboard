import { librarySources, placesOf } from '@lifeboard/library'
import { getOperation, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { practisedSkills } from '@lifeboard/practice'
import { getTreeDef, replaceTreeDefs, treeStatus, upsertNodeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { blankDraft, dropPart, fieldDrafts, isMade, missingAt, movePart, newArea, newSkill, newTier, type FieldDraft } from './draft'
import { fieldOperations } from './operations'
import { plant } from './plant'

for (const op of fieldOperations) if (!getOperation(op.id)) registerOperation(op)
setBoardBridge({ list: async () => [], open: async () => null, editorFor: () => null } as unknown as BoardBridge)
const run = (id: string, args: object = {}) => runForAgent(id, { editor: null } as OperationContext, args)
const error = async (args: object) => {
	const result = await run('field.write', args)
	return result.ok ? '' : result.error
}
const draft = () => fieldDrafts.all()[0]!
const at = (stop: FieldDraft['stop']) => fieldDrafts.put({ ...draft(), stop, reached: stop })

beforeEach(() => {
	fieldDrafts.replace({})
	replaceTreeDefs({})
	librarySources.replace({ loomis: { id: 'loomis', kind: 'book', title: 'Fun with a Pencil', fileSrc: 'asset:x', format: 'pdf', at: 1 } } as never)
})

const AREAS = JSON.stringify([
	{ name: 'Line', link: '#/library/read/loomis/12', tiers: [{ name: 'Straight Lines', link: '#/library/read/loomis/14-15' }, { name: 'Line Weight' }] },
	{ name: 'Form', tiers: [{ name: 'Boxes' }] },
])

describe('a draft the agent writes', () => {
	it('goes one stop at a time, and says what is from a source', async () => {
		expect(await error({ areas: AREAS })).toMatch('No field is being drafted')
		await run('field.start', { name: 'Drawing', sources: ['loomis'] })
		expect(await error({ areas: '[{"name":"Line","tiers":[{"name":"Straight Lines","test":"Ten lines"}]}]' })).toMatch('tests come at the next stop')
		expect(await error({ areas: '[{"name":"Line","link":"#/library/read/gone/3"}]' })).toMatch('opens nothing')
		expect(await error({ areas: AREAS })).toBe('')
		const [line, form] = draft().areas
		expect(line).toMatchObject({ name: 'Line', by: 'claude', from: 'Fun with a Pencil, p. 12' })
		expect([line, form, ...line!.tiers].map((p) => isMade(p!))).toEqual([false, true, false, true])

		at(2)
		const [straight] = line!.tiers
		expect(await error({ areas: JSON.stringify([{ id: line!.id, tiers: [{ id: straight!.id, test: 'Ten lines between two dots', testLink: '#/library/read/loomis/14' }] }]) })).toBe('')
		expect(draft().areas[0]!.tiers[0]).toMatchObject({ name: 'Straight Lines', from: 'Fun with a Pencil, p. 14–15', test: { by: 'claude', from: 'Fun with a Pencil, p. 14' } })
		expect(draft().areas[0]!.tiers).toHaveLength(2)

		at(3)
		expect(await error({ areas: JSON.stringify([{ id: form!.id, tiers: [{ id: form!.tiers[0]!.id, skills: [{ name: 'Box' }] }] }]) })).toMatch('only Line is being drafted now')
	})

	it('answers the comments on what it changes, and keeps what it leaves out', async () => {
		await run('field.start', { name: 'Drawing' })
		await run('field.write', { areas: AREAS })
		const [line, form] = draft().areas
		fieldDrafts.put({ ...draft(), areas: [{ ...line!, notes: ['Call it Marks'] }, form!] })
		await run('field.write', { areas: JSON.stringify([{ id: line!.id, name: 'Marks' }]), remove: [form!.tiers[0]!.id] })
		expect(draft().areas.map((a) => [a.name, a.notes.length, a.tiers.length])).toEqual([['Marks', 0, 2], ['Form', 0, 0]])
		expect(missingAt(draft())).toBe('Form has no tiers yet.')
	})

	it('refuses skills that wait for each other', async () => {
		await run('field.start', { name: 'Drawing' })
		await run('field.write', { areas: '[{"name":"Line","tiers":[{"name":"One"}]}]' })
		at(3)
		const area = draft().areas[0]!
		const skills = (a: string, b: string) => JSON.stringify([{ id: area.id, tiers: [{ id: area.tiers[0]!.id, skills: [{ name: 'A', test: 'Ten', after: a }, { name: 'B', test: 'Ten', after: b }] }] }])
		expect(await error({ areas: skills('B', 'A') })).toMatch('comes after itself')
		expect(await error({ areas: skills('', 'Nope') })).toMatch('no skill of Line')
		expect(await error({ areas: skills('', 'A') })).toBe('')
	})
})

describe('editing a draft', () => {
	const areas = () => {
		const [a, b, c] = [newSkill('A', { id: 'a' }), newSkill('B', { id: 'b', after: 'a' }), newSkill('C', { id: 'c', after: 'b' })]
		return [newArea('One', { id: 'one', tiers: [newTier('T1', { id: 't1', skills: [a, b] }), newTier('T2', { id: 't2', skills: [c] })] }), newArea('Two', { id: 'two', tiers: [newTier('T3', { id: 't3' })] })]
	}
	const names = (list: ReturnType<typeof areas>) => list.map((x) => `${x.name}: ${x.tiers.map((t) => `${t.name}(${t.skills.map((s) => s.name).join('')})`).join(' ')}`)

	it('moves a tier past the end of its area into the next, and a skill into the next tier', () => {
		expect(names(movePart(areas(), 't2', 1))).toEqual(['One: T1(AB)', 'Two: T2(C) T3()'])
		expect(names(movePart(areas(), 't1', 1))).toEqual(['One: T2(C) T1(AB)', 'Two: T3()'])
		expect(names(movePart(areas(), 'b', 1))).toEqual(['One: T1(A) T2(BC)', 'Two: T3()'])
		expect(names(movePart(areas(), 'a', -1))).toEqual(names(areas()))
		expect(names(movePart(areas(), 'two', -1))[0]).toMatch('Two')
	})

	it('hangs what came after a deleted skill from what it came after', () => {
		const left = dropPart(areas(), 'b')
		expect(left[0]!.tiers[1]!.skills[0]!.after).toBe('a')
		expect(dropPart(areas(), 't1')[0]!.tiers[0]!.skills[0]!.after).toBe('')
	})
})

describe('approving an area', () => {
	const test = (text: string) => ({ text, by: 'claude' as const, from: '' })
	const make = (): FieldDraft => ({
		...blankDraft(),
		name: 'Drawing',
		stop: 3,
		reached: 3,
		areas: [
			newArea('Line', {
				tiers: [
					newTier('Straight Lines', { test: test('Ten lines'), skills: [newSkill('Dots', { id: 'dots', test: test('Ten dots'), link: '#/library/read/loomis/14', drill: { text: 'Slow\nFast', by: 'claude', from: 'Fun with a Pencil' } }), newSkill('Arcs', { after: 'dots', test: test('Ten arcs') })] }),
					newTier('Line Weight', { skills: [newSkill('Pressure', { test: test('Ten strokes') })] }),
				],
			}),
			newArea('Form', { tiers: [newTier('Boxes', { test: test('Ten boxes'), skills: [] })] }),
		],
	})

	it('makes one tree from the middle, with that area ready to practise', () => {
		fieldDrafts.put(make())
		const { treeId } = plant(draft())!
		expect(treeId).toBe('drawing')
		const status = treeStatus(null, treeId)
		const states = Object.fromEntries(getTreeDef(treeId)!.nodes.map((n) => [n.name, status.get(n.nodeId)!.state]))
		expect(states).toEqual({ Drawing: 'unlocked', Line: 'unlocked', Dots: 'available', Arcs: 'locked', 'Straight Lines': 'locked', Pressure: 'locked', 'Line Weight': 'locked', Form: 'unlocked', Boxes: 'available' })
		expect(practisedSkills().get('drawing/straight-lines')?.type).toBe('physical')
		expect(getTreeDef(treeId)!.nodes.find((n) => n.name === 'Dots')!.wrote).toEqual({ test: 'Ten dots', from: '' })
		expect(placesOf('drawing/dots').map((p) => [p.name, p.from])).toEqual([['Fun with a Pencil', 14]])
	})

	it('adds the next area without undoing what was changed since, and ends with the last', () => {
		fieldDrafts.put(make())
		const { treeId } = plant(draft())!
		const boxes = getTreeDef(treeId)!.nodes.find((n) => n.name === 'Boxes')!
		upsertNodeDefs(treeId, [{ ...boxes, name: 'Crates' }])
		const form = draft().areas[1]!
		fieldDrafts.put({ ...draft(), areas: [draft().areas[0]!, { ...form, tiers: [{ ...form.tiers[0]!, skills: [newSkill('Cube', { test: test('Ten cubes') })] }] }] })
		plant(draft())
		const nodes = getTreeDef(treeId)!.nodes
		expect(nodes).toHaveLength(10)
		expect(nodes.find((n) => n.nodeId === boxes.nodeId)).toMatchObject({ name: 'Crates' })
		expect(nodes.find((n) => n.nodeId === boxes.nodeId)!.requires).toMatch(/drawing\/cube[\s\S]*Ten boxes/)
		expect(fieldDrafts.all()).toHaveLength(0)
	})
})
