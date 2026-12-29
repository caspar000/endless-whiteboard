import { citeLink, librarySources, linkTo } from '@lifeboard/library'
import { defineOperation, fail, ok, type JsonValue, type RegisteredOperation } from '@lifeboard/node-kit'
import { areaInWork, blankDraft, draftsByAge, dropPart, fieldDrafts, findPart, isMade, newArea, newSkill, newTier, STOPS, type AnyPart, type DraftArea, type DraftSkill, type DraftTier, type FieldDraft, type Said } from './draft'
import { openDraft } from './open'

/**
 * New fields for the agent. It writes a draft, one stop at a time, and only the person goes on to the next:
 * what belongs to a later stop is refused, with the reason.
 */

const FIELD = { type: 'string', description: 'The draft, by its name or id. The newest when left out.' } as const

export function findDraft(asked?: string): FieldDraft | undefined {
	const all = draftsByAge()
	const want = asked?.trim().toLowerCase()
	return want ? (all.find((d) => d.id === asked) ?? all.find((d) => d.name.trim().toLowerCase() === want)) : all[0]
}
const noDraft = (asked?: string) =>
	`${asked ? `No field called "${asked}" is being drafted.` : 'No field is being drafted.'} ${fieldDrafts.all().length ? `There is: ${draftsByAge().map((d) => d.name || 'one without a name').join(', ')}.` : 'field.start begins one.'}`

/** What the agent is to write at a stop. */
export function wantedAt(draft: FieldDraft): string {
	if (draft.stop === 0) return 'The user is choosing the sources. Nothing to write until they ask for the draft.'
	if (draft.stop === 1) return 'Areas and tiers. An area is one part of the field, a tier one step in it, from the first to the last. Each tier rests on the one before.'
	if (draft.stop === 2) return 'A test for every tier: one thing to do that shows the tier is learnt, in words that can be judged after a set.'
	const area = areaInWork(draft)
	return area ? `The skills of ${area.name} (${area.id}), and of no other area. Small ones, several to a tier, each with a test that can be judged after one set and a drill. A skill that needs another names it in after.` : 'Nothing. Every area is in the tree.'
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const items = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) : [])

/** The draft with what an agent wrote in it, or the reason it can't be. */
export function writeDraft(draft: FieldDraft, json: string, remove: readonly string[] = []): FieldDraft | string {
	let raw: unknown
	try {
		raw = json.trim() ? JSON.parse(json) : []
	} catch (error) {
		return `areas isn't JSON: ${error instanceof Error ? error.message : String(error)}`
	}
	if (!Array.isArray(raw)) return 'areas must be a list.'
	if (draft.stop === 0) return 'The user is still choosing sources. Wait until they ask for the draft.'
	const work = areaInWork(draft)
	const problems: string[] = []

	const cite = (r: Record<string, unknown>, link: string, from: string, at: string): { from: string; link: string } | null => {
		if (!(link in r) && !(from in r)) return null
		const cited = text(r[link]) ? citeLink(text(r[link])) : null
		if (text(r[link]) && !cited) problems.push(`${at}: "${text(r[link])}" opens nothing. Use a link that library.read or field.read gave you.`)
		return { from: text(r[from]) || (cited?.from ?? ''), link: cited?.link ?? '' }
	}
	/** What every part has: its name and where it is from. One it changes has had its comments answered. */
	const base = <T extends AnyPart>(old: T | undefined, make: (name: string) => T, r: Record<string, unknown>, at: string): T => {
		const name = text(r.name)
		if (!old && !name) problems.push(`${at} has no name.`)
		const where = cite(r, 'link', 'from', at)
		if (!old) return { ...make(name), by: 'claude', ...(where ?? {}) }
		return { ...old, notes: [], ...(name && name !== old.name ? { name, by: 'claude' as const, from: '', link: '' } : {}), ...(where ?? {}) }
	}
	const said = (r: Record<string, unknown>, key: 'test' | 'drill', old: Said, at: string): Said => {
		if (!(key in r)) return old
		const words = key === 'drill' && Array.isArray(r[key]) ? r[key].map(text).filter(Boolean).join('\n') : text(r[key])
		const where = cite(r, `${key}Link`, `${key}From`, at)
		return { text: words, by: 'claude', from: where?.from ?? '' }
	}

	const seen = new Set<string>()
	const known = <T extends { id: string }>(list: readonly T[], r: Record<string, unknown>, at: string): T | undefined => {
		const id = text(r.id)
		if (!id) return undefined
		if (seen.has(id)) problems.push(`${at}: "${id}" is there twice.`)
		seen.add(id)
		const found = list.find((x) => x.id === id)
		if (!found) problems.push(`${at}: there is no "${id}" here. Leave id out for something new.`)
		return found
	}
	const merge = <T extends { id: string }>(list: readonly T[], next: readonly T[]): T[] => [...list.map((x) => next.find((n) => n.id === x.id) ?? x), ...next.filter((n) => !list.some((x) => x.id === n.id))]

	const writeSkills = (tier: DraftTier, r: Record<string, unknown>, at: string): DraftSkill[] =>
		merge(
			tier.skills,
			items(r.skills).map((s, i) => {
				const where = `${at}, skill ${i + 1}`
				const old = known(tier.skills, s, where)
				const skill = base(old, newSkill, s, where)
				return { ...skill, ...(s.kind === undefined ? {} : { theory: s.kind === 'theory' }), ...('after' in s ? { after: text(s.after) } : {}), test: said(s, 'test', skill.test, where), drill: said(s, 'drill', skill.drill, where) }
			})
		)
	const writeTiers = (area: DraftArea, r: Record<string, unknown>, at: string): DraftTier[] =>
		merge(
			area.tiers,
			items(r.tiers).map((t, i) => {
				const where = `${at}, tier ${i + 1}`
				const tier = base(known(area.tiers, t, where), newTier, t, where)
				if ('test' in t && draft.stop < 2) problems.push(`${where}: tests come at the next stop, after the user approves the areas and tiers.`)
				if ('skills' in t && draft.stop < 3) problems.push(`${where}: skills come after the user approves the tests.`)
				if ('skills' in t && draft.stop === 3 && area.id !== work?.id) problems.push(`${where}: only ${work?.name ?? 'no area'} is being drafted now.`)
				return { ...tier, test: said(t, 'test', tier.test, where), skills: writeSkills(tier, t, where) }
			})
		)
	let areas = merge(
		draft.areas,
		items(raw).map((a, i) => {
			const where = text(a.name) || `Area ${i + 1}`
			const old = known(draft.areas, a, where)
			if (old?.planted) problems.push(`${old.name} is in the tree already. Change it with skill.tree.change.`)
			const area = base(old, newArea, a, where)
			return { ...area, tiers: writeTiers(area, a, where) }
		})
	)
	for (const id of remove) {
		const gone = findPart({ ...draft, areas }, id)
		if (!gone) problems.push(`There is no "${id}" to remove.`)
		else if ('planted' in gone && gone.planted) problems.push(`${gone.name} is in the tree already.`)
		areas = dropPart(areas, id)
	}
	// A skill new in this call has no id to be named by yet: its name will do.
	areas = areas.map((area) => {
		const skills = area.tiers.flatMap((t) => t.skills)
		return {
			...area,
			tiers: area.tiers.map((t) => ({
				...t,
				skills: t.skills.map((s) => {
					if (!s.after || skills.some((x) => x.id === s.after)) return s
					const named = skills.find((x) => x.name.toLowerCase() === s.after.toLowerCase())
					if (!named) problems.push(`${s.name} comes after "${s.after}", which is no skill of ${area.name}.`)
					return { ...s, after: named?.id ?? '' }
				}),
			})),
		}
	})
	const loop = areas.flatMap((a) => a.tiers.flatMap((t) => t.skills)).find((s, _i, all) => loops(s, all))
	if (loop) problems.push(`${loop.name} comes after itself, by way of the others.`)
	return problems.length ? problems.join('\n') : { ...draft, areas }
}

function loops(skill: DraftSkill, all: readonly DraftSkill[]): boolean {
	const seen = new Set<string>()
	for (let at: DraftSkill | undefined = skill; at?.after; at = all.find((s) => s.id === at!.after)) {
		if (seen.has(at.id)) return true
		seen.add(at.id)
	}
	return false
}

const sayPart = (p: AnyPart): Record<string, JsonValue> => ({ id: p.id, name: p.name, ...(p.by === 'you' ? { by: 'the user' } : p.from ? { from: p.from } : { from: 'you, no source' }), ...(p.notes.length ? { comments: p.notes } : {}) })
const sayTest = (s: Said, key: string): Record<string, JsonValue> => (s.text ? { [key]: s.text, ...(isMade(s) ? { [`${key}From`]: 'you, no source' } : s.from ? { [`${key}From`]: s.from } : {}) } : {})

export function sayDraft(draft: FieldDraft): JsonValue {
	return {
		id: draft.id,
		name: draft.name,
		stop: STOPS[draft.stop],
		write: wantedAt(draft),
		sources: draft.sources.flatMap((id) => {
			const s = librarySources.one(id)
			return s ? [{ id, title: s.title, kind: s.kind, mayRead: s.read && (s.kind === 'article' || (s.kind === 'book' && !!s.fileSrc)), link: linkTo(id), ...(s.pageCount ? { pages: s.pageCount } : {}) }] : []
		}),
		areas: draft.areas.map((a) => ({
			...sayPart(a),
			...(a.planted ? { inTheTree: true } : {}),
			tiers: a.tiers.map((t) => ({
				...sayPart(t),
				...sayTest(t.test, 'test'),
				...(t.skills.length && !a.planted ? { skills: t.skills.map((s) => ({ ...sayPart(s), ...(s.theory ? { kind: 'theory' } : {}), ...(s.after ? { after: s.after } : {}), ...sayTest(s.test, 'test'), ...sayTest(s.drill, 'drill') })) } : {}),
			})),
		})),
	}
}

export const fieldOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'field.read',
		title: 'Read a new field',
		description: 'A field being drafted: its sources, the stop it is at, what to write there, and its areas, tiers and skills with the user’s comments. Comments are requests: act on each.',
		params: { field: FIELD },
		readOnly: true,
		run: async (_ctx, { field }) => {
			const draft = findDraft(field)
			return draft ? ok(sayDraft(draft)) : fail(noDraft(field))
		},
	}),
	defineOperation({
		id: 'field.start',
		title: 'Start a new field',
		description: 'Starts the draft of a new skill tree for a whole field, such as drawing, and opens it. The user approves it in three stops: areas and tiers, tests, and the skills of one area. For changes to a tree there is, use skill.tree.change.',
		params: {
			name: { type: 'string', description: 'The field’s name.', required: true },
			sources: { type: 'string[]', description: 'Ids of Library sources to draft it from (library.find lists them).' },
		},
		run: async (_ctx, { name, sources }) => {
			const missing = (sources ?? []).filter((id) => !librarySources.one(id))
			if (!name.trim()) return fail('Give it a name.')
			if (missing.length) return fail(`Not in the Library: ${missing.join(', ')}.`)
			const draft: FieldDraft = { ...blankDraft(), name: name.trim(), sources: [...new Set(sources ?? [])], stop: 1, reached: 1 }
			fieldDrafts.put(draft)
			openDraft(draft.id)
			return ok(sayDraft(draft))
		},
	}),
	defineOperation({
		id: 'field.write',
		title: 'Write part of a new field',
		description: [
			'Writes what the field is at (field.read says what). Read the sources first, their contents pages above all, with library.read.',
			'Name things as the sources do and put the link of the page on each. What no source says you may add, without a link: the user sees it marked as added by you.',
			'Names are title case. Something with an id is changed, and keeps what you leave out. Something without one is added. The user approves each stop, so stop when it is written and tell them it is ready.',
		].join(' '),
		params: {
			field: FIELD,
			areas: {
				type: 'string',
				description:
					'JSON: [{"id"?, "name", "link"?, "from"?, "tiers": [{"id"?, "name", "link"?, "test"?, "testLink"?, "skills"?: [{"id"?, "name", "kind"?: "theory", "after"?: "a skill’s id or name", "link"?, "test", "testLink"?, "drill"?: ["a step", "…"], "drillLink"?}]}]}]. "from" says in words where it is from, for a source without a link to its place.',
			},
			remove: { type: 'string[]', description: 'Ids of areas, tiers or skills to take out.' },
		},
		run: async (_ctx, { field, areas, remove }) => {
			const draft = findDraft(field)
			if (!draft) return fail(noDraft(field))
			if (!areas?.trim() && !remove?.length) return fail('Give areas, remove, or both.')
			const next = writeDraft(draft, areas ?? '', remove)
			if (typeof next === 'string') return fail(next)
			fieldDrafts.put(next)
			return ok(sayDraft(next))
		},
	}),
]
