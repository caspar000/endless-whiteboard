import { librarySources, placesOf } from '@lifeboard/library'
import { getOperation, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { aboutOf, practisedSkills, rankedIn } from '@lifeboard/practice'
import { getTreeDef, replaceTreeDefs, treeStatus, upsertNodeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { blankDraft, dropPart, fieldDrafts, isMade, missingAt, movePart, newArea, newSkill, STEPS, type FieldDraft } from './draft'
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
	{ name: 'Line', about: 'Marks that land where you meant them.', link: '#/library/read/loomis/12' },
	{ name: 'Form' },
])

describe('a draft the agent writes', () => {
	it('goes one stop at a time, and says what is from a source', async () => {
		expect(await error({ areas: AREAS })).toMatch('No field is being drafted')
		await run('field.start', { name: 'Drawing', sources: ['loomis'] })
		expect(await error({ areas: '[{"name":"Line","skills":[{"name":"Dots","step":"Basics"}]}]' })).toMatch('skills come at the next stop')
		expect(await error({ areas: '[{"name":"Line","link":"#/library/read/gone/3"}]' })).toMatch('opens nothing')
		expect(await error({ areas: AREAS })).toBe('')
		const [line, form] = draft().areas
		expect(line).toMatchObject({ name: 'Line', about: 'Marks that land where you meant them.', by: 'claude', from: 'Fun with a Pencil, p. 12' })
		expect([line, form].map((p) => isMade(p!))).toEqual([false, true])

		at(2)
		const skills = (id: string, ...list: object[]) => JSON.stringify([{ id, skills: list }])
		expect(await error({ areas: skills(form!.id, { name: 'Box', step: 'Basics' }) })).toMatch('only Line is being drafted now')
		expect(await error({ areas: skills(line!.id, { name: 'Dots' }) })).toMatch('step is one of Basics, Whole Tasks')
		expect(await error({ areas: skills(line!.id, { name: 'Contour', step: 'whole tasks' }) })).toBe('')
		expect(await error({ areas: skills(line!.id, { name: 'Dots', step: 'Basics', test: 'Ten lines', testLink: '#/library/read/loomis/14' }) })).toBe('')
		expect(draft().areas[0]!.skills).toMatchObject([{ name: 'Dots', step: 0, test: { by: 'claude', from: 'Fun with a Pencil, p. 14' } }, { name: 'Contour', step: 1 }])
	})

	it('keeps a skill in one area only', async () => {
		await run('field.start', { name: 'Drawing' })
		await run('field.write', { areas: AREAS })
		const [line, form] = draft().areas
		fieldDrafts.put({ ...draft(), stop: 2, areas: [{ ...line!, planted: true, skills: [newSkill('Boxes')] }, form!] })
		expect(await error({ areas: JSON.stringify([{ id: form!.id, skills: [{ name: 'boxes', step: 'Basics' }] }]) })).toMatch('is in Line already')
	})

	it('answers the comments on what it changes, and keeps what it leaves out', async () => {
		await run('field.start', { name: 'Drawing' })
		expect(missingAt(draft())).toBe('Add an area first.')
		await run('field.write', { areas: AREAS })
		const [line, form] = draft().areas
		fieldDrafts.put({ ...draft(), areas: [{ ...line!, notes: ['Call it Marks'] }, form!] })
		await run('field.write', { areas: JSON.stringify([{ id: line!.id, name: 'Marks' }]), remove: [form!.id] })
		expect(draft().areas).toMatchObject([{ name: 'Marks', notes: [], about: 'Marks that land where you meant them.' }])
		at(2)
		expect(missingAt(draft())).toBe('Marks has no skills yet.')
	})

	it('refuses skills that wait for each other', async () => {
		await run('field.start', { name: 'Drawing' })
		await run('field.write', { areas: '[{"name":"Line"}]' })
		at(2)
		const area = draft().areas[0]!
		const skills = (a: string, b: string) => JSON.stringify([{ id: area.id, skills: [{ name: 'A', step: 'Basics', test: 'Ten', after: a }, { name: 'B', step: 'Basics', test: 'Ten', after: b }] }])
		expect(await error({ areas: skills('B', 'A') })).toMatch('comes after itself')
		expect(await error({ areas: skills('', 'Nope') })).toMatch('no skill of Line')
		expect(await error({ areas: skills('', 'A') })).toBe('')
	})

	it('is read from the time an area had tiers, each a stop of its own', () => {
		const skill = (name: string) => ({ id: name, name, test: { text: 'Ten' } })
		fieldDrafts.replace({ old: { id: 'old', name: 'Drawing', stop: 3, reached: 3, areas: [{ id: 'line', name: 'Line', tiers: [{ id: 't1', name: 'One', skills: [skill('a')] }, { id: 't2', name: 'Two', skills: [skill('b')] }] }] } } as never)
		expect(draft()).toMatchObject({ stop: 2, reached: 2, areas: [{ skills: [{ name: 'a', step: 0 }, { name: 'b', step: 1 }] }] })
	})
})

describe('editing a draft', () => {
	const areas = () => [
		newArea('One', { id: 'one', skills: [newSkill('A', { id: 'a' }), newSkill('B', { id: 'b', after: 'a' }), newSkill('C', { id: 'c', step: 1, after: 'b' })] }),
		newArea('Two', { id: 'two' }),
	]
	const names = (list: ReturnType<typeof areas>) => list.map((x) => `${x.name}: ${x.skills.map((s) => `${s.name}${s.step}`).join(' ')}`)

	it('moves a skill past the end of its step into the next', () => {
		expect(names(movePart(areas(), 'a', 1))[0]).toBe('One: B0 A0 C1')
		expect(names(movePart(areas(), 'b', 1))[0]).toBe('One: A0 B1 C1')
		expect(names(movePart(areas(), 'c', -1))[0]).toBe('One: A0 B0 C0')
		expect(names(movePart(areas(), 'a', -1))).toEqual(names(areas()))
		expect(names(movePart(areas(), 'two', -1))[0]).toMatch('Two')
		const last = areas().map((a) => ({ ...a, skills: a.skills.map((s) => ({ ...s, step: STEPS.length - 1 })) }))
		expect(movePart(last, 'c', 1)).toEqual(last)
	})

	it('hangs what came after a deleted skill from what it came after', () => {
		expect(dropPart(areas(), 'b')[0]!.skills.map((s) => s.after)).toEqual(['', 'a'])
		expect(dropPart(areas(), 'one').map((a) => a.id)).toEqual(['two'])
	})
})

describe('approving an area', () => {
	const test = (text: string) => ({ text, by: 'claude' as const, from: '' })
	const make = (): FieldDraft => ({
		...blankDraft(),
		name: 'Drawing',
		stop: 2,
		reached: 2,
		areas: [
			newArea('Line', {
				about: 'Marks that land where you meant them.',
				skills: [
					newSkill('Dots', { id: 'dots', about: 'A line between two points.', by: 'claude', test: test('Ten dots'), link: '#/library/read/loomis/14', drill: { text: 'Slow\nFast', by: 'claude', from: 'Fun with a Pencil' } }),
					newSkill('Arcs', { after: 'dots', test: test('Ten arcs') }),
					newSkill('Pressure', { step: 1, test: test('Ten strokes') }),
				],
			}),
			newArea('Form', { about: 'Solids.' }),
		],
	})

	it('makes one tree from the middle, with that area ready to practise', () => {
		fieldDrafts.put(make())
		const { treeId } = plant(draft())!
		expect(treeId).toBe('drawing')
		const status = treeStatus(null, treeId)
		const states = Object.fromEntries(getTreeDef(treeId)!.nodes.map((n) => [n.name, status.get(n.nodeId)!.state]))
		expect(states).toEqual({ Drawing: 'unlocked', Line: 'unlocked', Dots: 'available', Arcs: 'locked', Pressure: 'available', Form: 'unlocked' })
		expect(getTreeDef(treeId)!.nodes.map((n) => n.kind)).toEqual(['root', 'pillar', 'skill', 'skill', 'skill', 'pillar'])
		expect(practisedSkills().get('drawing/dots')?.type).toBe('physical')
		expect(rankedIn('drawing/line')).toHaveLength(3)
		expect(aboutOf('drawing/dots')).toEqual({ about: 'A line between two points.', by: 'claude', from: '' })
		expect(aboutOf('drawing/form').about).toBe('Solids.')
		expect(getTreeDef(treeId)!.nodes.find((n) => n.name === 'Dots')!.wrote).toEqual({ test: 'Ten dots', from: '' })
		expect(placesOf('drawing/dots').map((p) => [p.name, p.from])).toEqual([['Fun with a Pencil', 14]])
	})

	it('adds the next area without undoing what was changed since, and ends with the last', () => {
		fieldDrafts.put(make())
		const { treeId } = plant(draft())!
		const [line, form] = getTreeDef(treeId)!.nodes.filter((n) => n.kind === 'pillar')
		upsertNodeDefs(treeId, [{ ...form!, name: 'Volume' }, { ...line!, name: 'Marks' }])
		fieldDrafts.put({ ...draft(), areas: [draft().areas[0]!, { ...draft().areas[1]!, skills: [newSkill('Cube', { test: test('Ten cubes') })] }] })
		plant(draft())
		const nodes = getTreeDef(treeId)!.nodes
		expect(nodes.map((n) => n.name)).toEqual(['Drawing', 'Marks', 'Dots', 'Arcs', 'Pressure', 'Volume', 'Cube'])
		expect(nodes.at(-1)!.requires).toMatch(/drawing\/form[\s\S]*Ten cubes/)
		expect(fieldDrafts.all()).toHaveLength(0)
	})
})
