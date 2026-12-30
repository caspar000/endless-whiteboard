import { describe, expect, it } from 'vitest'
import { MEASURES, missingFor, pointsFor, readValue, sayValue, type Person } from './measures'
import { letterOf } from './model'

const HE: Person = { sex: 'male', age: 28, height: 180, weight: 80 }
const SHE: Person = { sex: 'female', age: 28, height: 168, weight: 62 }
const points = (id: string, value: number, person: Person = HE, reps?: number) => pointsFor(MEASURES.get(id)!, { value, reps }, person)
const letter = (...args: Parameters<typeof points>) => letterOf(points(...args)!).name

describe('results against their tables', () => {
	it('give the middle of each table a C', () => {
		expect(points('bench-press', 98)).toBeCloseTo(35, 0)
		expect(points('chess-fide', 1698)).toBeCloseTo(35, 0)
		expect(points('reaction-time', 220.6)).toBeCloseTo(35, 0)
		expect(points('chess-online', 80)).toBeCloseTo(50, 0)
	})
	it('give the best in the world an SS or SSS, and nobody more than 100', () => {
		expect(['SS', 'SSS']).toContain(letter('run-5k', 12 * 60 + 49, { ...HE, age: 24 }))
		expect(['SS', 'SSS']).toContain(letter('run-5k', 13 * 60 + 54, { ...SHE, age: 24 }))
		expect(['SS', 'SSS']).toContain(letter('sprint-100m', 9.58, { ...HE, age: 24 }))
		expect(['SS', 'SSS']).toContain(letter('bench-press', 230))
		expect(letter('chess-fide', 2804)).toBe('SSS')
		expect(points('chess-fide', 2900)).toBeLessThanOrEqual(100)
	})
	it('rise with a better result, whichever way that is', () => {
		for (const [id, worse, better] of [['bench-press', 60, 70], ['run-5k', 1600, 1500], ['body-fat', 25, 18], ['vo2max', 40, 50], ['vertical-jump', 30, 45], ['push-up-reps', 20, 40], ['muscle-mass', 58, 64]] as const) expect(points(id, better), id).toBeGreaterThan(points(id, worse)!)
	})
	it('go by reps, body weight and age', () => {
		expect(points('bench-press', 80, HE, 5)).toBeGreaterThan(points('bench-press', 80)!)
		expect(points('bench-press', 80, { ...HE, weight: 60 })).toBeGreaterThan(points('bench-press', 80)!)
		expect(points('bench-press', 80, { ...HE, age: 60 })).toBeGreaterThan(points('bench-press', 80)!)
		expect(points('pull-up', 0, HE, 8)).toBeGreaterThan(points('pull-up', 0)!)
	})
	it('pay nothing for going below a healthy athletic body fat', () => {
		expect(points('body-fat', 6)).toBe(points('body-fat', 10))
		expect(points('body-fat', 12, SHE)).toBe(points('body-fat', 17, SHE))
	})
	it('wait for what they need to know', () => {
		expect(points('bench-press', 80, { sex: 'male' })).toBeNull()
		expect(missingFor(MEASURES.get('muscle-mass')!, { sex: 'female' })).toEqual(['height', 'weight'])
		expect(points('body-weight', 80)).toBeNull()
	})
	it('read a scale that counts only skeletal muscle by the fat', () => {
		expect(points('muscle-mass', 35, { ...HE, fat: 20 })).toBeCloseTo(points('muscle-mass', 64 * 0.955, { ...HE, fat: 20 })!)
	})
})

it('reads and writes values', () => {
	const five = MEASURES.get('run-5k')!
	expect(readValue(five, '21:34')).toBe(1294)
	expect(readValue(five, '1:01:00')).toBe(3660)
	expect(readValue(five, 'fast')).toBeNaN()
	expect(sayValue(five, 1294)).toBe('21:34')
	expect(sayValue(five, 4042)).toBe('1:07:22')
	expect(readValue(MEASURES.get('bench-press')!, '82,5')).toBe(82.5)
	expect(sayValue(MEASURES.get('bench-press')!, 82.5, 5)).toBe('82.5 kg, 5 reps')
	expect(readValue(MEASURES.get('language')!, 'b2')).toBe(4)
	expect(sayValue(MEASURES.get('body-fat')!, 18)).toBe('18%')
})
