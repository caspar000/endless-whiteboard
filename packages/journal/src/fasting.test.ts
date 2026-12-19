import { describe, expect, it } from 'vitest'
import {
	HOUR_MS,
	colorAt,
	conicGradient,
	formatElapsed,
	goalOf,
	ringLayout,
	shownFast,
	slicePalette,
	startAt,
	zoneAt,
	zonePalette,
} from './fasting'
import { newPage, readPage, type DayPage, type Fast } from './model'

const at = (iso: string) => new Date(iso).getTime()
const pageWith = (date: string, fast?: Fast): DayPage => ({ ...newPage(date), ...(fast ? { fast } : {}) })

describe('ringLayout', () => {
	it('fills one lap over a goal under a day', () => {
		const layout = ringLayout(8, 16)
		expect(layout.currentSweep).toBe(0.5)
		expect(layout.previousLap).toBeNull()
		expect(layout.goalSweep).toBeNull()
	})

	it('starts a second lap past the goal, with the first drawn whole under it', () => {
		const layout = ringLayout(20, 16)
		expect(layout.currentLap).toEqual({ startHour: 16, endHour: 20 })
		expect(layout.currentSweep).toBe(0.25)
		expect(layout.previousLap).toEqual({ startHour: 0, endHour: 16 })
	})

	it('laps once a day for a longer goal, and marks the goal on the lap it falls in', () => {
		expect(ringLayout(12, 36).goalSweep).toBeNull()
		const second = ringLayout(30, 36)
		expect(second.currentSweep).toBe(0.25)
		expect(second.goalSweep).toBe(0.5)
	})
})

describe('the colours', () => {
	const palette = zonePalette('light')

	it('blends between the zones by the hour', () => {
		expect(colorAt(0, palette)).toBe('#93C5FD')
		expect(colorAt(12, palette).toLowerCase()).toBe('#3b82f6')
		// Halfway from Fed (#93C5FD) to Early fast (#60A5FA).
		expect(colorAt(2.5, palette)).toBe('#7ab5fc')
	})

	it('stays at its darkest after the last zone', () => {
		expect(colorAt(500, palette)).toBe('#2E1065')
		expect(colorAt(500, zonePalette('dark'))).toBe('#6D28D9')
	})

	it('slices the gradient a lap covers, with every zone start inside it', () => {
		expect(slicePalette({ startHour: 0, endHour: 16 }, palette)).toEqual([
			{ pos: 0, color: '#93C5FD' },
			{ pos: 5 / 16, color: '#60A5FA' },
			{ pos: 12 / 16, color: '#3B82F6' },
			{ pos: 1, color: colorAt(16, palette) },
		])
	})

	it('draws the slice over the arc and leaves the rest of the circle clear', () => {
		const css = conicGradient(
			[
				{ pos: 0, color: '#000000' },
				{ pos: 1, color: '#ffffff' },
			],
			0.5
		)
		expect(css).toBe('conic-gradient(from 0deg, #000000 0deg, #ffffff 180deg, transparent 180deg)')
	})

	it('names the zone a fast is in', () => {
		expect(zoneAt(0).id).toBe('fed')
		expect(zoneAt(13).id).toBe('fat-mobilization')
		expect(zoneAt(80).id).toBe('deep-ketosis')
	})
})

describe('shownFast', () => {
	it('shows the day’s own fast', () => {
		const fast = { start: at('2026-11-30T08:00') }
		expect(shownFast({ '2026-11-30': pageWith('2026-11-30', fast) }, '2026-11-30')).toEqual({ date: '2026-11-30', fast })
	})

	it('carries a fast still running from an earlier page', () => {
		const fast = { start: at('2026-11-29T20:00') }
		expect(shownFast({ '2026-11-29': pageWith('2026-11-29', fast) }, '2026-11-30')).toEqual({ date: '2026-11-29', fast })
	})

	it('carries one that ended on the day, and not one that ended before it', () => {
		const overnight = { start: at('2026-11-29T20:00'), end: at('2026-11-30T12:00') }
		expect(shownFast({ '2026-11-29': pageWith('2026-11-29', overnight) }, '2026-11-30')?.date).toBe('2026-11-29')
		const sameDay = { start: at('2026-11-29T06:00'), end: at('2026-11-29T22:00') }
		expect(shownFast({ '2026-11-29': pageWith('2026-11-29', sameDay) }, '2026-11-30')).toBeNull()
	})

	it('looks back only so far', () => {
		const fast = { start: at('2026-11-01T20:00') }
		expect(shownFast({ '2026-11-01': pageWith('2026-11-01', fast) }, '2026-11-30')).toBeNull()
	})
})

describe('startAt', () => {
	const now = at('2026-11-30T09:00')

	it('moves a start pressed late to an earlier time that day', () => {
		expect(startAt('07:30', at('2026-11-30T08:55'), now)).toBe(at('2026-11-30T07:30'))
	})

	it('takes a time later than now as the day before', () => {
		expect(startAt('20:00', at('2026-11-30T08:55'), now)).toBe(at('2026-11-29T20:00'))
	})

	it('keeps the days of a fast that began days ago (a running 72h fast)', () => {
		const start = at('2026-11-28T20:00:30')
		expect(startAt('20:00', start, now)).toBe(start)
		expect(startAt('20:01', start, now)).toBe(at('2026-11-28T20:01'))
		expect(startAt('19:00', start, now)).toBe(at('2026-11-28T19:00'))
	})

	it('keeps the days of a fast that has ended', () => {
		const start = at('2026-11-27T21:00')
		expect(startAt('18:30', start, at('2026-11-29T21:00'))).toBe(at('2026-11-27T18:30'))
	})

	it('refuses what is not a time', () => {
		expect(startAt('', at('2026-11-30T08:55'), now)).toBeNull()
	})
})

describe('the rest', () => {
	it('writes the elapsed time with hours past a day', () => {
		expect(formatElapsed(36 * HOUR_MS + 61_000)).toBe('36:01:01')
		expect(formatElapsed(-5)).toBe('00:00:00')
	})

	it('keeps a goal to what the ring draws', () => {
		expect(goalOf(undefined)).toBe(16)
		expect(goalOf(500)).toBe(120)
	})

	it('reads a stored fast, and drops one that does not read', () => {
		const page = (fast: unknown) => readPage({ ...newPage('2026-11-30'), fast })
		expect(page({ start: 100, end: 200 })?.fast).toEqual({ start: 100, end: 200 })
		expect(page({ start: 100, end: 50 })?.fast).toEqual({ start: 100 })
		expect(page({ start: 'x' })?.fast).toBeUndefined()
		expect(page(undefined)?.fast).toBeUndefined()
	})
})
