import { beforeEach, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import guide from '../../skill-tree/guide/SKILL.md?raw'
import { parseSyllabus, type SyllabusDoc } from './syllabusYaml'
import { confirmTeaching, discardTeaching, dropTeaching, getExercises, getModules, keepTeaching, seconds, syllabusExercises, syllabusModules, teachingDoc } from './teaching'

const FILE = `goal: guitar
tree:
  id: guitar
  nodes:
    - { id: root, name: Guitar, kind: root }
    - { id: a-chord, name: A chord, requires: [{ node: [root] }, { manual: "Ten clean" }] }
    - { id: song, name: First song, requires: [{ node: [a-chord] }, { manual: "All of it" }] }
exercises:
  - id: ring-out
    name: Let every string ring
    skill: a-chord
    do: "Play each string alone."
    minutes: 2
    show: { url: "https://www.youtube.com/watch?v=x", from: "0:42", to: "1:15" }
    results: { missed: "Two strings are dead", clean: "All five ring" }
  - { id: play-song, skill: song, uses: [a-chord], do: "Play it through." }
modules:
  - id: first
    title: First week
    skills: [a-chord, song]
    routine:
      - { revise: 2, minutes: 3 }
      - { exercise: ring-out, sets: 3, minutes: 6 }
`
const read = (yaml: string): SyllabusDoc => {
	const parsed = parseSyllabus(yaml)
	if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
	return parsed.doc
}
const errors = (yaml: string) => {
	const parsed = parseSyllabus(yaml)
	return parsed.ok ? '' : parsed.errors.join('\n')
}

beforeEach(() => {
	syllabusExercises.replace({})
	syllabusModules.replace({})
})

describe('exercises and modules in a syllabus', () => {
	it('are read with their ids made full and their times in seconds', () => {
		const doc = read(FILE)
		expect(doc.exercises[0]).toMatchObject({ id: 'guitar/ring-out', skill: 'guitar/a-chord', minutes: 2, show: { from: 42, to: 75 }, results: { clean: 'All five ring', got: '' } })
		expect(doc.exercises[1]).toMatchObject({ uses: ['guitar/a-chord'], minutes: 1.5, show: null })
		expect(doc.modules[0]).toMatchObject({ title: 'First week', routine: [{ revise: 2, minutes: 3 }, { exercise: 'guitar/ring-out', sets: 3, minutes: 6 }] })
		expect([seconds('1:02:15'), seconds('0:75'), seconds('soon')]).toEqual([3735, null, null])
	})

	it('are refused with the place of what is wrong', () => {
		expect(errors(FILE.replace('skill: a-chord', 'skill: b-chord'))).toBe('Exercise 1: there is no skill "b-chord" in the tree')
		expect(errors(FILE.replace('exercise: ring-out', 'exercise: ring'))).toBe('Module 1 › step 2: there is no exercise "ring"')
		expect(errors(FILE.replace('to: "1:15"', 'to: "0:15"'))).toBe('Exercise 1: a clip ends after it starts')
		expect(errors(FILE.replace('https:', 'javascript:'))).toContain('url is an https: link')
	})

	it('arrive as a draft, and are taken back out when it is discarded', () => {
		keepTeaching(read(FILE), 'guitar', 'board')
		expect(getExercises()).toEqual([])
		expect(discardTeaching('board')).toBe(3)
		expect(syllabusExercises.all()).toEqual([])
		keepTeaching(read(FILE), 'guitar', 'board')
		confirmTeaching('board')
		expect(getExercises().map((e) => e.id)).toEqual(['guitar/ring-out', 'guitar/play-song'])
	})

	it('follow the file when it comes in again, and go with their syllabus', () => {
		keepTeaching(read(FILE), 'guitar', 'board')
		confirmTeaching('board')
		const doc = read(FILE.replace('Play each string alone.', 'Slowly.'))
		expect(keepTeaching({ ...doc, exercises: doc.exercises.slice(0, 1) }, 'guitar', 'other')).toEqual({ created: 0, updated: 2 })
		expect(getExercises()).toMatchObject([{ do: 'Slowly.', draft: '' }])
		dropTeaching('guitar')
		expect([getExercises(), getModules()]).toEqual([[], []])
	})

	it('are written out as they came in', () => {
		const doc = read(FILE)
		keepTeaching(doc, 'guitar', '')
		const out = teachingDoc('guitar')
		const again = read(JSON.stringify({ ...(parse(FILE) as object), ...out }))
		expect(again).toEqual(doc)
	})
})

describe('how an exercise is counted', () => {
	const COUNTED = FILE.replace('minutes: 2\n', 'minutes: 2\n    count: 10 reps\n    values: [weight kg]\n    measure: ring-out\n').replace('sets: 3, minutes: 6', 'sets: 3, minutes: 6, plan: ["warmup 5", "10 weight=20 + 1", max], with: [play-song], rest: 60')

	it('is read, checked and written out again', () => {
		const doc = read(COUNTED)
		expect(doc.exercises[0]).toMatchObject({ count: { unit: 'reps', of: 10 }, values: [{ name: 'weight', unit: 'kg' }], measure: 'ring-out' })
		expect(doc.modules[0]!.routine[1]).toMatchObject({ with: ['guitar/play-song'], rest: 60, plan: ['warmup 5', '10 weight=20 + 1', 'max'] })
		keepTeaching(doc, 'guitar', '')
		expect(read(JSON.stringify({ ...(parse(COUNTED) as object), ...teachingDoc('guitar') }))).toEqual(doc)
	})

	it('is refused when it can’t be meant', () => {
		expect(errors(COUNTED.replace('10 reps', 'many reps'))).toContain('Exercise 1')
		expect(errors(COUNTED.replace('with: [play-song]', 'with: [sing]'))).toContain('"sing"')
		expect(errors(COUNTED.replace('"warmup 5"', '"gently"'))).toContain('gently')
	})
})

describe('the guide to making a skill tree', () => {
	const [skill, exercise, counted, file] = [...guide.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => parse(m[1]!) as unknown)

	it('has examples that import, each skill with what it is', () => {
		const nodes = [{ id: 'root', kind: 'root' }, { id: 'balance-line', requires: [{ node: ['root'] }] }, ...(skill as object[])]
		const doc = read(stringify({ goal: 'drawing', tree: { id: 'drawing', nodes }, exercises: exercise }))
		expect(doc.trees[0]!.nodes[2]).toMatchObject({ name: 'Contrapposto', about: expect.stringContaining('weight on one leg') as string, source: expect.stringContaining('Vilppu') as string })
		expect(doc.exercises[0]!.results.effortless).not.toBe('')
		const pull = { ...(counted as Record<string, unknown>[])[0], skill: 'contrapposto' }
		expect(read(stringify({ goal: 'drawing', tree: { id: 'drawing', nodes }, exercises: [pull] })).exercises[0]).toMatchObject({ count: { unit: 'reps', of: 6 }, measure: 'pull-up' })
		expect(read(stringify(file)).trees[0]!.nodes.map((n) => n.kind)).toEqual(['root', 'pillar', 'skill'])
	})

	it('is right that exercises may come after their tree, in a file without one', () => {
		const doc = read(stringify({ goal: 'drawing', exercises: exercise, modules: [{ id: 'first', skills: ['contrapposto'], routine: [{ exercise: 'contrapposto-five', sets: 1, minutes: 10 }] }] }))
		expect(doc.exercises[0]).toMatchObject({ skill: 'drawing/contrapposto', uses: ['drawing/balance-line'] })
		expect(doc.modules[0]!.skills).toEqual(['drawing/contrapposto'])
	})
})
