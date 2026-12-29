import { getTreeDef, registerTreeSource, replaceTreeDefs, type TreeDef } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { planSyllabusChange, type SyllabusPlan } from './changeSyllabus'
import { leftovers, readSyllabi, readSyllabus } from './readSyllabus'
import { getItem, getItems, getTrack, putItems, putTracks, resetSyllabus, setDone } from './syllabus'
import { mergeDoc } from './syllabusMerge'
import { syllabusTreeSource } from './syllabusSource'
import { makerId } from './syllabusTrees'
import { parseSyllabus } from './syllabusYaml'
import { getExercises, getModules, keepTeaching, syllabusExercises, syllabusModules } from './teaching'
import { resetTreePlans } from './treePlans'

registerTreeSource(syllabusTreeSource)

const FILE = `goal: cards
tracks:
  - id: books
    name: Books
    items:
      - { id: royal, title: Royal Road, medium: book, tags: [pass], children: [{ id: one, title: Chapter 1 }, { id: two, title: Chapter 2 }] }
      - { id: college, title: Card College, medium: book, tags: [pass] }
  - { id: videos, name: Videos, items: [college, { id: clip, title: A clip, tags: [old] }] }
tree:
  id: cards
  nodes:
    - { id: root, name: Cards, kind: root }
    - { id: pass, name: Classic Pass, requires: [{ node: [root] }, { manual: Ten clean }] }
    - { id: old, name: Old, requires: [{ node: [root] }, { manual: Ten }] }
exercises:
  - { id: ten, name: Ten passes, skill: pass, do: "Ten in a row.", results: { got: "One flash" } }
  - { id: olds, skill: old, do: "Old ones." }
modules:
  - { id: week, title: First week, skills: [pass, old], routine: [{ exercise: ten, sets: 3, minutes: 5 }, { exercise: olds, sets: 1, minutes: 2 }] }
`

const node = (id: string, requires: string, kind = 'skill') => ({ nodeId: `cards/${id}`, name: id, kind, icon: '', sector: '', ring: '', requires })
const TREE = { treeId: 'cards', name: 'Cards', madeFrom: [makerId('cards/books')], nodes: [node('root', '', 'root'), node('pass', '- node: [cards/root]\n- manual: Ten clean')] }
const tree = (over: object = {}) => replaceTreeDefs({ cards: { ...TREE, ...over } } as unknown as Record<string, TreeDef>)

const plan = (yaml: string): SyllabusPlan => {
	const p = planSyllabusChange(yaml)
	if ('errors' in p) throw new Error(p.errors.join('\n'))
	return p
}
const errors = (yaml: string): string => {
	const p = planSyllabusChange(yaml)
	return 'errors' in p ? p.errors.join('\n') : ''
}

beforeEach(() => {
	resetSyllabus()
	resetTreePlans()
	syllabusExercises.replace({})
	syllabusModules.replace({})
	const parsed = parseSyllabus(FILE)
	if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
	const merged = mergeDoc(parsed.doc, {}, {}, '')
	putItems(merged.items)
	putTracks(merged.tracks)
	keepTeaching(parsed.doc, 'cards', '')
	// The tree was rebuilt since: "old" is gone.
	tree()
})

describe('what a rebuilt tree leaves behind', () => {
	it('is listed, with a line for each syllabus', () => {
		expect(leftovers()).toEqual({
			entriesTaggedToMissingSkills: [{ id: 'cards/clip', title: 'A clip', missing: ['cards/old'] }],
			exercisesOfMissingSkills: [{ id: 'cards/olds', name: '', skill: 'cards/old' }],
			modulesWithMissingSkills: [{ id: 'cards/week', title: 'First week', missing: ['cards/old'] }],
		})
		expect(readSyllabi()).toMatchObject({ syllabi: [{ id: 'cards/books', entries: 2, done: 0, trees: ['cards'] }, { id: 'cards/videos', trees: [] }], teaching: [{ goal: 'cards', exercises: 2, modules: 1 }] })
	})

	it('goes in one change', () => {
		const p = plan(`
change: { modules: [{ id: cards/week, skills: [cards/pass], routine: [{ exercise: cards/ten, sets: 3, minutes: 5 }] }] }
remove: { entries: [cards/clip], exercises: [cards/olds] }`)
		expect(p.lines).toEqual(['Delete A clip', 'Change the module First week: pass', 'Delete the exercise cards/olds of cards/old'])
		expect(getItem('cards/clip')).toBeDefined()
		p.apply()
		expect(getItem('cards/clip')).toBeUndefined()
		expect(getTrack('cards/videos')!.order).toEqual(['cards/college'])
		expect(getExercises().map((e) => e.id)).toEqual(['cards/ten'])
		expect(leftovers()).toEqual({})
	})
})

describe('reading one syllabus', () => {
	it('gives entries and their works, exercises and modules, narrowed by words', () => {
		expect(readSyllabus('Books')).toMatchObject({ syllabi: [{ items: [{ id: 'cards/royal' }, { id: 'cards/royal/one', in: 'cards/royal' }, { id: 'cards/royal/two' }, { id: 'cards/college' }] }], exercises: [{ id: 'cards/ten' }, { id: 'cards/olds' }], modules: [{ id: 'cards/week' }] })
		expect(readSyllabus('cards', 'college')).toMatchObject({ syllabi: [{ id: 'cards/books', items: [{ id: 'cards/college' }] }, { id: 'cards/videos', items: [{ id: 'cards/college' }] }] })
		expect(readSyllabus('nothing')).toBeNull()
	})
})

describe('deleting', () => {
	it('an entry takes its works, and says how many were ticked', () => {
		setDone('cards/royal/one', true)
		const p = plan('remove: { entries: [cards/royal] }')
		expect(p.lines).toEqual(['Delete Royal Road with its 2 works, 1 of them ticked'])
		p.apply()
		expect(Object.keys(getItems()).sort()).toEqual(['cards/clip', 'cards/college'])
	})

	it('a syllabus takes the entries only it lists and the tree made from it, and says so', () => {
		const p = plan('remove: { syllabi: [cards/books] }')
		expect(p.lines).toEqual(['Delete the syllabus Books with its 1 entry and 2 works. 1 entry other syllabi list stays', 'Delete the skill tree Cards, made from it, with its 2 nodes'])
		p.apply()
		expect(Object.keys(getItems()).sort()).toEqual(['cards/clip', 'cards/college'])
		expect(getTreeDef('cards')!.deleted).toBe(true)
		expect(getExercises()).toHaveLength(2)
	})

	it('the last syllabus takes what it taught, unless that and the tree are kept', () => {
		const all = 'remove: { syllabi: [cards/books, cards/videos]'
		expect(plan(`${all} }`).lines).toContain('Delete the 2 exercises and 1 module that came with cards')
		const p = plan(`${all}, keep: true }`)
		expect(p.lines).toHaveLength(2)
		p.apply()
		expect(getItems()).toEqual({})
		expect(getTreeDef('cards')).toMatchObject({ deleted: false, madeFrom: [] })
		expect([getExercises().length, getModules().length]).toEqual([2, 1])
	})

	it('without keep, everything goes', () => {
		plan('remove: { syllabi: [cards/books, cards/videos] }').apply()
		expect([getItems(), getExercises(), getModules(), getTreeDef('cards')!.deleted]).toEqual([{}, [], [], true])
	})

	it('is refused while something still needs it', () => {
		tree({ nodes: [...TREE.nodes, node('read', '- done: cards/royal')] })
		expect(errors('remove: { entries: [cards/royal] }')).toContain('read (cards) waits for cards/royal: change what they require first')
		expect(errors('remove: { syllabi: [cards/books] }')).toBe('')
		expect(errors('remove: { syllabi: [cards/books], keep: true }')).toContain('waits for cards/royal')
		expect(errors('remove: { exercises: [cards/ten] }')).toBe('The module cards/week uses cards/ten: change its routine too, or remove it')
	})
})

describe('adding and changing', () => {
	it('adds a syllabus, entries with works, an exercise and a module', () => {
		const p = plan(`
add:
  syllabi: [{ id: cards/more, name: More }]
  entries: [{ in: cards/more, id: cards/expert, title: Expert at the Card Table, medium: book, tags: [cards/pass], children: [{ id: shift, title: The Shift }] }, { in: cards/royal, id: cards/royal/three, title: Chapter 3 }]
  exercises: [{ id: cards/blind, name: Blind, skill: cards/pass, do: "Ten, looking away." }]
  modules: [{ id: cards/next, title: Next, skills: [cards/pass], routine: [{ exercise: cards/blind, minutes: 4 }] }]`)
		expect(p.lines).toEqual(['Add the syllabus More', 'Add Expert at the Card Table to More, with 1 work', 'Add Chapter 3 to Royal Road', 'Add the exercise Blind of pass: Ten, looking away.', 'Add the module Next: pass'])
		p.apply()
		expect(getTrack('cards/more')!.order).toEqual(['cards/expert'])
		expect(getItem('cards/expert/shift')).toMatchObject({ parent: 'cards/expert', title: 'The Shift' })
		expect(getItem('cards/royal')!.children).toEqual(['cards/royal/one', 'cards/royal/two', 'cards/royal/three'])
		expect(getExercises().map((e) => e.id)).toEqual(['cards/ten', 'cards/olds', 'cards/blind'])
	})

	it('changes only what it names, and keeps ticks', () => {
		setDone('cards/college', true)
		plan(`
change:
  syllabi: [{ id: cards/books, name: The Books, state: paused, order: [cards/college] }]
  entries: [{ id: cards/college, title: Card College 1 }, { id: cards/clip, in: cards/royal, tags: [cards/pass] }]
  exercises: [{ id: cards/ten, do: "Ten, slowly.", results: { clean: No flash } }]`).apply()
		expect(getTrack('cards/books')).toMatchObject({ name: 'The Books', state: 'paused', order: ['cards/college', 'cards/royal'] })
		expect(getItem('cards/college')).toMatchObject({ title: 'Card College 1', medium: 'book', done: true, tags: ['cards/pass'] })
		expect(getItem('cards/clip')).toMatchObject({ parent: 'cards/royal', tags: ['cards/pass'] })
		expect(getTrack('cards/videos')!.order).toEqual(['cards/college'])
		expect(getExercises()[0]).toMatchObject({ name: 'Ten passes', do: 'Ten, slowly.', results: { got: 'One flash', clean: 'No flash' } })
	})

	it('is refused with every reason, before anyone is asked', () => {
		expect(errors('items: []')).toBe('"items" is not add, change or remove')
		expect(errors('remove: { books: [x] }')).toContain('"books" is not one of')
		expect(errors('add: { entries: [{ id: new, title: New, in: cards/books }] }')).toContain('write the id in full')
		expect(errors('add: { entries: [{ id: cards/new, title: New }] }')).toContain('in names a syllabus')
		expect(errors('change: { entries: [{ id: cards/royal, in: cards/royal/one }] }')).toContain('a work of itself')
		expect(errors('change: { entries: [{ id: cards/royal, tags: [cards/gone] }] }')).toContain('there is no skill cards/gone')
		expect(errors('change: { exercises: [{ id: cards/ten, skill: cards/gone }] }')).toContain('change exercises 1: there is no skill cards/gone')
		expect(errors('remove: { entries: [cards/nope] }')).toBe('There is no cards/nope among the entries')
		expect(errors('change: { entries: [{ id: cards/royal, title: Royal Road }] }')).toBe('Nothing would change.')
	})
})
