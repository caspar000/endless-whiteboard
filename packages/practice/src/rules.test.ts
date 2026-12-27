import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES as rules, freshnessOn, readLog, stateOf, waitFor, type LogEntry, type LogItem } from './rules'

let n = 0
const entry = (day: string, ...items: Partial<LogItem>[]): LogEntry => ({
	id: `e${++n}`,
	day,
	at: n,
	minutes: 5,
	kind: 'session',
	note: '',
	items: items.map((i) => ({ nodeId: 'a', name: 'A', kind: 'cold', ...i })),
})
const ten = (clean: number) => '1'.repeat(clean) + '0'.repeat(10 - clean)
const cold = (day: string, clean: number, more: Partial<LogItem> = {}) => entry(day, { tries: ten(clean), ...more })
const of = (entries: LogEntry[], id = 'a') => readLog(entries, { rules }).get(id)!

describe('the practice log', () => {
	it('unlocks after three passes on days far enough apart', () => {
		const log = [cold('2026-01-01', 9), cold('2026-01-02', 10), cold('2026-01-05', 9)]
		expect(of(log.slice(0, 2))).toMatchObject({ passes: 2, open: false })
		expect(of(log)).toMatchObject({ passes: 3, open: true, lastPass: '2026-01-05' })
		expect(waitFor(of(log), '2026-01-05', rules)).toBe(7)
		expect(waitFor(of(log), '2026-01-12', rules)).toBe(0)
	})

	it('counts a clean test before the gap is over for nothing but freshness', () => {
		const early = of([cold('2026-01-01', 10), cold('2026-01-02', 10), cold('2026-01-03', 10)])
		expect(early.passes).toBe(2)
		expect(early.results[0]!.result).toBe('early')
		expect(freshnessOn(early, '2026-01-03', rules)).toBe(1)
	})

	it('takes only the first test of a day as cold', () => {
		const twice = of([cold('2026-01-01', 7), cold('2026-01-01', 10)])
		expect(twice.passes).toBe(0)
		expect(twice.results.map((r) => r.result)).toEqual(['again', 'shaky'])
	})

	it('takes a pass away under five, and never locks a skill again', () => {
		const lost = of([cold('2026-01-01', 9), cold('2026-01-02', 9), cold('2026-01-05', 9), cold('2026-01-20', 4), cold('2026-01-21', 3)])
		expect(lost).toMatchObject({ passes: 1, open: true })
		expect(stateOf(lost, false, rules)).toBe('unlocked')
	})

	it('tests out with one pass, ahead of the gap and at no cost when it fails', () => {
		expect(of([cold('2026-01-01', 9, { kind: 'testout' })])).toMatchObject({ passes: 1, through: true, open: false })
		expect(of([cold('2026-01-01', 9), cold('2026-01-02', 2, { kind: 'testout' })])).toMatchObject({ passes: 1, through: false })
	})

	it('follows a corrected or deleted entry, in whatever order entries were written', () => {
		const log = [cold('2026-01-05', 9), cold('2026-01-01', 9), cold('2026-01-02', 9)]
		expect(of(log).open).toBe(true)
		expect(of(log.slice(0, 2)).open).toBe(false)
	})

	it('fades slowly, slower with more passes, and not in a holiday', () => {
		const skill = of([cold('2026-01-01', 9)])
		expect(freshnessOn(skill, '2026-01-15', rules)).toBeCloseTo(0.5)
		expect(freshnessOn(skill, '2026-01-15', rules, [{ from: '2026-01-01', to: '' }])).toBe(1)
		expect(freshnessOn(skill, '2026-01-15', rules, [{ from: '2026-01-05', to: '2026-01-10' }])).toBeCloseTo(0.5 ** (9 / 14))
		expect(freshnessOn({ ...skill, passes: 10 }, '2026-01-15', rules)).toBeGreaterThan(0.9)
	})

	it('freshens what a mastered skill builds on', () => {
		const days = ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-12', '2026-01-26', '2026-02-25', '2026-04-26', '2026-07-25', '2026-10-23', '2027-01-21']
		const log = [cold('2026-01-01', 9, { nodeId: 'below' }), ...days.map((d) => cold(d, 10))]
		const records = readLog(log, { rules, ticked: { below: '2026-01-01' }, parentsOf: (id) => (id === 'a' ? ['below'] : []) })
		expect(records.get('a')!.passes).toBe(10)
		expect(records.get('below')).toMatchObject({ freshOn: '2027-01-21' })
		expect(freshnessOn(records.get('below')!, '2027-01-21', rules)).toBeCloseTo(0.2, 1)
	})

	it('opens a skill ticked by hand', () => {
		expect(readLog([], { rules, ticked: { a: '2026-01-01' } }).get('a')).toMatchObject({ open: true, passes: 0 })
	})

	it('counts a day in two holidays once', () => {
		const skill = of([cold('2026-01-01', 9)])
		const pauses = [{ from: '2026-01-01', to: '2026-01-08' }, { from: '2026-01-05', to: '2026-01-15' }]
		expect(freshnessOn(skill, '2026-01-29', rules, pauses)).toBeCloseTo(0.5)
	})

	it('passes a tier when every skill it picked is clean and was cold', () => {
		const picks = ['a', 'b', 'c']
		const test = (day: string, ...clean: number[]) =>
			entry(day, ...picks.map((nodeId, i) => ({ nodeId, tries: ten(clean[i]!) })), { nodeId: 'tier', kind: 'tier' as const, skills: picks })
		expect(of([test('2026-01-01', 9, 8, 10)], 'tier')).toMatchObject({ open: false, results: [{ tries: '101', result: 'shaky' }] })
		expect(of([test('2026-01-01', 9, 9, 10)], 'tier')).toMatchObject({ open: true, through: true, passes: 0 })
		// Tested already that day, so not cold.
		expect(of([cold('2026-01-01', 10), test('2026-01-01', 10, 10, 10)], 'tier').open).toBe(false)
	})

	it('fades something known more slowly each time it is recalled', () => {
		const recall = (day: string, how: 'fine' | 'shaky' = 'fine') => entry(day, { kind: 'recall', how })
		const twice = of([recall('2026-01-01'), recall('2026-02-01'), recall('2026-02-01')])
		expect(twice.recalled).toBe(2)
		const often = of(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01'].map((d) => recall(d)))
		expect(freshnessOn(often, '2026-05-29', rules)).toBeGreaterThan(freshnessOn(twice, '2026-03-01', rules))
	})
})

describe('what was learnt before the log', () => {
	const before = (day: string, stood: LogItem['stood'], more: Partial<LogItem> = {}) => entry(day, { kind: 'before', stood, ...more })

	it('counts as the passes of its stage, whatever the rules make them', () => {
		expect(of([before('2026-01-01', 'solid')])).toMatchObject({ passes: 5, open: true, through: true, lastDay: '', results: [] })
		expect(readLog([before('2026-01-01', 'solid')], { rules: { ...rules, solid: 7 } }).get('a')!.passes).toBe(7)
		expect(of([before('2026-01-01', 2)])).toMatchObject({ passes: 2, open: false, through: false })
		expect(of([before('2026-01-01', 2, { out: true })]).through).toBe(true)
	})

	it('is gone on from: a pass counts at once, a lost one is lost, and it fades from its day', () => {
		const solid = before('2026-01-01', 'solid')
		expect(waitFor(of([solid]), '2026-01-01', rules)).toBe(0)
		expect(of([solid, cold('2026-01-01', 9)])).toMatchObject({ passes: 6, lastPass: '2026-01-01' })
		expect(of([solid, cold('2026-01-02', 2)])).toMatchObject({ passes: 4, open: true })
		expect(freshnessOn(of([solid]), '2026-03-02', rules)).toBeCloseTo(0.5)
	})

	it('takes nothing from what the log already shows', () => {
		const passes = ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-12'].map((d) => cold(d, 10))
		expect(of([...passes, before('2026-01-13', 'unlocked')]).passes).toBe(4)
	})
})

describe('theory', () => {
	const read = (day: string) => entry(day, { kind: 'read' })
	const quiz = (day: string, how: 'fine' | 'shaky' = 'fine') => entry(day, { kind: 'quiz', how, tries: how === 'fine' ? '111' : '100' })

	it('is known by a quiz on a later day than it was read', () => {
		expect(of([read('2026-01-01'), quiz('2026-01-01')])).toMatchObject({ read: '2026-01-01', open: false })
		expect(of([read('2026-01-01'), quiz('2026-01-02', 'shaky')])).toMatchObject({ open: false })
		const known = of([read('2026-01-01'), quiz('2026-01-02')])
		expect(known).toMatchObject({ open: true, through: true, passes: 0 })
		expect(freshnessOn(known, '2026-01-02', rules)).toBe(1)
	})

	it('can be tested out of, never read', () => {
		expect(of([quiz('2026-01-02')])).toMatchObject({ read: '', open: true, through: true })
	})

	it('is not freshened by flashcards of a skill that is done', () => {
		const log = [cold('2026-01-01', 9), entry('2026-01-15', { kind: 'cards', how: 'fine' })]
		expect(freshnessOn(of(log), '2026-01-15', rules)).toBeCloseTo(0.5)
		expect(of(log).lastDay).toBe('2026-01-01')
	})
})
