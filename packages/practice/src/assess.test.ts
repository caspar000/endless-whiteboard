import { describe, expect, it } from 'vitest'
import { nextTests, suggest, type Tested } from './assess'
import type { Grade, Rank } from './rules'

const skill = (nodeId: string, rank: Rank, away = 0): Tested => ({ nodeId, rank, away })
const skills = [skill('d1', 5, 10), skill('d2', 5, 90), skill('g1', 3, 5), skill('g2', 3, 70), skill('g3', 3, 80), skill('b1', 1, 200)]
const said = (grades: Record<string, Grade>) => new Map(Object.entries(grades))

describe('an assessment', () => {
	it('starts at the highest rank, with the two skills left longest', () => {
		expect(nextTests(skills, said({}))).toEqual({ test: ['d2', 'd1'] })
	})

	it('stops at the first rank with a skill done clean', () => {
		expect(nextTests(skills, said({ d1: 'got', d2: 'clean' }))).toEqual({ baseline: 5 })
	})

	it('goes a rank down when neither holds, past ranks nothing is at', () => {
		expect(nextTests(skills, said({ d1: 'missed', d2: 'got' }))).toEqual({ test: ['g3', 'g2'] })
		expect(nextTests(skills, said({ d1: 'missed', d2: 'got', g3: 'got', g2: 'effortless' }))).toEqual({ baseline: 3 })
	})

	it('ends at Bronze when nothing held', () => {
		expect(nextTests(skills, said({ d1: 'missed', d2: 'missed', g2: 'missed', g3: 'missed', b1: 'missed' }))).toEqual({ baseline: 1 })
	})

	it('suggests moving down only, and never a skill that held', () => {
		const grades = said({ d1: 'missed', d2: 'got', g3: 'got', g2: 'clean' })
		expect(suggest(skills, grades, 3)).toEqual([
			{ nodeId: 'd1', rank: 5, grade: 'missed', to: 3 },
			{ nodeId: 'd2', rank: 5, grade: 'got', to: 3 },
			{ nodeId: 'g2', rank: 3, grade: 'clean', to: null },
			{ nodeId: 'g3', rank: 3, grade: 'got', to: null },
		])
		expect(suggest(skills, said({ d1: 'clean', d2: 'missed' }), 5).every((s) => s.to === null)).toBe(true)
	})
})
