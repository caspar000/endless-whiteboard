import { describe, expect, it } from 'vitest'
import { planSession, type PlanSkill } from './plan'

const skill = (nodeId: string, more: Partial<PlanSkill> = {}): PlanSkill => ({ nodeId, open: false, ready: true, fresh: 1, more: false, drill: ['one', 'two', 'three'], ...more })
const total = (steps: { minutes: number }[]) => steps.reduce((n, s) => n + s.minutes, 0)

describe('a guided session', () => {
	const working = [skill('a'), skill('b'), skill('c')]
	const open = [skill('fresh', { open: true, fresh: 0.9 }), skill('faded', { open: true, fresh: 0.2 }), skill('more', { open: true, fresh: 0.4, more: true })]

	it('fills the time asked for, cold tests first and notes last', () => {
		for (const minutes of [10, 20, 40]) {
			const steps = planSession(minutes, { working, open, next: [] })
			expect(total(steps), `${minutes}`).toBe(minutes)
			expect(steps[0]!.kind).toBe('cold')
			expect(steps.at(-1)!.kind).toBe('note')
			const kinds = steps.map((s) => s.kind)
			expect(kinds.lastIndexOf('cold')).toBeLessThan(kinds.indexOf('work'))
		}
	})

	it('picks the most faded, and what you asked for more often sooner', () => {
		const steps = planSession(20, { working, open, next: [] })
		expect(steps.filter((s) => s.kind === 'cold').map((s) => s.nodeId)).toEqual(['a', 'b', 'more'])
		expect(steps.find((s) => s.kind === 'refresh')!.nodeId).toBe('faded')
	})

	it('leaves out a cold test whose pass could not count today', () => {
		const steps = planSession(10, { working: [skill('a', { ready: false })], open: [], next: [] })
		expect(steps.some((s) => s.kind === 'cold')).toBe(false)
		expect(total(steps)).toBe(10)
	})

	it('starts on what is next when nothing is being worked on', () => {
		expect(planSession(10, { working: [], open: [], next: [skill('n')] })[0]).toMatchObject({ kind: 'cold', nodeId: 'n' })
		expect(planSession(10, { working: [], open: [], next: [] })).toEqual([])
	})
})
