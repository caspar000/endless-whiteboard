import { defineOperation, fail, newRecordId, ok, type JsonValue, type RegisteredOperation } from '@lifeboard/node-kit'
import { getTreeDef, getTreeDefs, RANKS, treeGraph } from '@lifeboard/skill-tree'
import { beforeItem, isThatFar, lockedBefore, setBefore } from './before'
import { blankDraft, problemWith } from './entryDraft'
import { isDay } from './days'
import { exerciseFor, exercisesOf, stepOf } from './exercises'
import { AREA_RANKS, GRADE_NAMES, GRADES, gradeOf, rankOf, sayQuiz, saySet, STOOD_RANKS, tally, towardsNext, withReps, type Counted, type LogEntry, type LogItem, type Stood } from './rules'
import { keptPractice, lostPractice, movePractice, type Kept } from './move'
import { findTurn, readRoutine, routineYaml, sayStep, sayValue } from './routineYaml'
import { openSkill } from './session'
import { aboutOf, areaOf, branchOf, conditionsOf, fields, freshOf, missingFor, nodeName, practisedSkills, rankedIn, recordOf, recordsBy, skillInfo, skillLabel, standingOfSkills, stoodLabel, testOf, testWriter, today, treesToPractise, xpOf, xpToday } from './skills'
import { editSkill, notesOf, practiceCounts, practiceFields, practiceLog, practiceNotes, practiceRoutines, putInList, settings, skillNotes, skillsIn, type Routine } from './store'

/** Practice for the agent: it reads where you stand, writes down what you say you did, and proposes tests and drills. */

/** Every practised skill by name, with its id after it when two share one. */
export function skillChoices(): { label: string; nodeId: string }[] {
	const skills = [...practisedSkills().values()]
	const count = new Map<string, number>()
	for (const s of skills) count.set(s.name, (count.get(s.name) ?? 0) + 1)
	return skills.map((s) => ({ nodeId: s.nodeId, label: count.get(s.name)! > 1 ? `${s.name} (${s.nodeId})` : s.name }))
}

/** A practised skill by its label, its name or its id. */
export const findSkill = (asked: string): string | undefined => {
	const want = asked.trim()
	const all = skillChoices()
	return (practisedSkills().has(want) ? want : undefined) ?? (all.find((s) => s.label === want) ?? all.find((s) => s.label.toLowerCase() === want.toLowerCase()))?.nodeId
}

/** Any node, a pillar or the middle of a tree too: by its id, as the agent is told of an open window. */
const findNode = (asked: string): string | undefined => findSkill(asked) ?? (skillInfo(asked.trim()) ? asked.trim() : undefined)

/** Why a name found nothing, with the names nearest to it. */
function noSkill(asked: string): string {
	const words = asked.toLowerCase().split(/\W+/).filter((w) => w.length > 2)
	const near = skillChoices().filter((s) => words.some((w) => s.label.toLowerCase().includes(w))).slice(0, 12)
	return `No practised skill "${asked}".${near.length ? ` Close: ${near.map((s) => s.label).join(', ')}.` : ' practice.read with find searches them.'}`
}

/** Reads "Classic Pass: silver". `null` takes back what was said before. The stages from before there were ranks still read. */
function readStood(said: string): Stood | null | undefined {
	const word = said.trim().toLowerCase()
	const rank = STOOD_RANKS.find((r) => r === word)
	if (rank) return rank
	if (['unlocked', 'known', 'passed', 'done', 'solid', 'mastered'].includes(word)) return 'unlocked'
	return word === 'none' ? null : undefined
}

/** A skill of any confirmed tree, practised or not. `undefined` when none or several go by the name. */
function findInTrees(asked: string): string | undefined {
	const want = asked.trim().toLowerCase()
	const named = [...treeGraph(getTreeDefs()).nodes.values()].filter((n) => n.def.name.toLowerCase() === want)
	return findNode(asked) ?? (named.length === 1 ? named[0]!.def.nodeId : undefined)
}

interface BeforePlan {
	skills: Map<string, Stood | null>
	/** Trees that have to be practised first: only those keep score. */
	trees: { id: string; name: string }[]
	day: string
}

/** What was asked of `practice.before`, skill by skill, or why it can't be. */
function planBefore({ skills: lines, prerequisites, day = today() }: { skills: readonly string[]; prerequisites?: boolean; day?: string }): BeforePlan | string {
	if (!isDay(day) || day > today()) return 'Write the day as YYYY-MM-DD, today or before.'
	const whole = new Map<string, Stood | null>()
	const own = new Map<string, Stood | null>()
	for (const line of lines) {
		// A name can hold a colon, and an id can.
		const at = line.lastIndexOf(':')
		const stood = at < 0 ? undefined : readStood(line.slice(at + 1))
		if (stood === undefined) return `"${line}" isn't "skill: bronze", or silver, gold, platinum, diamond, known, done or none.`
		const asked = line.slice(0, at)
		const nodeId = findInTrees(asked)
		if (!nodeId) return noSkill(asked)
		if (skillInfo(nodeId)?.type !== 'branch') own.set(nodeId, stood)
		else {
			const on = branchOf(nodeId).skills.filter((id) => skillInfo(id)?.type !== 'branch')
			if (!on.length) return `${nodeName(nodeId)} has nothing to set: its tree opens it by itself.`
			for (const id of on) whole.set(id, stood)
		}
	}
	const skills = new Map([...whole, ...own])
	if (prerequisites) for (const id of lockedBefore([...skills].flatMap(([id, stood]) => (stood === null ? [] : [id])))) if (!skills.has(id)) skills.set(id, 'unlocked')
	for (const [id, stood] of skills) {
		const said = recordOf(id)?.before
		const same = stood === null ? !said : said ? said.day === day && said.stood === beforeItem(id, stood).stood : isThatFar(id, stood)
		if (same) skills.delete(id)
	}
	if (!skills.size) return lines.length ? 'They are that far already. XP from the log can only be taken away by editing the log.' : 'Name at least one skill.'

	const trees = new Map<string, string>()
	for (const id of skills.keys()) {
		if (practisedSkills().has(id)) continue
		const own = skillInfo(id)!.treeId
		const tree = treesToPractise().find((t) => t.id === own)
		if (!tree) return `${nodeName(id)} is in a tree that can't be practised yet${getTreeDef(own)?.draft ? ': it is a draft, which the user confirms on its board first' : ''}.`
		trees.set(own, tree.name)
	}
	return { skills, day, trees: [...trees].map(([id, name]) => ({ id, name })) }
}

const areaSaid = (area: string): JsonValue => {
	const { score, rank, counts } = standingOfSkills(rankedIn(area))
	return { rank: AREA_RANKS[rank]!, score: Math.round(score), skills: Object.fromEntries(counts.flatMap((n, i) => (n ? [[RANKS[i]!, n]] : []))) }
}

const sayKept = ({ sets, other, notes }: Kept): string => {
	const parts = [...(sets ? [`${sets} ${sets === 1 ? 'set' : 'sets'}`] : []), ...(other ? [`${other} other ${other === 1 ? 'line' : 'lines'} of the log`] : []), ...(notes ? [`${notes} ${notes === 1 ? 'note' : 'notes'}`] : [])]
	return parts.join(', ') || 'its place on a list, test or drill'
}

/** What is kept of a skill, in a tree or not, by its id or its name. Or why it can't be told. */
function keptOf(asked: string, kept: ReadonlyMap<string, Kept>): Kept | string {
	const named = [...kept.values()].filter((k) => k.name.toLowerCase() === asked.toLowerCase())
	const one = kept.get(asked) ?? (named.length === 1 ? named[0] : undefined)
	return one ?? (named.length ? `Several skills called "${asked}" have practice: ${named.map((k) => k.id).join(', ')}. Give the id.` : `Nothing is kept of "${asked}".`)
}

/** Reads "old-id > Classic Pass" lines, or says what is wrong with one. */
function planMove(lines: readonly string[]): { moves: Map<string, string>; said: string[] } | string {
	const kept = keptPractice()
	const moves = new Map<string, string>()
	const said: string[] = []
	for (const line of lines) {
		const [asked, into, ...rest] = line.split('>').map((s) => s.trim())
		if (!asked || !into || rest.length) return `"${line}" isn't "old skill > new skill".`
		const from = keptOf(asked, kept)
		if (typeof from === 'string') return from
		const to = findInTrees(into)
		if (!to) return noSkill(into)
		if (skillInfo(to)?.type === 'branch') return `${nodeName(to)} is not something to practise, so nothing can be kept under it.`
		if (to === from.id) return `${from.name} is that skill already.`
		if (moves.has(from.id)) return `${from.name} is there twice.`
		moves.set(from.id, to)
		said.push(`${from.name}${skillInfo(from.id) ? '' : ' (in no tree)'} to ${nodeName(to)}: ${sayKept(from)}`)
	}
	const onwards = [...moves.values()].find((to) => moves.has(to))
	if (onwards) return `${nodeName(onwards)} is moved and moved to in one call. Make two calls.`
	return moves.size ? { moves, said } : 'Name at least one skill.'
}

/** What a call asks to take out of the log, entry by entry, or why it can't be. */
function planUnlog({ days, skills, entries }: { days?: readonly string[]; skills?: readonly string[]; entries?: readonly string[] }): { cuts: { entry: LogEntry; left: LogItem[] }[]; said: string[] } | string {
	if (!days?.length && !skills?.length && !entries?.length) return 'Give days, skills or entries.'
	if (days?.some((d) => !isDay(d))) return 'Write each day as YYYY-MM-DD.'
	const missing = entries?.find((id) => !practiceLog.one(id))
	if (missing) return `No entry "${missing}" in the log.`
	const kept = keptPractice()
	const ids = new Set<string>()
	for (const asked of (skills ?? []).map((s) => s.trim())) {
		const branch = findInTrees(asked)
		if (branch && skillInfo(branch)?.type === 'branch') {
			for (const id of branchOf(branch).skills) ids.add(id)
			continue
		}
		const one = keptOf(asked, kept)
		if (typeof one === 'string') return one
		ids.add(one.id)
	}
	const cuts = practiceLog
		.all()
		.filter((e) => (!days?.length || days.includes(e.day)) && (!entries?.length || entries.includes(e.id)))
		.map((entry) => ({ entry, left: skills?.length ? entry.items.filter((i) => !ids.has(i.nodeId)) : [] }))
		.filter(({ entry, left }) => !skills?.length || left.length < entry.items.length)
		.sort((a, b) => a.entry.day.localeCompare(b.entry.day) || a.entry.at - b.entry.at)
	if (!cuts.length) return 'Nothing in the log matches.'
	return { cuts, said: cuts.map(({ entry, left }) => sayCut(entry, left)) }
}

/**
 * A set keeps the minutes its exercise had when it was logged, so an exercise changed later moves no rank
 * by itself. This gives the sets the minutes it has now, and says what that does to each skill.
 */
function planRecount(skills: readonly string[] = []): { entries: LogEntry[]; said: string[] } | string {
	const only = new Set<string>()
	for (const asked of skills) {
		const nodeId = findSkill(asked)
		if (!nodeId) return noSkill(asked)
		only.add(nodeId)
	}
	const changed = new Map<string, { sets: number; was: Set<string>; now: Set<string> }>()
	const recounted = practiceLog.all().map((entry): LogEntry => {
		const items = entry.items.map((item) => {
			if (item.kind !== 'set' || (only.size && !only.has(item.nodeId))) return item
			// One logged without naming its exercise took the length of the skill's first.
			const exercises = exercisesOf(item.nodeId)
			const its = item.exercise ? exercises.find((e) => e.id === item.exercise) : exercises[0]
			if (!its) return item
			const { minutes, count } = exerciseFor({ ...stepOf(item.nodeId), exercise: its.id })
			const of = item.count && count?.unit === item.count.unit ? count.of : item.count?.of
			if (minutes === item.minutes && of === item.count?.of) return item
			const told = changed.get(item.nodeId) ?? { sets: 0, was: new Set<string>(), now: new Set<string>() }
			const say = (min: number, size?: number) => `${min} min${size === undefined || of === item.count?.of ? '' : ` and a normal set of ${size}`}`
			changed.set(item.nodeId, { sets: told.sets + 1, was: told.was.add(say(item.minutes ?? settings().rules.setMinutes, item.count?.of)), now: told.now.add(say(minutes, of)) })
			return { ...item, minutes, ...(item.count && of ? { count: { ...item.count, of } } : {}) }
		})
		return items.some((item, i) => item !== entry.items[i]) ? { ...entry, items } : entry
	})
	if (!changed.size) return 'Every set has the length of its exercise already.'
	const after = recordsBy(settings().rules, recounted)
	const each = (of: Set<string>) => [...of].sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ')
	const said = [...changed].map(([id, { sets, was, now }]) => {
		const [from, to] = [xpOf(id), after.has(id) ? xpToday(after.get(id)!) : 0]
		const [had, has] = [rankOf(from, settings().rules), rankOf(to, settings().rules)]
		return `${nodeName(id)}: ${sets} ${sets === 1 ? 'set' : 'sets'} at ${each(now)} instead of ${each(was)}, ${Math.round(from)} to ${Math.round(to)} XP, ${had === has ? `still ${RANKS[has]}` : `${RANKS[had]} to ${RANKS[has]}`}`
	})
	return { entries: recounted.filter((e, i) => e !== practiceLog.all()[i]), said }
}

/** "2026-12-27, 20 min: Classic Pass (3 sets), Shuffle", and what stays of the entry. */
function sayCut(entry: LogEntry, left: readonly LogItem[]): string {
	const gone = new Map<string, { name: string; sets: number }>()
	for (const item of entry.items) {
		if (left.includes(item)) continue
		const had = gone.get(item.nodeId) ?? { name: skillInfo(item.nodeId)?.name || item.name || item.nodeId, sets: 0 }
		gone.set(item.nodeId, { ...had, sets: had.sets + (item.kind === 'set' ? 1 : 0) })
	}
	const names = [...gone.values()].map(({ name, sets }) => (sets ? `${name} (${sets} ${sets === 1 ? 'set' : 'sets'})` : name)).join(', ')
	const rest = left.length ? `. ${[...new Set(left.map((i) => i.name))].join(', ')} and its ${Math.round(entry.minutes)} minutes stay` : entry.note ? `. Its note goes too: ${entry.note}` : ''
	return `${entry.day}, ${Math.round(entry.minutes)} min: ${names || 'no skills'}${rest}`
}

const SET_HELP = '"skill: clean", "skill: 8/10", "skill: missed=1 got=3 clean=6", "skill: 5 weight=60", "skill: 10/10 effortless x3" or "skill: warmup 10"'

/** A line such as `Back Squat: 5/5 weight=60 effortless x3`, as the sets it says. Or why it can't be read. */
function readSets(line: string): LogItem[] | string {
	const at = line.lastIndexOf(':')
	const asked = line.slice(0, at)
	const turn = at < 0 ? undefined : findTurn(asked)
	const nodeId = turn?.nodeId ?? (at < 0 ? undefined : findSkill(asked))
	if (at < 0) return `"${line}" isn't ${SET_HELP}.`
	if (!nodeId) return noSkill(asked)
	if (skillInfo(nodeId)?.type !== 'physical') return `${nodeName(nodeId)} isn't graded in sets. Leave it in skills.`
	const exercise = exerciseFor({ ...stepOf(nodeId), exercise: turn?.exercise ?? '' })
	const values: Record<string, number> = {}
	let [times, said, warmup, effortless] = [1, null as Pick<Counted, 'did' | 'missed' | 'reps'> | null, false, false]
	let grade = GRADES.find((g) => GRADE_NAMES[g].toLowerCase() === line.slice(at + 1).trim().toLowerCase())
	for (const word of grade ? [] : line.slice(at + 1).trim().toLowerCase().split(/\s+/).filter(Boolean)) {
		const value = /^([\p{L}_-]+)=(-?\d+(?:\.\d+)?)$/u.exec(word)
		const count = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(word)
		const more = /^[x×](\d+)$/.exec(word)
		const judged = value && GRADES.find((g) => g === value[1])
		if (judged) said = tally(withReps(said?.reps ?? '', judged, Number(value[2])))
		else if (value) values[value[1]!] = Number(value[2])
		else if (more) times = Math.min(50, Math.max(1, Number(more[1])))
		else if (count && !said) said = { did: Number(count[1]), missed: Math.max(0, Number(count[2] ?? count[1]) - Number(count[1])) }
		else if (/^warm-?up$/.test(word)) warmup = true
		else if (word === 'effortless') effortless = true
		else if (GRADES.some((g) => g === word)) grade = GRADES.find((g) => g === word)
		else if (word !== 'it') return `"${line}" isn't ${SET_HELP}.`
	}
	if (said && said.did + said.missed > 0) grade = gradeOf(said, effortless, settings().rules)
	else grade ??= effortless ? 'effortless' : undefined
	if (!grade) return `"${line}" isn't ${SET_HELP}.`
	const item: LogItem = {
		nodeId,
		name: nodeName(nodeId),
		kind: 'set',
		grade,
		minutes: exercise.minutes,
		...(exercise.id && exercisesOf(nodeId).length === 1 || (exercise.id && asked.trim().toLowerCase() === exercise.name.toLowerCase()) ? { exercise: exercise.id } : {}),
		...(said ? { count: { ...said, ...(said.reps && exercise.count?.unit !== 'reps' ? { unit: 'reps' as const, of: 10 } : { unit: exercise.count?.unit ?? 'reps', of: exercise.count?.of ?? 10 }) } } : {}),
		...(Object.keys(values).length ? { values } : {}),
		...(warmup ? { warmup: true } : {}),
	}
	return Array.from({ length: times }, () => item)
}

/** A saved routine by its name or id. */
function findRoutine(asked: string): Routine | string {
	const want = asked.trim().toLowerCase()
	const all = practiceRoutines.all()
	const found = all.filter((r) => r.id === asked.trim() || r.name.toLowerCase() === want)
	return found.length === 1 ? found[0]! : found.length ? `Several routines are called "${asked}": ${found.map((r) => r.id).join(', ')}. Give the id.` : `No routine "${asked}". Saved: ${all.map((r) => r.name).join(', ') || 'none yet'}.`
}

/** What a call asks of the saved routines, or why it can't be done. */
function planRoutine({ routine, yaml, remove }: { routine?: string; yaml?: string; remove?: boolean }) {
	const old = routine ? findRoutine(routine) : undefined
	if (typeof old === 'string') return old
	if (remove) return old ? { old, title: `Delete the routine ${old.name}`, changes: old.steps.map(sayStep) } : 'Say which routine to delete.'
	if (!yaml) return 'Give the routine as YAML, or remove.'
	const next = readRoutine(yaml)
	if (Array.isArray(next)) return next.join('\n')
	const had = new Set(old?.steps.map(sayStep))
	const will = next.steps.map(sayStep)
	const changes = [
		...(old && old.name !== next.name ? [`Call it ${next.name}`] : []),
		...will.map((line) => (old && !had.has(line) ? `New: ${line}` : line)),
		...[...had].filter((line) => !will.includes(line)).map((line) => `Out: ${line}`),
		...next.counts.map((c) => `Count ${allNames().get(c.id) ?? nodeName(c.id)} ${c.unit ? `in ${c.unit}, ${c.of} a normal set` : 'as a whole piece'}${c.values.length ? `, with ${c.values.map(sayValue).join(' and ')}` : ''}, in every routine`),
	]
	return { old, next, title: old ? `Change the routine ${old.name}` : `Save the routine ${next.name}`, changes }
}
const allNames = () => new Map([...practisedSkills().keys()].flatMap((id) => exercisesOf(id).map((e) => [e.id, e.name || nodeName(id)] as const)))

const SKILL = { type: 'string', description: 'The skill, by name or node id.', required: true } as const

const brief = (nodeId: string): JsonValue => ({ id: nodeId, name: nodeName(nodeId), standing: skillLabel(nodeId) })

export const openOperation = defineOperation({
	id: 'practice.skill.open',
	title: 'Open a skill to practise',
	description: 'Opens the window of a skill the person practises: its rank, exercises, test, notes and recordings.',
	params: { skill: { ...SKILL, liveChoices: () => skillChoices().map((s) => s.label) } },
	readOnly: true,
	run: async (_ctx, { skill }) => {
		const nodeId = findSkill(skill)
		if (!nodeId) return fail(noSkill(skill))
		openSkill(nodeId)
		return ok({ opened: nodeId, name: nodeName(nodeId) })
	},
})

export const practiceOperations: readonly RegisteredOperation[] = [
	openOperation,
	defineOperation({
		id: 'practice.read',
		title: 'Read practice',
		description:
			'Where the user stands in what they practise. With skill: everything about it: its rank and XP, last sets, exercises, test, drill, notes and what comes first. A branch also has the rank of its area. With find: the practised skills whose names match. With neither: what they are working on, the queue, the latest entries of the log, and practice of skills that are in no tree any more (inNoTree).',
		params: {
			skill: { type: 'string', description: 'One skill, by name or node id.' },
			find: { type: 'string', description: 'Words in a skill’s name.' },
		},
		readOnly: true,
		run: async (_ctx, { skill, find }) => {
			if (find) return ok({ skills: skillChoices().filter((s) => s.label.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 50).map((s) => brief(s.nodeId)) })
			if (!skill) {
				const lost = lostPractice()
				const log = [...practiceLog.all()].sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at)
				return ok({
					today: today(),
					trees: fields().map((f) => f.name),
					workingOn: skillsIn('working').map(brief),
					queue: skillsIn('queue').map(brief),
					latest: log.slice(0, 8).map((e) => ({ id: e.id, day: e.day, minutes: e.minutes, skills: e.items.map((i) => i.name), note: e.note })),
					...(lost.length ? { inNoTree: lost.map((k) => ({ id: k.id, name: k.name, kept: sayKept(k) })), next: 'practice.move puts it under the skill that took its place.' } : {}),
				})
			}
			const nodeId = findNode(skill)
			const info = nodeId && skillInfo(nodeId)
			if (!info) return fail(noSkill(skill))
			const record = recordOf(info.nodeId)
			const { by, from } = testWriter(info.nodeId)
			const notes = skillNotes(info.nodeId)
			const described = aboutOf(info.nodeId)
			return ok({
				id: info.nodeId,
				name: info.name,
				type: info.type,
				standing: skillLabel(info.nodeId),
				...(info.type === 'physical' ? { rank: RANKS[rankOf(xpOf(info.nodeId), settings().rules)]!, xp: Math.round(xpOf(info.nodeId)), nextRankAt: towardsNext(xpOf(info.nodeId), settings().rules).next, area: nodeName(areaOf(info.nodeId)) } : {}),
				...(rankedIn(info.nodeId).length ? { area: areaSaid(info.nodeId) } : {}),
				...(record?.before ? { learntBefore: `${stoodLabel(info.nodeId, record.before.stood)} as of ${record.before.day}` } : {}),
				...(record?.open ? { fresh: Math.round(freshOf(info.nodeId) * 100) / 100 } : {}),
				...(info.type === 'theory' ? { read: record?.read || 'not yet' } : {}),
				comesFirst: missingFor(info.nodeId),
				...(described.about ? { about: described.about, ...(described.by === 'claude' ? { aboutFrom: described.from || 'made up' } : {}) } : {}),
				...(info.type === 'branch'
					? { needs: conditionsOf(info.nodeId).map((c) => `${c.label}: ${c.have} of ${c.need}`), inReach: branchOf(info.nodeId).inReach.slice(0, 20).map(nodeName) }
					: {
							test: testOf(info.nodeId),
							...(by === 'claude' ? { testFrom: from || 'made up' } : {}),
							exercises: exercisesOf(info.nodeId).map((e) => {
								const { count, values } = exerciseFor({ ...stepOf(info.nodeId), exercise: e.id })
								return { id: e.id, name: e.name, do: e.do, minutes: e.minutes, ...(count ? { count: `${count.of} ${count.unit}` } : {}), ...(values.length ? { values: values.map(sayValue) } : {}) }
							}),
							...(notes.drill ? { drill: { steps: notes.drill.steps, from: notes.drill.from || (notes.drill.by === 'claude' ? 'made up' : '') } } : {}),
						}),
				results: info.type === 'theory' ? (record?.quizzes ?? []).slice(0, 10).map((q) => `${q.day}: ${sayQuiz(q)}`) : (record?.sets ?? []).slice(0, 10).map((r) => `${r.day}: ${saySet(r, settings().rules)}, +${Math.round(r.to - r.from)} XP`),
				notes: notesOf(info.nodeId).slice(0, 20).map((n) => `${n.day}: ${n.text}`),
			})
		},
	}),
	defineOperation({
		id: 'practice.log',
		title: 'Write practice in the log',
		description:
			'Writes down practice the user says they did, for example "20 minutes on the pass this morning, three good sets and one that fell apart". Only what they said: never guess a result, and ask when a skill could be one of several. The user can edit the entry.',
		params: {
			minutes: { type: 'number', description: 'How long it took, in minutes.', required: true },
			skills: { type: 'string[]', description: 'Skills used but not graded, by name or node id. They count as practised and earn no XP.' },
			read: { type: 'string[]', description: 'Theory skills whose pages they read, by name or node id.' },
			sets: {
				type: 'string[]',
				description: `One line for each set, as "skill: grade", e.g. "Classic Pass: clean". missed: it didn't come off. got: it worked, with rough spots. clean: it went as it should all the way. effortless: the same without thinking about it. Only when the user said how it went. These earn XP. "Classic Pass: clean x3" is three sets. When they counted, give the count: "Classic Pass: 8/10" is eight good ones of ten, and "Back Squat: 5 weight=60" five at 60 kg. When they said how the reps went one by one, give how many went each way: "Classic Pass: missed=1 got=3 clean=5 effortless=1". Each rep then earns by its own grade. A count decides the grade by itself. Add effortless only when they said so, and warmup for a set that only got them ready. An exercise's name works too.`,
			},
			note: { type: 'string', description: 'What they said about it, in their own words.' },
			day: { type: 'string', description: 'The day, YYYY-MM-DD. Today when left out.' },
		},
		run: async (_ctx, args) => {
			const items: LogItem[] = []
			const named = new Set<string>()
			for (const line of args.sets ?? []) {
				const read = readSets(line)
				if (typeof read === 'string') return fail(read)
				named.add(read[0]!.nodeId)
				items.push(...read)
			}
			for (const asked of args.read ?? []) {
				const nodeId = findSkill(asked)
				if (!nodeId) return fail(noSkill(asked))
				if (skillInfo(nodeId)?.type !== 'theory') return fail(`${nodeName(nodeId)} isn't theory. Leave it in skills.`)
				named.add(nodeId)
				items.push({ nodeId, name: nodeName(nodeId), kind: 'read' })
			}
			for (const asked of args.skills ?? []) {
				const nodeId = findSkill(asked)
				if (!nodeId) return fail(noSkill(asked))
				if (!named.has(nodeId)) items.push({ nodeId, name: nodeName(nodeId), kind: 'free' })
			}
			const day = args.day ?? today()
			const draft = { ...blankDraft(), day, minutes: String(args.minutes), items, note: args.note ?? '' }
			const problem = isDay(day) ? problemWith(draft) : 'Write the day as YYYY-MM-DD.'
			if (problem) return fail(problem)
			const id = newRecordId()
			practiceLog.put({ id, kind: 'free', by: 'claude', at: Date.now(), day, minutes: Math.min(1440, Math.round(args.minutes)), items, note: draft.note.trim() })
			return ok({ logged: id, day, skills: [...new Set(items.map((i) => i.nodeId))].map(brief), correct: 'The user can change or delete it in the practice log.' })
		},
	}),
	defineOperation({
		id: 'practice.before',
		title: 'Set what was learnt before',
		description:
			'Sets skills the user already had before they logged anything, by rank: bronze (it works), silver, gold, platinum or diamond (without thinking, every time). For theory it is known, and for something performed done. Use it when a tree starts in the middle, for as many skills as they name in one call. Only what they said: never guess a stage, ask. For practice they did on a day, use practice.log. The user accepts or rejects it, and can change it in the log later.',
		params: {
			skills: {
				type: 'string[]',
				description:
					'Each as "skill: stage", by name or node id, where stage is bronze, silver, gold, platinum, diamond, known, done, or none to take back what was set. A pillar or another branch stands for every skill that grows from it, except those with a line of their own: "Grips: bronze" with "Classic Pass: none" sets all but that one.',
				required: true,
			},
			prerequisites: { type: 'boolean', description: 'Also set to Bronze every skill these build on that is still locked. Off when left out. What builds on a skill set here can be started either way.' },
			day: { type: 'string', description: 'The day they last had them this well, YYYY-MM-DD, since skills fade from then. Today when left out.' },
			note: { type: 'string', description: 'What they said about it, in their own words.' },
		},
		propose: (_ctx, args) => {
			const plan = planBefore(args)
			if (typeof plan === 'string') return { refuse: plan }
			const [first] = plan.skills.keys()
			return {
				title: plan.skills.size === 1 ? `Set how far ${nodeName(first!)} is` : `Set how far ${plan.skills.size} skills are`,
				changes: [
					...plan.trees.map((t) => `Start practising ${t.name}`),
					...(plan.day === today() ? [] : [`As of ${plan.day}`]),
					...[...plan.skills].map(([id, stood]) => `${nodeName(id)}: ${stood === null ? `no longer set as ${stoodLabel(id, recordOf(id)!.before!.stood)}` : `${stoodLabel(id, beforeItem(id, stood).stood!)} instead of ${skillLabel(id)}`}`),
				],
			}
		},
		run: async (_ctx, args) => {
			const plan = planBefore(args)
			if (typeof plan === 'string') return fail(plan)
			practiceFields.put(...plan.trees.map(({ id }, i) => ({ id, at: Date.now() + i })))
			setBefore(plan.skills, { day: plan.day, note: args.note?.trim(), by: 'claude' })
			return ok({ day: plan.day, skills: [...plan.skills.keys()].map(brief), correct: 'The user can change or delete it in the practice log.' })
		},
	}),
	defineOperation({
		id: 'practice.move',
		title: 'Move practice to another skill',
		description:
			'Moves what is kept of a skill to another: its lines in the log and so its XP, notes, place in routines and lists. For a skill that came back under another id when a tree was rebuilt, or two that became one, whose XP adds up. practice.read with nothing lists practice left in no tree. Only where the new skill is the same ability. The user accepts or rejects it.',
		params: { skills: { type: 'string[]', description: 'Each as "old skill > new skill", by id or name, e.g. "cards/pass > cards/classic-pass".', required: true } },
		propose: (_ctx, { skills }) => {
			const plan = planMove(skills)
			return typeof plan === 'string' ? { refuse: plan } : { title: 'Move practice to other skills', changes: plan.said }
		},
		run: async (_ctx, { skills }) => {
			const plan = planMove(skills)
			if (typeof plan === 'string') return fail(plan)
			movePractice(plan.moves)
			return ok({ moved: [...new Set(plan.moves.values())].map(brief) })
		},
	}),
	defineOperation({
		id: 'practice.unlog',
		title: 'Take practice out of the log',
		description:
			'Deletes lines of the practice log for good, and the XP and ranks they gave. Say which by days, skills or entries; with more than one of them, only what matches all. With skills, other skills in the same entry stay. Only what the user asked to delete: for a skill that got a new id use practice.move, and to take back what was learnt before use practice.before with none. The user sees every line and accepts or rejects it.',
		params: {
			days: { type: 'string[]', description: 'Days, each YYYY-MM-DD.' },
			skills: { type: 'string[]', description: 'Skills by name or id, in a tree or not. A pillar or another branch stands for every skill that grows from it.' },
			entries: { type: 'string[]', description: 'Entries by id, from practice.log or the latest of practice.read.' },
		},
		propose: (_ctx, args) => {
			const plan = planUnlog(args)
			return typeof plan === 'string' ? { refuse: plan } : { title: 'Delete practice from the log', changes: plan.said }
		},
		run: async (_ctx, args) => {
			const plan = planUnlog(args)
			if (typeof plan === 'string') return fail(plan)
			practiceLog.put(...plan.cuts.filter((c) => c.left.length).map(({ entry, left }) => ({ ...entry, items: left })))
			practiceLog.remove(...plan.cuts.filter((c) => !c.left.length).map((c) => c.entry.id))
			const touched = new Set(plan.cuts.flatMap(({ entry, left }) => entry.items.filter((i) => !left.includes(i)).map((i) => i.nodeId)))
			return ok({ deleted: plan.said, skills: [...touched].filter((id) => skillInfo(id)).map(brief) })
		},
	}),
	defineOperation({
		id: 'practice.recount',
		title: 'Give logged sets their exercise’s new length',
		description:
			'A logged set keeps the minutes its exercise had that day, and how many reps a normal set of it was, and earns XP by them. After an exercise’s minutes or count were changed because they were wrong, this gives the sets already logged the new ones and works their XP out again. Not when the exercise got longer or shorter from now on: then the old sets were right. A set whose exercise is gone keeps its own. The user sees the XP and rank of each skill before and after, and accepts or rejects it.',
		params: { skills: { type: 'string[]', description: 'Only these skills, by name or node id. Every skill when left out.' } },
		propose: (_ctx, { skills }) => {
			const plan = planRecount(skills)
			return typeof plan === 'string' ? { refuse: plan } : { title: 'Recalculate logged sets', changes: plan.said }
		},
		run: async (_ctx, { skills }) => {
			const plan = planRecount(skills)
			if (typeof plan === 'string') return fail(plan)
			practiceLog.put(...plan.entries)
			return ok({ recalculated: plan.said })
		},
	}),
	defineOperation({
		id: 'practice.routine.read',
		title: 'Read the saved routines',
		description: 'The user’s own practice routines, each as the YAML practice.routine.change takes. Routines a syllabus suggests are not among them: those are its modules (skill.syllabus.read).',
		params: { routine: { type: 'string', description: 'One routine, by name or id. All of them when left out.' } },
		readOnly: true,
		run: async (_ctx, { routine }) => {
			const one = routine ? findRoutine(routine) : undefined
			if (typeof one === 'string') return fail(one)
			return ok({ routines: (one ? [one] : practiceRoutines.all()).map((r) => ({ id: r.id, yaml: routineYaml(r) })) })
		},
	}),
	defineOperation({
		id: 'practice.routine.change',
		title: 'Make or change a routine',
		description: [
			'Saves a practice routine of the user’s own: a new one, or one they have (routine) written again in full, or deletes one. They see every step and accept or reject it. Read an existing one first with practice.routine.read.',
			'YAML with name and steps. A step is one of: { exercise, sets, minutes }, { recall: a theory skill, minutes }, { revise: how many skills left longest, minutes }.',
			'exercise is the name or id of an exercise or of a skill (practice.read shows them). sets is how many, or a list with a line for each: "10", "warmup 10", "max" for as many as they can, "5 weight=60" with a value to fill in.',
			'with: [names] does more exercises in turn in every set, a circuit or superset; a set line then has a part for each: "5 weight=60 + 12". rest: seconds between sets. each: true counts rep by rep.',
			'count: "10 reps", "45 seconds" or "400 metres" is a normal set of the exercise, and "whole" judges it as one piece. values: ["weight kg"] is what else to fill in. Both are for the exercise wherever it is practised, so leave them out unless they should change.',
		].join(' '),
		params: {
			routine: { type: 'string', description: 'The routine to change or delete, by name or id. Leave it out for a new one.' },
			yaml: { type: 'string', description: 'The whole routine.' },
			remove: { type: 'boolean', description: 'Delete it instead.' },
		},
		propose: (_ctx, args) => {
			const plan = planRoutine(args)
			return typeof plan === 'string' ? { refuse: plan } : { title: plan.title, changes: plan.changes }
		},
		run: async (_ctx, args) => {
			const plan = planRoutine(args)
			if (typeof plan === 'string') return fail(plan)
			const { old, next } = plan
			if (!next) {
				practiceRoutines.remove(old!.id)
				return ok({ deleted: old!.name })
			}
			practiceCounts.put(...next.counts)
			const id = old?.id ?? newRecordId()
			const first = next.steps.find((s) => s.nodeId)?.nodeId
			practiceRoutines.put({ id, name: next.name, field: old?.field ?? (first ? (practisedSkills().get(first)?.field ?? '') : ''), steps: next.steps })
			return ok({ saved: id, name: next.name })
		},
	}),
	defineOperation({
		id: 'practice.note',
		title: 'Add a note to a skill',
		description: 'Adds something the user said or asked you to keep to the notes of one skill.',
		params: { skill: SKILL, text: { type: 'string', description: 'The note.', required: true } },
		run: async (_ctx, { skill, text }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			if (!text.trim()) return fail('The note is empty.')
			practiceNotes.put({ id: newRecordId(), nodeId, day: today(), at: Date.now(), text: text.trim(), files: [] })
			return ok({ noted: nodeName(nodeId) })
		},
	}),
	defineOperation({
		id: 'practice.list',
		title: 'Put a skill on a list',
		description: 'Puts a skill in what the user is working on or in the queue for later, or takes it off both. Only when they ask.',
		params: { skill: SKILL, list: { type: 'string', description: 'Which list, or none to take it off.', required: true, choices: ['working', 'queue', 'none'] } },
		run: async (_ctx, { skill, list }) => {
			const nodeId = findSkill(skill)
			if (!nodeId) return fail(noSkill(skill))
			putInList(nodeId, list === 'none' ? '' : (list as 'working' | 'queue'))
			return ok({ workingOn: skillsIn('working').map(brief), queue: skillsIn('queue').map(brief) })
		},
	}),
	defineOperation({
		id: 'practice.teach',
		title: 'Write a description, a test or a drill for a skill',
		description:
			'Proposes a description, a test or a drill for one skill, or several of them together, which the user accepts or rejects. A description says in a sentence or three what the skill is and what it is for, and any node can have one: give a pillar or the middle of a tree by its id. A test says what the skill asks for, in words that can be judged after one set. A drill is two to six steps. Read the pages that teach the skill first (library.find, library.read) and say in source where it comes from. One without a source is marked for the user as made up.',
		params: {
			skill: SKILL,
			about: { type: 'string', description: 'What it is, in one to three sentences.' },
			test: { type: 'string', description: 'What it asks for, in a sentence.' },
			drill: { type: 'string[]', description: 'The steps of the drill, in order.' },
			harder: { type: 'string', description: 'What to do when it gets easy.' },
			shorter: { type: 'string', description: 'A shorter drill for once the skill is Silver or above.' },
			source: { type: 'string', description: 'Where it comes from, e.g. "Card College 3, p. 495". Leave it out for your own words.' },
		},
		propose: (_ctx, { skill, about, test, drill, harder, shorter, source }) => {
			const nodeId = findNode(skill)
			if (!nodeId) return { refuse: noSkill(skill) }
			const changes = [
				...(about?.trim() ? [`What it is: ${about.trim()}`] : []),
				...(test?.trim() ? [`Test: ${test.trim()}`] : []),
				...(drill ?? []).filter((s) => s.trim()).map((s, i) => `Drill ${i + 1}: ${s.trim()}`),
				...(harder?.trim() ? [`Harder: ${harder.trim()}`] : []),
				...(shorter?.trim() ? [`From Silver on: ${shorter.trim()}`] : []),
			]
			if (!changes.length) return { refuse: 'Give a description, a test or a drill.' }
			if (skillInfo(nodeId)?.type === 'branch' && changes.length > (about?.trim() ? 1 : 0)) return { refuse: `${nodeName(nodeId)} has nothing to tick by hand, so it takes a description and no test or drill.` }
			return { title: nodeName(nodeId), changes: [...changes, source?.trim() ? `From ${source.trim()}` : 'Not from a source'] }
		},
		run: async (_ctx, { skill, about, test, drill, harder, shorter, source }) => {
			const nodeId = findNode(skill)
			if (!nodeId) return fail(noSkill(skill))
			const from = source?.trim() ?? ''
			const steps = (drill ?? []).map((s) => s.trim()).filter(Boolean)
			editSkill(nodeId, {
				...(about?.trim() ? { about: about.trim(), aboutBy: 'claude', aboutFrom: from } : {}),
				...(test?.trim() ? { test: test.trim(), testBy: 'claude', testFrom: from } : {}),
				...(steps.length ? { drill: { steps, from, by: 'claude' } } : {}),
				...(harder?.trim() ? { harder: harder.trim() } : {}),
				...(shorter?.trim() ? { shorter: shorter.trim() } : {}),
			})
			return ok({ skill: nodeName(nodeId), about: skillNotes(nodeId).about, test: testOf(nodeId), drill: skillNotes(nodeId).drill?.steps ?? [] })
		},
	}),
]

/** What the agent is told of a skill whose window is open. */
export function skillContext(nodeId: string): string | null {
	const node = treeGraph(getTreeDefs()).nodes.get(nodeId)
	return node ? `skill: ${node.def.name} (${nodeId}), ${skillLabel(nodeId)}` : null
}
