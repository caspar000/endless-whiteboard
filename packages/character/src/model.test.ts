import { describe, expect, it } from 'vitest'
import { below, blend, faded, letterOf, oneRepMax, pointsOfRank, pointsOfZ, zOfPoints, zOfShare } from './model'

describe('letters', () => {
	it('start where the plan says, by the share of people', () => {
		const at = (share: number) => letterOf(pointsOfZ(zOfShare(share)) + 0.05).name
		expect([0.1, 0.2, 0.5, 0.8, 0.95, 0.99, 0.999, 0.9999].map(at)).toEqual(['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'])
	})
	it('go there and back', () => {
		expect(zOfPoints(pointsOfZ(1.2))).toBeCloseTo(1.2)
		expect(below(1.645)).toBeCloseTo(0.95, 3)
	})
})

describe('fading', () => {
	it('leaves a month alone, then goes to the start of the letter by 6.5 months', () => {
		expect(faded(60, 30)).toBe(60)
		expect(faded(60, 114)).toBeCloseTo(55)
		expect(faded(60, 198)).toBe(50)
	})
	it('then loses a letter each 6.5 months, never below D', () => {
		expect(faded(60, 198 + 99)).toBeCloseTo(42.5)
		expect(faded(60, 198 * 2)).toBe(35)
		expect(faded(60, 198 * 3)).toBe(20)
		expect(faded(60, 5000)).toBe(20)
		expect(faded(98, 198 * 2)).toBe(90)
		expect(faded(12, 5000)).toBe(12)
		expect(faded(30, 5000)).toBe(20)
	})
})

describe('trees', () => {
	it('give a letter by rank, and never SS', () => {
		expect([0, 1, 2, 3, 4, 5].map((rank) => letterOf(pointsOfRank(rank, 0)).name)).toEqual(['E', 'D', 'C', 'B', 'A', 'S'])
		expect(letterOf(pointsOfRank(5, 1)).name).toBe('S')
	})
	it('add a little to the best, up to S', () => {
		expect(blend([40, 50])).toBe(54)
		expect(blend([50], [40])).toBe(52)
		expect(blend([79, 79, 79])).toBe(80)
		expect(blend([85, 40])).toBe(85)
		expect(blend([], [40])).toBeNull()
	})
})

it('guesses a one-rep max from a set', () => {
	expect(oneRepMax(100, 1)).toBe(100)
	expect(oneRepMax(100, 6)).toBe(120)
	expect(oneRepMax(100, 30)).toBe(oneRepMax(100, 12))
})
