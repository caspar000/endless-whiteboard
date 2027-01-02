import { atom } from '@lifeboard/canvas'
import { acceptProposal, getOperation, openProposals, registerOperation, runForAgent, setBoardBridge, type BoardBridge, type OperationContext } from '@lifeboard/node-kit'
import { registerTreeSource, replaceTreeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { practiceOperations } from './operations'
import { setBefore } from './before'
import { checkDay, rankNow, skillState, standing, testOf, testWriter } from './skills'
import { practiceCounts, practiceFields, practiceLog, practiceRoutines, practiceSkills, skillNotes } from './store'

const node = (nodeId: string, name: string, requires: string, kind = 'skill') => ({ nodeId, name, kind, icon: '', sector: '', ring: '', requires })
registerTreeSource({ id: 'practice', standing })
for (const op of practiceOperations) if (!getOperation(op.id)) registerOperation(op)
setBoardBridge({ list: async () => [], open: async () => null, editorFor: () => null } as unknown as BoardBridge)

const run = (id: string, args: object = {}) => runForAgent(id, { editor: null } as OperationContext, args)
const data = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	if (!result.ok) throw new Error(result.error)
	return result.data as Record<string, unknown>
}
const error = async (id: string, args: object = {}) => {
	const result = await run(id, args)
	return result.ok ? '' : result.error
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(new Date('2026-01-20T10:00'))
	checkDay()
	practiceLog.replace({})
	practiceSkills.replace({})
	practiceRoutines.replace({})
	practiceCounts.replace({})
	replaceTreeDefs({
		cards: {
			treeId: 'cards',
			name: 'Cards',
			nodes: [node('root', 'Cards', '', 'root'), node('grip', 'Mechanic’s Grip', '- node: [root]\n- manual: Ten clean'), node('pass', 'Classic Pass', '- node: [grip]\n- manual: Ten clean')],
		},
	})
	practiceFields.replace({ cards: { id: 'cards', at: 1 } })
	return () => vi.useRealTimers()
})

describe('Practice for the agent', () => {
	it('writes down what was said, and the skill follows it', async () => {
		await data('practice.log', { minutes: 20, skills: ['Classic Pass'], sets: ['mechanic’s grip: clean x2', 'Mechanic’s Grip: got it'], day: '2026-01-02', note: 'Calm' })
		expect(practiceLog.all()).toHaveLength(1)
		expect(practiceLog.all()[0]).toMatchObject({ by: 'claude', minutes: 20, note: 'Calm', items: [{ nodeId: 'grip', kind: 'set', grade: 'clean' }, { nodeId: 'grip', grade: 'clean' }, { nodeId: 'grip', grade: 'got' }, { nodeId: 'pass', kind: 'free' }] })
	})

	it('refuses what it cannot place, and writes nothing', async () => {
		expect(await error('practice.log', { minutes: 5, skills: ['pass thing'] })).toContain('Close: Classic Pass')
		expect(await error('practice.log', { minutes: 5, sets: ['Classic Pass: great'] })).toContain('skill: clean')
		expect(await error('practice.log', { minutes: 5, sets: ['Classic Pass'] })).toContain('skill: clean')
		expect(await error('practice.log', { minutes: 5, skills: ['Classic Pass'], day: 'yesterday' })).toContain('YYYY-MM-DD')
		expect(practiceLog.all()).toEqual([])
	})

	it('proposes a test, which counts once accepted and says where it is from', async () => {
		expect(await data('practice.teach', { skill: 'Classic Pass', test: 'Ten with no flash', source: 'Card College 3' })).toMatchObject({ proposed: 'Classic Pass' })
		expect(testOf('pass')).toBe('Ten clean')
		const [proposal] = openProposals()
		expect(proposal!.changes).toEqual(['Test: Ten with no flash', 'From Card College 3'])
		expect((await acceptProposal(proposal!.id, null)).ok).toBe(true)
		expect(testOf('pass')).toBe('Ten with no flash')
		expect(testWriter('pass')).toEqual({ by: 'claude', from: 'Card College 3' })
		expect(openProposals()).toEqual([])
	})

	it('describes any node, and a branch only that', async () => {
		await data('practice.teach', { skill: 'root', about: 'Everything done with a deck.' })
		expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(skillNotes('root')).toMatchObject({ about: 'Everything done with a deck.', aboutBy: 'claude', aboutFrom: '' })
		expect(await error('practice.teach', { skill: 'root', test: 'Ten clean' })).toContain('nothing to tick by hand')
		const read = await data('practice.read', { skill: 'root' })
		expect(read).toMatchObject({ type: 'branch', standing: '0 of 2 unlocked', about: 'Everything done with a deck.', aboutFrom: 'made up', inReach: ['Mechanic’s Grip'] })
		expect(read).not.toHaveProperty('drill')
	})

	it('tells where a skill stands', async () => {
		expect(await data('practice.read', { skill: 'Classic Pass' })).toMatchObject({ id: 'pass', rank: 'Iron', xp: 0, nextRankAt: 50, test: 'Ten clean' })
		expect(await data('practice.read', { find: 'grip' })).toMatchObject({ skills: [{ id: 'grip' }] })
		expect(await data('practice.read')).toMatchObject({ trees: ['Cards'], latest: [] })
	})

	it('proposes what was learnt before, and accepted it is in the log', async () => {
		const accept = async () => expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(await data('practice.before', { skills: ['Classic Pass: silver'], prerequisites: true, day: '2026-01-02' })).toMatchObject({
			proposed: 'Set how far 2 skills are',
			changes: ['As of 2026-01-02', 'Classic Pass: Silver instead of Locked', 'Mechanic’s Grip: Bronze instead of Available'],
		})
		expect(practiceLog.all()).toEqual([])
		await accept()
		expect(['pass', 'grip'].map(skillState)).toEqual(['unlocked', 'unlocked'])
		expect(practiceLog.all()).toMatchObject([{ by: 'claude', day: '2026-01-02', minutes: 0 }])

		// Said again, it replaces what was said, down as well as up.
		await data('practice.before', { skills: ['Classic Pass: bronze', 'grip: none'] })
		expect(openProposals()[0]!.changes).toEqual(['Classic Pass: Bronze instead of Silver', 'Mechanic’s Grip: no longer set as Bronze'])
		await accept()
		expect(practiceLog.all()).toHaveLength(1)
		expect(await data('practice.read', { skill: 'pass' })).toMatchObject({ xp: 50, standing: 'Bronze', learntBefore: expect.stringContaining('Bronze') })
		expect(skillState('grip')).toBe('available')
	})

	it('sets a whole branch but for the skills named, and practises its tree first', async () => {
		practiceFields.replace({})
		await data('practice.before', { skills: ['root: diamond', 'Classic Pass: none'] })
		expect(openProposals()[0]!.changes).toEqual(['Start practising Cards', 'Mechanic’s Grip: Diamond instead of Available'])
		expect((await acceptProposal(openProposals()[0]!.id, null)).ok).toBe(true)
		expect(practiceFields.all()).toHaveLength(1)
		expect(['grip', 'pass'].map(skillState)).toEqual(['unlocked', 'available'])
	})

	it('refuses a stage it doesn’t know, a day to come and what is so already', async () => {
		expect(await error('practice.before', { skills: ['Classic Pass: good'] })).toContain('skill: bronze')
		expect(await error('practice.before', { skills: ['Classic Pass'] })).toContain('skill: bronze')
		expect(await error('practice.before', { skills: ['Nothing: bronze'] })).toContain('No practised skill')
		expect(await error('practice.before', { skills: ['Classic Pass: bronze'], day: '2999-01-01' })).toContain('YYYY-MM-DD')
		setBefore(new Map([['pass', 'silver']]))
		expect(await error('practice.before', { skills: ['Classic Pass: silver'] })).toContain('that far already')
	})

	it('keeps what is set by hand on a day in one entry, and drops it when all is taken back', () => {
		setBefore(new Map([['grip', 'unlocked']]))
		setBefore(new Map([['pass', 'platinum']]))
		expect(practiceLog.all()).toHaveLength(1)
		expect(rankNow('pass')).toBe(4)
		setBefore(new Map([['pass', null], ['grip', null]]))
		expect(practiceLog.all()).toEqual([])
	})

	it('counts something shown to people as done, and theory as known', () => {
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', 'Cards', '', 'root'), node('show', 'First Show', '- node: [root]\n- manual: Perform it for 3 people'), node('facts', 'History', '- node: [root]\n- manual: Know it', 'theory')] } })
		expect(standing('show')).toBeNull()
		setBefore(new Map([['show', 'gold'], ['facts', 'silver']]))
		expect(standing('show')).toMatchObject({ met: true, caption: 'Done' })
		expect(standing('facts')).toMatchObject({ met: true, caption: 'Known' })
	})

	it('moves practice to the skill that took its place, with its XP', async () => {
		await data('practice.log', { minutes: 5, sets: ['Classic Pass: clean x2'] })
		await data('practice.note', { skill: 'Classic Pass', text: 'Left hand still' })
		await data('practice.list', { skill: 'Classic Pass', list: 'working' })
		const xp = skillState('pass')
		const nodes = [node('root', 'Cards', '', 'root'), node('grip', 'Mechanic’s Grip', '- node: [root]\n- manual: Ten clean'), node('shift', 'The Shift', '- node: [grip]\n- manual: Ten clean')]
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes, removed: ['pass'] } })
		expect((await data('practice.read')).inNoTree).toEqual([{ id: 'pass', name: 'Classic Pass', kept: '2 sets, 1 note' }])

		expect(await error('practice.move', { skills: ['pass'] })).toContain('isn\'t "old skill > new skill"')
		expect(await error('practice.move', { skills: ['nothing > The Shift'] })).toBe('Nothing is kept of "nothing".')
		expect(await error('practice.move', { skills: ['pass > root'] })).toContain('not something to practise')
		await data('practice.move', { skills: ['Classic Pass > The Shift'] })
		const proposal = openProposals().at(-1)!
		expect(proposal.changes).toEqual(['Classic Pass (in no tree) to The Shift: 2 sets, 1 note'])
		expect(practiceLog.all()[0]!.items[0]!.nodeId).toBe('pass')
		expect((await acceptProposal(proposal.id, null)).ok).toBe(true)
		expect(practiceLog.all()[0]!.items.map((i) => [i.nodeId, i.name])).toEqual([['shift', 'The Shift'], ['shift', 'The Shift']])
		expect(skillState('shift')).toEqual(xp)
		expect(skillNotes('shift').list).toBe('working')
		expect(practiceSkills.one('pass')).toBeUndefined()
		expect(await data('practice.read')).not.toHaveProperty('inNoTree')
	})
	it('takes days and skills out of the log once accepted, with their XP', async () => {
		await data('practice.log', { minutes: 20, sets: ['Classic Pass: clean x2', 'Mechanic’s Grip: got'], day: '2026-01-02' })
		await data('practice.log', { minutes: 5, skills: ['Classic Pass'], day: '2026-01-03', note: 'Cold hands' })
		await data('practice.log', { minutes: 10, sets: ['Classic Pass: got'], day: '2026-01-04' })
		expect(await error('practice.unlog')).toBe('Give days, skills or entries.')
		expect(await error('practice.unlog', { days: ['2 January'] })).toContain('YYYY-MM-DD')
		expect(await error('practice.unlog', { days: ['2026-01-05'] })).toBe('Nothing in the log matches.')
		expect(await error('practice.unlog', { skills: ['Shuffle'] })).toBe('Nothing is kept of "Shuffle".')
		expect(await error('practice.unlog', { entries: ['nope'] })).toContain('No entry')

		// The pass is in no tree any more, and still found by its name.
		replaceTreeDefs({ cards: { treeId: 'cards', name: 'Cards', nodes: [node('root', 'Cards', '', 'root'), node('grip', 'Mechanic’s Grip', '- node: [root]\n- manual: Ten clean')], removed: ['pass'] } })
		await data('practice.unlog', { days: ['2026-01-02', '2026-01-03'], skills: ['Classic Pass'] })
		const first = openProposals().at(-1)!
		expect(first.changes).toEqual(['2026-01-02, 20 min: Classic Pass (2 sets). Mechanic’s Grip and its 20 minutes stay', '2026-01-03, 5 min: Classic Pass. Its note goes too: Cold hands'])
		expect(practiceLog.all()).toHaveLength(3)
		expect((await acceptProposal(first.id, null)).ok).toBe(true)
		expect(practiceLog.all().map((e) => [e.day, e.items.map((i) => i.nodeId)])).toEqual([['2026-01-02', ['grip']], ['2026-01-04', ['pass']]])

		// A branch stands for its skills, and a skill with nothing left is where it began.
		await data('practice.unlog', { skills: ['root'] })
		expect((await acceptProposal(openProposals().at(-1)!.id, null)).ok).toBe(true)
		expect(practiceLog.all().map((e) => e.day)).toEqual(['2026-01-04'])
		expect(await data('practice.read', { skill: 'grip' })).toMatchObject({ xp: 0, rank: 'Iron' })

		await data('practice.unlog', { entries: [practiceLog.all()[0]!.id] })
		expect((await acceptProposal(openProposals().at(-1)!.id, null)).ok).toBe(true)
		expect(practiceLog.all()).toEqual([])
	})
	it('gives logged sets the length their exercise has now, once accepted', async () => {
		const exercise = { id: 'cards/mirror', name: 'Mirror', skill: 'pass', uses: [], do: '', minutes: 2, show: null, results: { missed: '', got: '', clean: '', effortless: '' } }
		const mirror = atom('mirror', exercise)
		registerTreeSource({ id: 'test-exercises', exercises: () => [mirror.get()] })
		await data('practice.log', { minutes: 6, sets: ['Classic Pass: effortless x3'] })
		// A set of an exercise that is gone keeps its own.
		const gone = { id: 'old', kind: 'session' as const, at: 1, day: '2026-01-20', minutes: 2, note: '', items: [{ nodeId: 'grip', name: 'Grip', kind: 'set' as const, grade: 'clean' as const, minutes: 2, exercise: 'cards/gone' }] }
		practiceLog.put(gone)
		expect(await error('practice.recount')).toContain('already')

		mirror.set({ ...exercise, minutes: 3 })
		expect(await data('practice.read', { skill: 'pass' })).toMatchObject({ xp: 48, rank: 'Iron' })
		expect(await error('practice.recount', { skills: ['grip'] })).toContain('already')
		await data('practice.recount')
		const proposal = openProposals().at(-1)!
		expect(proposal.changes).toEqual(['Classic Pass: 3 sets at 3 min instead of 2 min, 48 to 59 XP, Iron to Bronze'])
		expect(await data('practice.read', { skill: 'pass' })).toMatchObject({ xp: 48 })
		expect((await acceptProposal(proposal.id, null)).ok).toBe(true)
		expect(await data('practice.read', { skill: 'pass' })).toMatchObject({ xp: 59, rank: 'Bronze' })
		expect(practiceLog.one('old')).toEqual(gone)
	})
})

describe('Counted sets for the agent', () => {
	const YAML = 'name: Hands\nsteps:\n  - { exercise: Classic Pass, count: 8 reps, values: [weight kg], sets: [warmup 4, 8 weight=5 + 3, max], with: [Mechanic’s Grip], rest: 90, minutes: 12 }\n  - { revise: 2, minutes: 4 }\n'
	const accept = async () => {
		for (const p of openProposals()) await acceptProposal(p.id, null)
	}

	it('logs reps with what they were done with', async () => {
		await data('practice.log', { minutes: 5, sets: ['Classic Pass: 8/10 weight=60', 'Classic Pass: warmup 5'] })
		expect(practiceLog.all()[0]!.items).toMatchObject([
			{ kind: 'set', grade: 'got', count: { unit: 'reps', did: 8, missed: 2 }, values: { weight: 60 } },
			{ kind: 'set', warmup: true, count: { did: 5, missed: 0 } },
		])
	})

	it('logs how each rep went', async () => {
		await data('practice.log', { minutes: 5, sets: ['Classic Pass: missed=1 got=3 clean=5 effortless=1 weight=60'] })
		expect(practiceLog.all()[0]!.items).toMatchObject([{ grade: 'got', count: { unit: 'reps', did: 9, missed: 1, reps: '0111222223' }, values: { weight: 60 } }])
	})

	it('saves a routine once accepted, and reads it back as it was written', async () => {
		await data('practice.routine.change', { yaml: YAML })
		expect(practiceRoutines.all()).toEqual([])
		await accept()
		const [routine] = practiceRoutines.all()
		expect(routine).toMatchObject({ name: 'Hands', steps: [{ nodeId: 'pass', sets: 3, with: [{ nodeId: 'grip' }], rest: 90, plan: [{ kind: 'warmup', of: [4, 0] }, { kind: 'normal', of: [8, 3], values: [{ weight: 5 }, {}] }, { kind: 'max' }] }, { kind: 'revise', sets: 2 }] })
		expect(practiceCounts.all()[0]).toMatchObject({ unit: 'reps', of: 8, values: [{ name: 'weight', unit: 'kg' }] })

		const read = ((await data('practice.routine.read')).routines as { yaml: string }[])[0]!.yaml
		await data('practice.routine.change', { routine: 'hands', yaml: read.replace('name: Hands', 'name: Hands again') })
		await accept()
		expect(practiceRoutines.all()).toMatchObject([{ id: routine!.id, name: 'Hands again', steps: routine!.steps }])
	})

	it('says all that is wrong with a routine', async () => {
		const said = await error('practice.routine.change', { yaml: 'name: X\nsteps:\n  - { exercise: Nothing }\n  - { exercise: Classic Pass, sets: [many] }\n' })
		expect(said).toContain('"Nothing"')
		expect(said).toContain('"many"')
	})
})
