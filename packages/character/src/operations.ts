import { defineOperation, fail, newRecordId, ok, titleCase, type Args, type JsonValue, type Params, type RegisteredOperation } from '@lifeboard/node-kit'
import { areasToPick, AREA_RANKS, findSkill, isDay, nodeName, practisedSkills, today } from '@lifeboard/practice'
import { LANGUAGE_LEVELS, readValue } from './measures'
import { groupScore, needsIn, resultsOf, standing, type Standing } from './standing'
import {
	attribute, attributes, currentView, editAttribute, editSettings, measure, measures, measureStore, placed, removeAttribute, removedAttributes, removeView, resultStore, saveView, settings, views,
	type Attribute, type Link, type OwnMeasure, type Result, type View,
} from './store'
import { daySaid, nameOf, sayLetter, sayPoints, sayResult } from './words'

/**
 * The character for the agent. It reads everything, and each change is shown to the user first. None of
 * these sets a score: a score is only ever worked out.
 */

/** What a change would be, and how to make it. */
interface Plan {
	title: string
	changes: string[]
	apply: () => void
}

/** An operation from one function that says what would change, or in a string why it can't. */
const planned = <P extends Params>(spec: { id: string; title: string; description: string; params: P }, plan: (args: Args<P>) => Plan | string): RegisteredOperation =>
	defineOperation<P>({
		...spec,
		propose: (_ctx, args) => {
			const made = plan(args)
			return typeof made === 'string' ? { refuse: made } : { title: made.title, changes: made.changes }
		},
		run: async (_ctx, args) => {
			const made = plan(args)
			if (typeof made === 'string') return fail(made)
			made.apply()
			return ok({ done: made.title, changes: made.changes })
		},
	})

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()
const find = <T extends { id: string; name: string }>(all: readonly T[], asked: string): T | undefined => all.find((x) => x.id === asked.trim()) ?? all.find((x) => same(x.name, asked))
const names = (all: readonly { name: string }[]): string => all.map((x) => x.name).join(', ')
const slugOf = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

const noAttribute = (asked: string): string => `No attribute "${asked}". There are: ${names(attributes())}.`
const noMeasure = (asked: string): string => `No measure "${asked}". character.read with measures lists them, and character.measure adds one of the user’s own.`

/** A tree by its name, an area or a skill of one, by name or id. */
function findNode(asked: string): string | undefined {
	const want = asked.trim()
	const area = areasToPick().find((a) => a.nodeId === want) ?? areasToPick().find((a) => same(a.name, want))
	return area?.nodeId ?? findSkill(want) ?? (practisedSkills().has(want) ? want : undefined)
}

/* ------------------------------------------------------------------------------------------- reading */

const brief = (a: Attribute): JsonValue => {
	const { points, estimate } = standing(a.id)
	return { name: a.name, letter: sayLetter(points), score: points === null ? null : Math.floor(points), ...(points !== null && estimate ? { estimate: true } : {}), ...(a.star ? { star: true } : {}) }
}

const standingSaid = ({ points, estimate, best, needs, links }: Standing): Record<string, JsonValue> => ({
	letter: sayLetter(points),
	score: points === null ? null : Math.floor(points),
	...(points !== null ? { from: best ? `${nameOf(measure(best.measure))}: ${sayResult(best)} on ${best.day}` : 'its trees', estimate } : {}),
	...(needs.length ? { waitsFor: needs.map((n) => (n === 'weight' ? 'a body-weight result' : `the user’s ${n}, in the settings of Character`)) } : {}),
	...(links.length ? { trees: links.map((l) => ({ node: l.node, name: nodeName(l.node), as: l.small ? 'small' : 'main', ...(l.part ? { part: l.part } : {}), rank: l.far ? AREA_RANKS[l.far.rank]! : 'not in a practised tree', score: l.points === null ? null : Math.floor(l.points) })) } : {}),
})

const resultSaid = (r: ReturnType<typeof resultsOf>[number]): JsonValue => ({ id: r.id, day: r.day, result: sayResult(r), score: r.now === null ? null : Math.floor(r.now), ...(r.logged ? { from: 'the practice log, corrected there' } : {}), ...(r.note ? { note: r.note } : {}) })

function detail(a: Attribute): JsonValue {
	const stands = standing(a.id)
	const ids = [...a.measures, ...a.parts.flatMap((p) => p.measures)]
	return {
		id: a.id,
		name: a.name,
		about: a.about,
		...standingSaid(stands),
		...(a.parts.length ? { parts: stands.parts.map((p) => ({ id: p.id, name: p.name, measures: [...(a.parts.find((x) => x.id === p.id)?.measures ?? [])], ...standingSaid(p.standing) })) } : { measures: [...ids] }),
		practiceLogCounts: a.log,
		...(a.target ? { target: a.target } : {}),
		star: a.star,
		results: ids.flatMap((id) => {
			const all = resultsOf(id, a.log)
			return all.length ? [{ measure: id, name: nameOf(measure(id)), newestFirst: all.slice(-20).reverse().map(resultSaid) }] : []
		}),
	}
}

/* ------------------------------------------------------------------------------------------ changing */

interface ResultArgs {
	measure?: string
	value?: string
	reps?: number
	day?: string
	label?: string
	note?: string
	result?: string
	remove?: boolean
}

function planResult({ measure: asked, value, reps, day, label, note, result, remove }: ResultArgs): Plan | string {
	const old = result ? resultStore.one(result) : undefined
	if (result && !old) return `No result "${result}". character.read with an attribute gives their ids. One from the practice log is corrected with practice’s own tools.`
	if (remove) {
		if (!old) return 'Say which result to delete.'
		return { title: 'Delete a result', changes: [`${nameOf(measure(old.measure))}: ${sayResult(old)}, ${daySaid(old.day)}`], apply: () => resultStore.remove(old.id) }
	}
	const to = old ? measure(old.measure) : asked ? find(measures(), asked) : undefined
	if (!to) return asked ? noMeasure(asked) : 'Say which measure it is a result of.'
	if (!old && value === undefined) return 'Say what the result was.'
	const number = value === undefined ? old!.value : readValue(to, value)
	if (Number.isNaN(number)) return `"${value}" can’t be a result of ${to.name}. ${to.written === 'time' ? 'Write a time as m:ss or h:mm:ss.' : to.written === 'level' ? `It is one of ${LANGUAGE_LEVELS.join(', ')}.` : `It is a number${to.unit && ` in ${to.unit}`}${to.least > -1e9 ? `, from ${to.least} to ${to.most}` : ''}.`}`
	const on = day ?? old?.day ?? today()
	if (!isDay(on) || on > today()) return 'Write the day as YYYY-MM-DD, today or before.'
	const called = (label ?? old?.label ?? '').trim()
	if (to.named && !called) return `Say which ${to.named.toLowerCase()} in label.`
	const did = to.reps ? (reps ?? old?.reps ?? 1) : 1
	if (!Number.isInteger(did) || did < 1 || did > 100) return 'reps is a whole number from 1 to 100.'
	const next: Result = { id: old?.id ?? newRecordId(), measure: to.id, day: on, at: old?.at ?? Date.now(), value: number, ...(did > 1 ? { reps: did } : {}), label: to.named ? called : '', note: (note ?? old?.note ?? '').trim(), by: 'claude' }
	const line = (r: Result) => `${sayResult(r)}, ${daySaid(r.day)}${r.note && ` (${r.note})`}`
	return { title: old ? `Correct a result of ${to.name}` : `Add a result of ${to.name}`, changes: [old ? `${line(old)} becomes ${line(next)}` : line(next)], apply: () => resultStore.put(next) }
}

interface ConnectArgs {
	attribute: string
	node?: string
	as?: string
	part?: string
	log?: boolean
}

function planConnect({ attribute: asked, node, as = 'main', part = '', log }: ConnectArgs): Plan | string {
	const to = find(attributes(), asked)
	if (!to) return noAttribute(asked)
	const changes: string[] = []
	let links: readonly Link[] = to.links
	if (node) {
		const known = to.links.find((l) => l.node === node.trim() || same(nodeName(l.node), node))
		const id = as === 'none' ? known?.node : findNode(node)
		if (!id) return as === 'none' ? `${to.name} has no tree "${node}".` : `Nothing in the trees the user practises is called "${node}". practice.read shows them.`
		const [inPart] = part ? to.parts.filter((p) => p.id === part || same(p.name, part)) : []
		if (part && !inPart) return to.parts.length ? `${to.name} is made of ${names(to.parts)}.` : `${to.name} has no parts.`
		if (as === 'none') {
			links = to.links.filter((l) => l.node !== id || (part && l.part !== inPart!.id))
			changes.push(`${nodeName(id)} no longer counts towards ${to.name}`)
		} else {
			const next: Link = { node: id, small: as === 'small', part: inPart?.id ?? '' }
			links = [...to.links.filter((l) => l.node !== id || l.part !== next.part), next]
			changes.push(`${nodeName(id)} counts ${next.small ? 'a little' : 'as a main source'} towards ${inPart ? `${inPart.name} of ` : ''}${to.name}`)
		}
	}
	if (log !== undefined && log !== to.log) changes.push(log ? `Sets logged in Practice count as results of ${to.name}` : `Sets logged in Practice no longer count towards ${to.name}`)
	if (!changes.length) return 'Nothing would change.'
	return { title: `Change what feeds ${to.name}`, changes, apply: () => editAttribute(to.id, { links, log: log ?? to.log }) }
}

interface AttributeArgs {
	attribute: string
	name?: string
	about?: string
	group?: string
	measures?: readonly string[]
	star?: boolean
	target?: number
	remove?: boolean
}

function planAttribute({ attribute: asked, name, about, group, measures: wanted, star, target, remove }: AttributeArgs): Plan | string {
	const old = find(attributes(), asked)
	const put = find(removedAttributes(), asked)
	const view = currentView()
	if (remove) return old ? { title: `Remove ${old.name}`, changes: [`${old.name} leaves every view. Its results stay.`], apply: () => removeAttribute(old.id) } : noAttribute(asked)
	const into = group === undefined ? undefined : find(view.groups, group)
	if (group !== undefined && !into) return `${view.name} has no group "${group}". It has ${names(view.groups)}.`
	if (!old && !put && !into) return `Say which group of ${view.name} it goes in: ${names(view.groups)}.`
	const ids: string[] = []
	for (const m of wanted ?? []) {
		const found = find(measures(), m)
		if (!found) return noMeasure(m)
		ids.push(found.id)
	}
	if (wanted && old?.parts.length) return `${old.name} is made of ${names(old.parts)}, and each has measures of its own.`
	if (target !== undefined && !(target >= 0 && target <= 100)) return 'target is a score from 0 to 100, 0 for none.'
	const title = titleCase((name ?? old?.name ?? put?.name ?? asked).trim())
	const [taken] = attributes().filter((a) => a.id !== old?.id && same(a.name, title))
	if (taken) return `There is an attribute called ${taken.name} already.`
	const id = old?.id ?? put?.id ?? `${slugOf(title) || 'attribute'}-${newRecordId().slice(-4)}`
	const changes = [
		...(old ? [] : [put ? `${put.name} comes back` : `A new attribute, ${title}`]),
		...(old && title !== old.name ? [`${old.name} is called ${title}`] : []),
		...(about !== undefined && about !== old?.about ? [`About it: ${about || 'nothing'}`] : []),
		...(into && !into.attributes.includes(id) ? [`It goes under ${into.name} in ${view.name}`] : []),
		...(wanted ? [`Measured by: ${ids.map((m) => nameOf(measure(m))).join(', ') || 'nothing, so by its trees'}`] : []),
		...(star !== undefined && star !== !!old?.star ? [star ? 'Starred' : 'No longer starred'] : []),
		...(target !== undefined && target !== (old?.target ?? 0) ? [target ? `Target: ${sayLetter(target)}, ${target} of 100` : 'No target'] : []),
	]
	if (!changes.length) return 'Nothing would change.'
	return {
		title: old ? `Change ${old.name}` : `Add ${title}`,
		changes,
		apply: () => {
			editAttribute(id, { name: title, gone: false, ...(about !== undefined ? { about } : {}), ...(wanted ? { measures: ids } : {}), ...(star !== undefined ? { star } : {}), ...(target !== undefined ? { target } : {}) })
			if (into) saveView(placed(currentView(), id, into.id))
		},
	}
}

interface ViewArgs {
	view: string
	name?: string
	groups?: readonly string[]
	show?: boolean
	remove?: boolean
}

function planView({ view: asked, name, groups, show, remove }: ViewArgs): Plan | string {
	const old = find(views(), asked)
	if (remove) {
		if (!old) return `No view "${asked}". There are: ${names(views())}.`
		return views().length < 2 ? 'The last view can’t be deleted.' : { title: `Delete the view ${old.name}`, changes: ['The attributes themselves stay.'], apply: () => removeView(old.id) }
	}
	if (!old && !groups) return `No view "${asked}". There are: ${names(views())}. A new one needs groups.`
	const next: View = { id: old?.id ?? newRecordId(), name: titleCase((name ?? old?.name ?? asked).trim()), groups: old?.groups ?? [], gone: false }
	if (groups) {
		const made: View['groups'][number][] = []
		const placedAt = new Map<string, string>()
		for (const line of groups) {
			const [title = '', ...rest] = line.split(':')
			if (!title.trim()) return `"${line}" isn't "Group: attribute, attribute".`
			const ids: string[] = []
			for (const word of rest.join(':').split(',').map((w) => w.trim()).filter(Boolean)) {
				const found = find(attributes(), word)
				if (!found) return noAttribute(word)
				if (placedAt.has(found.id)) return `${found.name} is in ${placedAt.get(found.id)} and in ${title.trim()}. Put it in one.`
				placedAt.set(found.id, title.trim())
				ids.push(found.id)
			}
			made.push({ id: (old && find(old.groups, title)?.id) ?? (slugOf(title) || newRecordId()), name: titleCase(title.trim()), attributes: ids })
		}
		if (new Set(made.map((g) => g.id)).size < made.length) return 'Two groups have the same name.'
		next.groups = made
	}
	const changes = [
		...(old && next.name !== old.name ? [`${old.name} is called ${next.name}`] : []),
		...(groups ? next.groups.map((g) => `${g.name}: ${g.attributes.map((id) => attribute(id)?.name).join(', ') || 'empty'}`) : []),
		...(show && settings().view !== next.id ? ['The page shows it'] : []),
	]
	if (!changes.length) return 'Nothing would change.'
	return {
		title: old ? `Change the view ${old.name}` : `Add the view ${next.name}`,
		changes,
		apply: () => {
			if (!old || groups || next.name !== old.name) saveView(next)
			if (show) editSettings({ view: next.id })
		},
	}
}

const ATTRIBUTE = { type: 'string', description: 'The attribute, by name or id.', required: true } as const

export const characterOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'character.read',
		title: 'Read the character page',
		description:
			'Where the user stands in each area of life they track, as letters E to SSS on a score of 0 to 100. Without arguments: every group of the view and its attributes. With attribute: what feeds it, its parts, and its results with their ids. A score comes from measured results compared with published tables, or from skill trees, which is an estimate. It is always worked out and can’t be set by anyone.',
		params: {
			attribute: { type: 'string', description: 'One attribute in full, by name or id.' },
			measures: { type: 'boolean', description: 'Also list everything a result can be a result of.' },
		},
		readOnly: true,
		run: async (_ctx, { attribute: asked, measures: listed }) => {
			const all: Record<string, JsonValue> = listed ? { measures: measures().map((m) => ({ id: m.id, name: m.name, unit: m.written === 'time' ? 'm:ss' : m.written === 'level' ? LANGUAGE_LEVELS.join(', ') : m.unit, scored: !!(m.z ?? m.points) })) } : {}
			if (asked) {
				const found = find(attributes(), asked)
				return found ? ok({ ...(detail(found) as Record<string, JsonValue>), ...all }) : fail(noAttribute(asked))
			}
			const view = currentView()
			const needs = needsIn(view)
			return ok({
				view: view.name,
				otherViews: views().filter((v) => v.id !== view.id).map((v) => v.name),
				groups: view.groups.map((g) => {
					const points = groupScore(g.attributes)
					return { name: g.name, letter: sayLetter(points), score: points === null ? null : Math.floor(points), attributes: g.attributes.flatMap((id) => (attribute(id) ? [brief(attribute(id)!)] : [])) }
				}),
				...(needs.length ? { waitsFor: [...needs] } : {}),
				...all,
			})
		},
	}),
	planned(
		{
			id: 'character.result',
			title: 'Add or correct a result',
			description: 'Adds a measured result for the character page: a lift, a run, a jump, a reading from the scale, a chess rating, a language level. Or corrects or deletes one by its id. Only numbers the user gave you. The user accepts it first.',
			params: {
				measure: { type: 'string', description: 'What it is a result of, by name or id, such as back-squat, run-5k, body-weight, body-fat, muscle-mass, chess-fide or language. character.read with measures lists them.' },
				value: { type: 'string', description: 'The number in the unit of the measure, a time as m:ss, or a level as A1 to C2. For a weighted pull-up or dip, the added weight alone.' },
				reps: { type: 'number', description: 'For a lift, how many reps. 1 without it.' },
				label: { type: 'string', description: 'For a language, which one.' },
				day: { type: 'string', description: 'YYYY-MM-DD. Today without it.' },
				note: { type: 'string', description: 'Anything worth keeping with it.' },
				result: { type: 'string', description: 'The id of a result to correct or delete.' },
				remove: { type: 'boolean', description: 'Delete it.' },
			},
		},
		planResult
	),
	planned(
		{
			id: 'character.connect',
			title: 'Choose what feeds an attribute',
			description:
				'Connects a tree, an area of one or a single skill to an attribute of the character page, or takes it off, and says whether sets logged in Practice count as its results. A main source sets the score. A small one only adds a little. While the attribute has a result, its trees don’t count. Nothing counts until it is connected, so ask the user what they want instead of connecting everything. A tree of facts for pleasure, such as films or books, is not connected unless they ask for it.',
			params: {
				attribute: ATTRIBUTE,
				node: { type: 'string', description: 'The tree, area or skill, by name or node id.' },
				as: { type: 'string', description: 'main without it. none takes it off.', choices: ['main', 'small', 'none'] },
				part: { type: 'string', description: 'For an attribute made of parts, which part. Without it the tree stands in for each part that has nothing of its own.' },
				log: { type: 'boolean', description: 'Whether sets logged in Practice count as results, for exercises that say what they measure.' },
			},
		},
		planConnect
	),
	planned(
		{
			id: 'character.attribute',
			title: 'Add, change or remove an attribute',
			description: 'Adds an attribute to the character page, renames it, moves it to another group, chooses its measures, or removes it. Only what the user asked for: which attributes they track is theirs to decide, and an empty group stays empty until they fill it.',
			params: {
				attribute: { type: 'string', description: 'An existing one by name or id, or the name of a new one.', required: true },
				name: { type: 'string', description: 'A new name for it.' },
				about: { type: 'string', description: 'What it is, in a sentence.' },
				group: { type: 'string', description: 'The group of the current view it goes in. A new one needs it.' },
				measures: { type: 'string[]', description: 'What it is measured by, all of them, by name or id. An empty list leaves it to its trees.' },
				star: { type: 'boolean', description: 'Mark it as something they focus on. It doesn’t change any score.' },
				target: { type: 'number', description: 'The score to reach, 0 for none. Letters start at E 0, D 20, C 35, B 50, A 65, S 80, SS 90, SSS 97.' },
				remove: { type: 'boolean', description: 'Take it off the page. Its results stay.' },
			},
		},
		planAttribute
	),
	planned(
		{
			id: 'character.view',
			title: 'Add, change or remove a view',
			description: 'Changes how the character page groups its attributes: a new view, or an existing one with its groups written again in full. The attributes and their scores are the same in every view.',
			params: {
				view: { type: 'string', description: 'An existing view by name, or the name of a new one.', required: true },
				name: { type: 'string', description: 'A new name for it.' },
				groups: { type: 'string[]', description: 'Every group, each as "Physical: Cardio, Power". One without attributes is "Practical:".' },
				show: { type: 'boolean', description: 'Show the page in this view.' },
				remove: { type: 'boolean', description: 'Delete it.' },
			},
		},
		planView
	),
	planned(
		{
			id: 'character.measure',
			title: 'Add a measure of the user’s own',
			description: 'Adds something to keep results of that the app has no measure for, such as words per minute. It keeps a history and gives no score, because there is no table to compare it with. Connect it with character.attribute.',
			params: {
				name: { type: 'string', description: 'What it is called.', required: true },
				unit: { type: 'string', description: 'What it is counted in, or time for a time.' },
				lower: { type: 'boolean', description: 'Less is better.' },
				remove: { type: 'boolean', description: 'Delete the measure of that name. Its results are deleted with it.' },
			},
		},
		({ name, unit = '', lower = false, remove }) => {
			const own = find(measureStore.all(), name)
			if (remove) return own ? { title: `Delete the measure ${own.name}`, changes: [`${resultStore.all().filter((r) => r.measure === own.id).length} results go with it`], apply: () => removeMeasure(own) } : `No measure of the user’s own called "${name}".`
			if (!name.trim()) return 'Give it a name.'
			if (find(measures(), name)) return `There is a measure called ${name.trim()} already.`
			return { title: `Add the measure ${titleCase(name.trim())}`, changes: [`Counted in ${unit || 'plain numbers'}, ${lower ? 'less' : 'more'} is better`], apply: () => measureStore.put({ id: newRecordId(), name: name.trim(), unit: unit.trim(), lower }) }
		}
	),
]

export function removeMeasure(own: OwnMeasure): void {
	resultStore.remove(...resultStore.all().flatMap((r) => (r.measure === own.id ? [r.id] : [])))
	measureStore.remove(own.id)
}
