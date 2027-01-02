import { describe, expect, it } from 'vitest'
import { areaStanding, DEFAULT_RULES as rules, gradeOf, knownOn, rankOf, readLog, repsOf, sayCount, saySet, stateOf, stepsOn, tally, withReps, xpOn, type Grade, type LogEntry, type LogItem, type Rank } from './rules'

let n = 0
/** Under five minutes, so no momentum unless a test asks for it. */
const entry = (day: string, items: Partial<LogItem>[], minutes = 1): LogEntry => ({
	id: `e${++n}`,
	day,
	at: n,
	minutes,
	kind: 'session',
	note: '',
	items: items.map((i) => ({ nodeId: 'a', name: 'A', kind: 'set', ...i })),
})
const sets = (day: string, ...grades: Grade[]) => entry(day, grades.map((grade) => ({ grade, minutes: 1.5 })))
const before = (day: string, stood: LogItem['stood']) => entry(day, [{ kind: 'before', stood }])
const of = (entries: LogEntry[], id = 'a') => readLog(entries, { rules }).get(id)!
const plus = (day: string, days: number) => new Date(Date.parse(day) + days * 864e5).toISOString().slice(0, 10)

describe('XP', () => {
	it('counts every set in full while a skill is Iron, so Bronze is possible in a day', () => {
		const nine = of([sets('2026-01-01', ...Array<Grade>(9).fill('got'))])
		expect(nine.xp).toBe(54)
		expect(nine.open).toBe(true)
		expect(of([sets('2026-01-01', ...Array<Grade>(5).fill('clean'))]).open).toBe(true)
		expect(of([sets('2026-01-01', 'missed', 'got')])).toMatchObject({ xp: 8, open: false })
	})

	it('pays less for repeats on a day, and more after a rest', () => {
		const day = of([before('2026-01-01', 'silver'), sets('2026-01-01', 'clean', 'clean', 'clean', 'clean', 'clean', 'clean')])
		expect(day.xp).toBeCloseTo(150 + 10 * (1 + 0.75 + 0.5 + 0.25 + 0.1 + 0.1))
		const rested = of([before('2026-01-01', 'silver'), sets('2026-01-01', 'clean'), sets('2026-01-09', 'clean')])
		expect(rested.sets[0]).toMatchObject({ rest: 1.75, repeat: 1 })
		expect(rested.xp).toBeCloseTo(150 + 10 + 17.5)
	})

	it('stops paying for what a rank has outgrown', () => {
		const at = (stood: 'gold' | 'platinum', grade: Grade) => of([before('2026-01-01', stood), sets('2026-01-01', grade)]).xp - rules.floors[stood === 'gold' ? 3 : 4]!
		expect([at('gold', 'got'), at('gold', 'clean'), at('platinum', 'clean'), at('platinum', 'effortless')]).toEqual([0, 10, 0, 14])
		expect(saySet(of([before('2026-01-01', 'gold'), sets('2026-01-01', 'got')]).sets[0]!, rules)).toBe('Got it earns nothing at Gold')
	})

	it('pays a long piece of work by the root of its length', () => {
		const long = of([before('2026-01-01', 'silver'), entry('2026-01-01', [{ grade: 'clean', minutes: 20 }])])
		expect(long.xp - 150).toBeCloseTo(36.5, 1)
	})

	it('counts the skills an exercise uses as practised, and gives the XP to its own', () => {
		const log = [before('2026-01-01', 'gold'), entry('2026-02-15', [{ nodeId: 'song', grade: 'clean', minutes: 1.5, uses: ['a'] }])]
		const chord = of(log)
		expect(chord.sets).toEqual([])
		expect(chord).toMatchObject({ lastDay: '2026-02-15', from: '2026-02-15' })
		expect(of(log, 'song').xp).toBe(10)
	})

	it('scores a corrected log again, in whatever order its entries were written', () => {
		const log = [sets('2026-01-05', 'clean'), sets('2026-01-01', 'clean', 'clean')]
		expect(of(log).sets[0]!.day).toBe('2026-01-05')
		expect(of(log.slice(0, 1)).xp).toBe(10)
	})

	it('takes about as long as the plan says', () => {
		const grow = (set: number): Grade => (set < 6 ? 'missed' : set < 20 ? 'got' : set < 60 ? 'clean' : 'effortless')
		const reached: string[] = []
		const log: LogEntry[] = []
		for (let visit = 0; visit < 60 && reached.length < 5; visit++) {
			const day = plus('2026-01-01', visit * 2)
			log.push({ ...sets(day, ...[0, 1, 2].map((i) => grow(visit * 3 + i))), minutes: 5 })
			while (rankOf(of(log).xp, rules) > reached.length) reached.push(`${visit * 2 + 1}`)
		}
		const [bronze, silver, gold, platinum, diamond] = reached.map(Number)
		expect(bronze).toBeLessThanOrEqual(9)
		expect(silver).toBeLessThanOrEqual(18)
		expect(gold).toBeLessThanOrEqual(32)
		expect(platinum).toBeLessThanOrEqual(60)
		expect(diamond).toBeLessThanOrEqual(98)
		expect(diamond).toBeGreaterThan(75)
	})
})

describe('momentum', () => {
	const day = (d: string) => entry(d, [], 5)

	it('grows a step a day of practice, forgives a day, and steps down after that', () => {
		const five = [1, 2, 3, 4, 5, 6].map((d) => day(`2026-01-0${d}`))
		expect(stepsOn(five.slice(0, 3), '2026-01-04', rules)).toBe(3)
		expect(stepsOn(five, '2026-01-07', rules)).toBe(5)
		expect(stepsOn(five, '2026-01-08', rules)).toBe(5)
		expect(stepsOn(five, '2026-01-10', rules)).toBe(3)
		expect(stepsOn(five, '2026-02-10', rules)).toBe(0)
	})

	it('does not count a holiday as missed, nor a day too short', () => {
		const three = [day('2026-01-01'), day('2026-01-02'), entry('2026-01-03', [], 2)]
		expect(stepsOn(three, '2026-01-04', rules)).toBe(2)
		expect(stepsOn(three, '2026-01-20', rules, [{ from: '2026-01-02', to: '2026-01-19' }])).toBe(2)
	})

	it('adds a twentieth to a set for each step', () => {
		expect(of([day('2026-01-01'), day('2026-01-02'), sets('2026-01-03', 'clean')]).xp).toBeCloseTo(11)
	})
})

describe('fading', () => {
	const gold = { ...of([before('2026-01-01', 'gold')]), xp: 650 }
	const after = (days: number) => Math.round(xpOn(gold, plus('2026-01-01', days), rules))

	it('leaves a month alone, then drains to the start of its rank and a rank for each stretch after', () => {
		expect([after(0), after(30), after(114), after(198)]).toEqual([650, 650, 525, 400])
		expect(rankOf(after(199), rules)).toBe(2)
		expect(after(396)).toBe(150)
		expect(after(5000)).toBe(50)
	})

	it('stops in a holiday, a day in two of them counted once', () => {
		const away = [{ from: '2026-01-31', to: '2026-04-01' }, { from: '2026-03-01', to: '2026-04-25' }]
		expect(xpOn(gold, plus('2026-01-01', 198), rules, away)).toBeCloseTo(650 - (250 * 84) / 168)
	})

	it('never touches what is still Iron', () => {
		expect(xpOn(of([sets('2026-01-01', 'clean')]), '2030-01-01', rules)).toBe(10)
	})

	it('comes back three times as fast, up to where it was', () => {
		const log = [before('2026-01-01', 'gold'), before('2026-01-01', 'gold'), sets('2026-01-01', 'clean'), sets(plus('2026-01-01', 396), 'clean')]
		const back = of(log)
		expect(back.sets[0]).toMatchObject({ from: 150, recovery: 3, rest: 2 })
		expect(back.xp).toBeCloseTo(150 + 10 * 2 * 3)
		// Eight from its best: a third of eight brings it there, and what is left of the set counts once.
		const near = of([before('2026-01-01', 'gold'), sets('2026-01-01', 'clean'), entry('2026-01-01', [{ kind: 'moved', to: 3 }]), sets('2026-01-02', 'clean')])
		expect(near.xp).toBeCloseTo(410 + 10 - 10 / 3)
	})
})

describe('a check-up', () => {
	const check = (day: string, grade: Grade) => entry(day, [{ grade, minutes: 1.5, check: true }])
	const start = { ...before('2026-01-01', 'gold') }
	const day = plus('2026-01-01', 220)

	it('gives back what faded when the rank holds, and fades it slower from then on', () => {
		const held = of([start, check(day, 'clean')])
		expect(held.sets[0]).toMatchObject({ held: true, from: 400 })
		expect(held.ease).toBe(1.25)
		expect(rankOf(xpOn(held, plus(day, 230), rules), rules)).toBe(3)
	})

	it('fades it faster when it does not', () => {
		const lost = of([start, check(day, 'got')])
		expect(lost.sets[0]!.held).toBe(false)
		expect(lost.sets[0]!.from).toBeLessThan(400)
		expect(lost.ease).toBe(0.8)
	})

	it('says nothing about a skill practised lately, and keeps to its bounds', () => {
		expect(of([start, check('2026-01-10', 'got')])).toMatchObject({ ease: 1 })
		let log = [start]
		for (let i = 1; i < 12; i++) log = [...log, check(plus('2026-01-01', i * 200), 'missed')]
		expect(of(log).ease * rules.fadeDays).toBeCloseTo(rules.fadeLeast)
	})
})

describe('the log from before there were ranks', () => {
	const cold = (day: string, clean: number, more: Partial<LogItem> = {}) => entry(day, [{ kind: 'cold', tries: '1'.repeat(clean) + '0'.repeat(10 - clean), ...more }])

	it('makes everything that had a pass Bronze, and nothing more', () => {
		expect(of([cold('2026-01-01', 9)])).toMatchObject({ xp: 50, open: true })
		expect(of(['01', '02', '05', '12'].map((d) => cold(`2026-01-${d}`, 10))).xp).toBe(50)
		expect(of([cold('2026-01-01', 8)])).toMatchObject({ xp: 0, open: false, lastDay: '2026-01-01' })
		for (const stood of ['unlocked', 'solid', 'mastered', 2] as const) expect(of([before('2026-01-01', stood)]).xp).toBe(50)
		expect(readLog([], { rules, ticked: { a: '2026-01-01' } }).get('a')).toMatchObject({ xp: 50, open: true })
	})

	it('makes the end of a tier Bronze when all its skills held', () => {
		const test = (...clean: number[]) => ({ ...entry('2026-01-01', []), items: [...cold('2026-01-01', clean[0]!, { nodeId: 'a' }).items, ...cold('2026-01-01', clean[1]!, { nodeId: 'b' }).items, { nodeId: 'tier', name: 'T', kind: 'tier' as const, skills: ['a', 'b'] }] })
		expect(of([test(9, 9)], 'tier').open).toBe(true)
		expect(of([test(9, 8)], 'tier').open).toBe(false)
	})
})

describe('theory', () => {
	const read = (day: string) => entry(day, [{ kind: 'read' }])
	const quiz = (day: string, how: 'fine' | 'shaky' = 'fine') => entry(day, [{ kind: 'quiz', how, tries: how === 'fine' ? '111' : '100' }])
	const recall = (day: string, how: 'fine' | 'shaky' = 'fine') => entry(day, [{ kind: 'recall', how }])

	it('is known by a quiz on a later day than it was read, or without reading it', () => {
		expect(of([read('2026-01-01'), quiz('2026-01-01')])).toMatchObject({ read: '2026-01-01', open: false })
		expect(of([read('2026-01-01'), quiz('2026-01-02', 'shaky')]).open).toBe(false)
		expect(of([read('2026-01-01'), quiz('2026-01-02')])).toMatchObject({ open: true, known: '2026-01-02' })
		expect(of([quiz('2026-01-02')]).open).toBe(true)
	})

	it('fades more slowly each time it is recalled', () => {
		const twice = of([recall('2026-01-01'), recall('2026-02-01'), recall('2026-02-01')])
		expect(twice.recalled).toBe(2)
		const often = of(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'].map((d) => recall(d)))
		expect(knownOn(often, '2026-04-29')).toBeGreaterThan(knownOn(twice, '2026-03-01'))
	})
})

describe('an area', () => {
	const area = (...ranks: Rank[]) => areaStanding(ranks, rules)

	it('is the average of its skills, and Master by how many are at the top', () => {
		expect(area(0, 0, 1)).toMatchObject({ rank: 0 })
		expect(area(1, 1, 1)).toMatchObject({ score: 20, rank: 1 })
		expect(area(3, 3)).toMatchObject({ score: 60, rank: 3 })
		expect(area(...Array<Rank>(5).fill(4), ...Array<Rank>(3).fill(5), 2, 2).rank).toBe(5)
		expect(area(...Array<Rank>(10).fill(4))).toMatchObject({ score: 80, rank: 4 })
		expect(area()).toMatchObject({ score: 0, rank: 0 })
	})
})

it('keeps a skill open from Bronze on', () => {
	expect(stateOf(undefined, false)).toBe('locked')
	expect(stateOf(undefined, true)).toBe('available')
	expect(stateOf(of([sets('2026-01-01', 'got')]), false)).toBe('learning')
	expect(stateOf(of([before('2026-01-01', 'bronze')]), false)).toBe('unlocked')
})

describe('counted sets', () => {
	const counted = (did: number, missed = 0, size = 10, more: Partial<LogItem> = {}): Partial<LogItem> => ({ grade: gradeOf({ did, missed }, false, rules), minutes: 1.5, count: { unit: 'reps', did, missed, of: size }, ...more })
	const gained = (stood: LogItem['stood'], ...items: Partial<LogItem>[]) => {
		const { sets } = of([before('2026-01-01', stood), entry('2026-01-01', items)])
		return sets.reduce((sum, s) => sum + s.to - s.from, 0)
	}

	it('go by the share that was good', () => {
		const grade = (did: number, missed: number) => gradeOf({ did, missed }, false, rules)
		expect([grade(10, 0), grade(9, 1), grade(8, 2), grade(5, 5), grade(4, 6), grade(0, 3)]).toEqual(['clean', 'clean', 'got', 'got', 'missed', 'missed'])
		expect(gradeOf({ did: 10, missed: 0 }, true, rules)).toBe('effortless')
		expect(gradeOf({ did: 8, missed: 2 }, true, rules)).toBe('got')
	})

	it('are worth a whole set when they are as long as one, and less or more by the rep', () => {
		expect(gained('silver', counted(10))).toBeCloseTo(10)
		expect(gained('silver', counted(5))).toBeCloseTo(5)
		expect(gained('silver', counted(8, 2))).toBeCloseTo(6.4 + 0.2 * rules.xp[2]![0]!)
		expect(gained('silver', counted(10, 0, 10, { grade: 'effortless' }))).toBeCloseTo(14)
	})

	it('come to the same however the reps are cut into sets, but for what a clean set adds', () => {
		const halves = gained('silver', counted(5), counted(5))
		expect(halves).toBeCloseTo(gained('silver', counted(10)))
		const many = gained('silver', ...Array.from({ length: 6 }, () => counted(5)))
		expect(many).toBeCloseTo(10 * (1 + 0.75 + 0.5))
	})

	it('pay a quarter for good reps in a set the rank has outgrown', () => {
		expect(gained('gold', counted(8, 2))).toBeCloseTo(8 * 0.8 * 0.25)
		expect(gained('gold', counted(10))).toBeCloseTo(10)
	})

	describe('judged rep by rep', () => {
		const judged = (reps: string): Partial<LogItem> => {
			const count = { unit: 'reps' as const, of: 10, ...tally(reps) }
			return { grade: gradeOf(count, false, rules), minutes: 1.5, count }
		}

		it('go by the answer nine of ten reps reached, or half of them for Got it', () => {
			const grade = (reps: string) => judged(reps).grade
			expect([grade('3333333332'), grade('3333322222'), grade('2222222220'), grade('2222222211'), grade('1111111111'), grade('1111100000'), grade('3333000000')]).toEqual(['effortless', 'clean', 'clean', 'got', 'got', 'got', 'missed'])
		})

		it('pay each rep by its own answer, and ten alike as much as a whole set', () => {
			for (const grade of [0, 1, 2, 3]) expect(gained('silver', judged(String(grade).repeat(10)))).toBeCloseTo(rules.xp[2]![grade]!)
			expect(gained('silver', judged('0112223'))).toBeCloseTo(2 * 0.6 + 3 * 1 + 1.4)
		})

		it('pay a quarter for the reps a rank has outgrown, and the others in full', () => {
			expect(gained('gold', judged('1122'))).toBeCloseTo(2 * 0.6 * 0.25 + 2)
		})

		it('can be corrected, and read from a set that was only counted', () => {
			expect([withReps('0213', 'clean', 3), withReps('2123', 'clean', 1), withReps('2', 'clean', 0)]).toEqual(['021322', '213', ''])
			expect([repsOf({ did: 2, missed: 1 }), repsOf({ did: 2, missed: 1, reps: '103' })]).toEqual(['220', '103'])
			expect(sayCount({ unit: 'reps', ...tally('01123') })).toBe('4 of 5 (2 got it, 1 clean, 1 effortless)')
		})
	})

	it('that warm up earn nothing and use up nothing', () => {
		expect(gained('silver', counted(10, 0, 10, { warmup: true }))).toBe(0)
		expect(gained('silver', counted(10, 0, 10, { warmup: true }), counted(10))).toBeCloseTo(10)
	})
})
