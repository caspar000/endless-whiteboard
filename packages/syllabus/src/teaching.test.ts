import { beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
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
