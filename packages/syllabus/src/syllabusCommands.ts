import { defineOperation, fail, ok, type Command, type FileImport, type JsonValue, type RegisteredOperation } from '@lifeboard/node-kit'
import { createShapeId, type Editor } from '@lifeboard/canvas'
import { parse as parseYaml } from 'yaml'
import { asWritten, holdImport, isTree, treeNodes, treeStatus, working } from '@lifeboard/skill-tree'
import { isItem, isTrack, NOTE_TYPE } from './board'
import { showTrack, tick } from './ops'
import { planSyllabusChange } from './changeSyllabus'
import { readNotes, readSyllabi, readSyllabus, readVideos } from './readSyllabus'
import { getItem, getTrack, getTracks, updateItem } from './syllabus'
import { getSkillIndex, getTrackIndex } from './skillIndex'
import { boardGoals, confirmDraft, discardDraft, changesOf, exportSyllabus, importSyllabus } from './syllabusIO'
import { describeDoc, parseSyllabus } from './syllabusYaml'
import { parseNotes, videoNotes } from './videoNotes'

/**
 * Getting syllabi in and out (docs/skill-tree-plan.md, step 5): commands for a person, operations
 * (and so MCP tools) for the agent, and `.yaml` files dropped on the board. Every import lands as a
 * draft to look over, then Confirm or Discard on the bar the board shows while it has one (DraftBar.tsx).
 */

const GROUP = 'Syllabus'

/** The vault items behind the selected cards. */
const selectedCards = (editor: Editor): string[] => editor.getSelectedShapes().filter(isItem).map((card) => card.props.itemId)

/**
 * Says what went wrong where the person is looking: a note on the board with the problems listed.
 * There is no toast an extension can reach, and a note can be read at leisure and deleted.
 */
function reportProblems(editor: Editor, title: string, problems: readonly string[]): void {
	const { center } = editor.getViewportPageBounds()
	editor.run(() => {
		editor.markHistoryStoppingPoint('syllabus problems')
		editor.createShape({
			id: createShapeId(),
			type: NOTE_TYPE,
			x: center.x - 160,
			y: center.y - 80,
			props: { md: `# ${title}\n\n${problems.map((p) => `- ${p}`).join('\n')}\n`, autoHeight: true, w: 320 },
		} as never)
	})
}

/** Right of everything on the board, so a draft never lands on top of what is already there. */
function freeSpot(editor: Editor): { x: number; y: number } {
	const bounds = editor.getCurrentPageBounds()
	if (!bounds) return editor.getViewportPageBounds().center
	return { x: bounds.maxX + 400, y: bounds.minY }
}

/**
 * Reads (a document loaded on demand, or text), parses and imports it (at `at`, or in free space),
 * shows the draft, and returns what happened or why not. A big one takes seconds, so the board says
 * which step it is on (progress.ts) and lays the draft out once, at the end.
 */
async function importText(editor: Editor, source: string | (() => Promise<string>), title = 'Importing the syllabus', at?: { x: number; y: number }, byAgent = false) {
	const outcome = await working(editor, title, 3, async (step) => {
		await step('Reading the document')
		const parsed = parseSyllabus(typeof source === 'string' ? source : await source())
		if (!parsed.ok) return parsed
		const release = holdImport(editor)
		try {
			await step(`Adding ${describeDoc(parsed.doc)}`)
			const result = importSyllabus(editor, byAgent ? { ...parsed.doc, trees: asWritten(parsed.doc.trees) } : parsed.doc, at ?? freeSpot(editor))
			await step('Laying out the trees')
			release()
			// The tree sync lays the board out in a microtask once the hold ends.
			await Promise.resolve()
			return { ok: true as const, result, summary: describeDoc(parsed.doc) }
		} finally {
			release()
		}
	})
	if (!outcome.ok) return outcome
	const { result } = outcome
	if (result.draftIds.length) {
		editor.setSelectedShapes(result.draftIds)
		const bounds = editor.getSelectionPageBounds()
		if (bounds) editor.zoomToBounds(bounds, { animation: { duration: 250 } })
	}
	return outcome
}

/** The goal of the selected list or tree, if one is selected. */
const selectedGoal = (editor: Editor) =>
	editor
		.getSelectedShapes()
		.flatMap((s) => (isTrack(s) ? [getTrack(s.props.trackId)?.goal ?? ''] : isTree(s) ? [s.props.goal] : []))[0]

/**
 * Confirms this board's draft, saying so on the board while the trees lay out. What the draft bar's
 * Confirm runs (DraftBar.tsx); the agent's operation confirms without the progress note.
 */
export async function confirmImport(editor: Editor): Promise<void> {
	await working(editor, 'Confirming the draft', 2, async (step) => {
		const release = holdImport(editor)
		try {
			await step('Adding it to the vault')
			confirmDraft(editor)
			await step('Laying out the trees')
		} finally {
			release()
		}
		await Promise.resolve()
	})
}

export const syllabusCommands: readonly Command[] = [
	{
		id: 'skill-tree.complete',
		title: 'Complete or reopen item',
		group: GROUP,
		when: (ctx) => !!ctx.editor && selectedCards(ctx.editor).some((id) => getItem(id)?.children.length === 0),
		run: ({ editor }) => {
			if (!editor) return
			for (const card of editor.getSelectedShapes().filter(isItem)) {
				const item = getItem(card.props.itemId)
				if (item && !item.children.length) tick(item.itemId, !item.done)
			}
		},
	},
	{
		id: 'skill-tree.import-clipboard',
		title: 'Import syllabus YAML from the clipboard',
		group: GROUP,
		when: (ctx) => ctx.editor !== null,
		run: async ({ editor }) => {
			if (!editor) return
			let text = ''
			try {
				text = await navigator.clipboard.readText()
			} catch {
				reportProblems(editor, 'Could not read the clipboard', ['Allow clipboard access, or drop a .yaml file on the board instead.'])
				return
			}
			const outcome = await importText(editor, text)
			if (!outcome.ok) reportProblems(editor, 'Syllabus not imported', outcome.errors)
		},
	},
	{
		id: 'skill-tree.export-clipboard',
		title: 'Copy a syllabus as YAML (the selected track\'s goal, or the first)',
		group: GROUP,
		when: (ctx) => ctx.editor !== null,
		run: async ({ editor }) => {
			if (!editor) return
			try {
				await navigator.clipboard.writeText(exportSyllabus(editor, selectedGoal(editor)))
			} catch {
				reportProblems(editor, 'Could not write to the clipboard', ['Allow clipboard access and try again.'])
			}
		},
	},
]

/** A `.yaml` file dropped on a board is imported as a draft where it was dropped. */
export const syllabusFileImport: FileImport = {
	extensions: ['yaml', 'yml'],
	onFile: async ({ editor, file, point }) => {
		const outcome = await importText(editor, await file.text(), `Importing ${file.name}`, point)
		if (!outcome.ok) reportProblems(editor, `${file.name} not imported`, outcome.errors)
	},
}

/** The tags `skill.tag` gives, by item id, or why they can't be read. */
function readAssignments(source: string): Record<string, string[]> | string {
	let map: unknown
	try {
		map = parseYaml(source)
	} catch (error) {
		return `Not valid YAML: ${error instanceof Error ? error.message : String(error)}`
	}
	if (!map || typeof map !== 'object' || Array.isArray(map)) return 'Expected a map from item id to a list of node ids.'
	return Object.fromEntries(
		Object.entries(map).map(([itemId, tags]) => {
			const list = Array.isArray(tags) ? tags.map(String) : String(tags ?? '').split(',')
			return [itemId, list.map((t) => t.trim()).filter(Boolean)]
		})
	)
}

const noSyllabus = (asked: string) => `No syllabus "${asked}". Syllabi: ${Object.values(getTracks()).map((t) => t.name || t.trackId).join(', ') || 'none yet'}.`
const FROM = { type: 'number', description: 'Go on from here: the next of the answer before.' } as const

const NO_BOARD = 'No board is open. Open a board and try again.'

export const syllabusOperations: readonly RegisteredOperation[] = [
	defineOperation({
		id: 'skill.import',
		title: 'Import a syllabus',
		description: [
			'Puts a syllabus written in the skill-tree YAML format on the open board, as a draft the user confirms or discards. Open the agent skill "Skill trees" before you write a tree.',
			'Top-level keys: goal (short id), name, tracks (each: id, name, state, defaultTags, items), tree (id, name, layout sectors|lineage|free, sectors, rings, nodes), exercises and modules, for practising the skills of the tree.',
			'An item: id, title, kind (Study|Practice|Ship), medium (book, work, play, film, game, album, talk, exercise, artefact, visit, course, video, track, analysis), tags (node ids), core, childRule (core|all|a number), children.',
			'A node: id, name, kind (root|skill|theory|method|keystone|pillar), icon (a Tabler icon name), sector, ring, about (what it is, in one to three sentences), requires (a list of { node: [ids] } for the nodes it grows from, { needs: [ids] } for nodes it also waits for with no line drawn, { manual: text } for a tick by hand, { item: id }, { done: id }, { count: { min, kind, medium, method } }), source (where its test comes from, e.g. "Card College 3, p. 495"; a test without one is marked for the user as made up).',
			'An exercise: id, name, skill (the node it trains), uses (other nodes it uses), do (what to do), minutes (one set), show ({ url, from, to } for a clip with times such as "1:15", { page } for a book, or { picture }), results ({ missed, got, clean, effortless }: what each answer means here), count (a normal set: "10 reps", "45 seconds" or "400 metres", when it is counted and not judged as one piece), values (what else to fill in with each set, such as ["weight kg"]), measure (what its results are compared as, such as back-squat). Never guess the times of a clip.',
			'A module: id, title, about, skills (five to eight node ids), routine (a list of { exercise: id, sets, minutes } and { revise: how many skills, minutes }). A counted exercise can have plan in place of sets, a line for each set ("warmup 5", "10", "5 weight=60", "max"), with ([exercise ids] done in turn in every set; a plan line then has a part for each, "5 + 12") and rest (seconds).',
			'Ids are short and get the goal as a prefix; an id containing "/" is used as it is. What the vault already has under the same id is updated in place, and entries the document leaves out stay: skill.syllabus.change deletes those.',
			'Returns what was created and updated, or the problems that stopped the import.',
		].join(' '),
		params: {
			yaml: { type: 'string', description: 'The whole syllabus document, as YAML.', required: true },
		},
		// What is new comes as a draft with its own Confirm. What would change under the person's hands is asked first.
		propose: (ctx, args) => {
			if (!ctx.editor) return { refuse: NO_BOARD }
			const parsed = parseSyllabus(args.yaml)
			if (!parsed.ok) return { refuse: `Not imported:\n${parsed.errors.join('\n')}` }
			const changes = changesOf(parsed.doc)
			return changes.length ? { title: `Import ${parsed.doc.name} again (${describeDoc(parsed.doc)})`, changes } : null
		},
		run: async (ctx, args) => {
			if (!ctx.editor) return fail(NO_BOARD)
			const outcome = await importText(ctx.editor, args.yaml, undefined, undefined, !!(ctx.agent || ctx.accepted))
			if (!outcome.ok) return fail(`Not imported:\n${outcome.errors.join('\n')}`)
			// Accepted already: one yes is enough.
			if (ctx.accepted) confirmDraft(ctx.editor)
			return ok({
				draft: true,
				summary: outcome.summary,
				created: outcome.result.created,
				updated: outcome.result.updated,
				next: 'Ask the user to look the dashed draft over and press Confirm or Discard on the bar at the top of the board.',
			})
		},
	}),
	defineOperation({
		id: 'skill.export',
		title: 'Export the syllabus',
		description:
			"Returns one goal's tracks, items and skill tree from the open board in the skill-tree YAML format, ids in full, and the names of every goal the board holds.",
		params: {
			goal: { type: 'string', description: 'The goal name to export. Optional; defaults to the first goal on the board.' },
		},
		readOnly: true,
		run: async (ctx, args) =>
			ctx.editor ? ok({ yaml: exportSyllabus(ctx.editor, args.goal), goals: boardGoals(ctx.editor) }) : fail(NO_BOARD),
	}),
	defineOperation({
		id: 'skill.syllabus.read',
		title: 'Read the syllabi',
		description:
			'The syllabi in the vault, needing no board. With nothing: each with its id, size and the trees made from it, which goals have exercises and modules, and leftovers: entries no syllabus lists, and tags, exercises and modules for skills that are gone. With syllabus: its entries and their works in order, its exercises and its modules, all with full ids. A long answer comes in parts: call again with from set to its next. Look here before skill.syllabus.change, and after a tree is rebuilt.',
		params: {
			syllabus: { type: 'string', description: 'One syllabus, by name or id, or a goal id such as "cards" for everything under it.' },
			find: { type: 'string', description: 'With syllabus: only what has these words in its name, id or skills.' },
			videos: { type: 'boolean', description: 'With syllabus: its YouTube videos instead, each once, with its address, its entries and exercises, the skills they teach, and whether it has a note.' },
			from: FROM,
		},
		readOnly: true,
		run: async (_ctx, args) => {
			if (!args.syllabus) return ok(readSyllabi())
			const read = (args.videos ? readVideos : readSyllabus)(args.syllabus, args.find, args.from)
			return read ? ok(read) : fail(noSyllabus(args.syllabus))
		},
	}),
	defineOperation({
		id: 'skill.video.note',
		title: 'Keep notes on videos',
		description: [
			'Keeps what you learned from videos, for a syllabus with more of them than you can hold at once: skill.video.notes gives the notes of all of them back, in a later chat too. They are your own working notes and change nothing the user sees. A new note on a video replaces the one before.',
			'YAML, a list with one map for each video: video (its address), title, skills, note (anything else worth keeping).',
			'Each skill is a map: name, node (its id in the tree, if it is there), how (what is done, in a sentence or two), needs (what must be known first), from and to (the clearest clip, times you read or saw), and one short field for each thing that tells skills of this field apart, with the same fields for every video. For a balisong: start, handle, finger, direction, end. Leave out what you do not know rather than guess it. A video that teaches nothing new gets a note without skills, so it counts as read.',
		].join(' '),
		params: { notes: { type: 'string', description: 'The notes, as YAML.', required: true } },
		run: async (_ctx, args) => {
			const notes = parseNotes(args.notes)
			if ('errors' in notes) return fail(`Nothing kept:\n${notes.errors.join('\n')}`)
			videoNotes.put(...notes)
			return ok({ kept: notes.length, skills: notes.reduce((sum, n) => sum + n.skills.length, 0) })
		},
	}),
	defineOperation({
		id: 'skill.video.notes',
		title: 'Read the notes on videos',
		description:
			'The notes kept with skill.video.note, one line for each skill, and with syllabus which of its videos have none yet. Read them all before you decide which skills are the same, what each needs first and how to test it. A long answer comes in parts: call again with from set to its next.',
		params: {
			syllabus: { type: 'string', description: 'Only videos of this syllabus, by name or id, or a goal id. Optional.' },
			find: { type: 'string', description: 'Only what has these words.' },
			from: FROM,
		},
		readOnly: true,
		run: async (_ctx, args) => {
			const read = readNotes(args.syllabus, args.find, args.from)
			return read ? ok(read) : fail(noSyllabus(args.syllabus ?? ''))
		},
	}),
	defineOperation({
		id: 'skill.syllabus.change',
		title: 'Change the syllabi',
		description: [
			'Proposes changes to the syllabi in the vault as one list the user accepts or rejects: syllabi, entries (and their works), exercises and modules to add, change or delete. Needs no board. Read first with skill.syllabus.read, and write every id in full as it gives them.',
			'YAML with any of add, change and remove, each holding any of syllabi, entries, exercises and modules. add and change take lists of maps, and change only the fields given. remove takes lists of ids.',
			'A syllabus: id, name, goal, state (active|paused|notStarted), and in change order (entry ids that go first). An entry or a work: id, in (the syllabus or syllabi it is listed on, or the entry it is a work of; a new one here moves it), title, kind, medium, cover, url, tags (node ids it teaches), core, childRule, and in add children. Exercises and modules are as in skill.import.',
			'Deleting an entry takes its works and ticks and takes it off every syllabus. Deleting a syllabus takes the entries only it lists, the skill trees made from it alone, and with the last syllabus of a goal its exercises and modules. Add keep: true under remove to keep those trees, exercises and modules.',
			'Sets already logged keep the minutes their exercise had then: practice.recount gives them the new ones, when the old were a mistake.',
			'Refused while a skill waits for an entry that would go: change the tree first. Put everything that belongs together in one call.',
		].join(' '),
		params: { changes: { type: 'string', description: 'The changes, as YAML.', required: true } },
		propose: (_ctx, args) => {
			const plan = planSyllabusChange(args.changes)
			return 'errors' in plan ? { refuse: plan.errors.join('\n') } : { title: 'Change the syllabi', changes: plan.lines }
		},
		run: async (_ctx, args) => {
			// Read again: the vault may have changed while this waited.
			const plan = planSyllabusChange(args.changes)
			if ('errors' in plan) return fail(plan.errors.join('\n'))
			plan.apply()
			return ok({ changes: plan.lines })
		},
	}),
	defineOperation({
		id: 'skill.item.complete',
		title: 'Complete a syllabus item',
		description:
			'Ticks (or unticks) a syllabus item by its item id. It is vault data, so every board shows the tick. Only items without works can be ticked; an entry is done when its works are.',
		params: {
			itemId: { type: 'string', description: 'The item id, e.g. "adler/011-aristotle/poetics".', required: true },
			done: { type: 'boolean', description: 'False to reopen it. Defaults to true.' },
		},
		run: async (ctx, args) => {
			const item = getItem(args.itemId)
			if (!item) return fail(`No item "${args.itemId}" in the vault.`)
			if (item.children.length) return fail(`"${item.title}" has works; tick those instead.`)
			tick(item.itemId, args.done !== false)
			return ok({ itemId: args.itemId, done: args.done !== false })
		},
	}),
	defineOperation({
		id: 'skill.tag',
		title: 'Tag syllabus items',
		description:
			'Sets the skill-node tags of many vault items at once, for a bulk tagging pass. Takes a YAML map from item id to a list of node ids; each list replaces that item\'s tags.',
		params: {
			assignments: { type: 'string', description: 'YAML, e.g. "adler/001-homer: [adler/greek-epic-drama]".', required: true },
		},
		propose: (_ctx, args) => {
			const map = readAssignments(args.assignments)
			if (typeof map === 'string') return { refuse: map }
			const changes = Object.entries(map).flatMap(([itemId, tags]) => {
				const item = getItem(itemId)
				return item && item.tags.join() !== tags.join() ? [`${item.title} teaches ${tags.join(', ') || 'nothing'}`] : []
			})
			return changes.length ? { title: 'Change what syllabus items teach', changes } : { refuse: 'Nothing would change: check the item ids.' }
		},
		run: async (ctx, args) => {
			const map = readAssignments(args.assignments)
			if (typeof map === 'string') return fail(map)
			const missing: string[] = []
			let tagged = 0
			for (const [itemId, tags] of Object.entries(map)) {
				if (!getItem(itemId)) {
					missing.push(itemId)
					continue
				}
				updateItem(itemId, { tags })
				tagged++
			}
			return ok({ tagged, missing })
		},
	}),
	defineOperation({
		id: 'skill.read',
		title: 'Read syllabus progress',
		description:
			'Returns progress from the vault: tracks with their order, items with done/evidence/tags, and the state of every skill node on the open board (locked, available, unlocked, mastery).',
		params: {
			goal: { type: 'string', description: 'Only this goal (a track goal name). Optional.' },
		},
		readOnly: true,
		run: async (ctx, args) => {
			const goal = args.goal ?? ''
			const tracks = Object.values(getTrackIndex()).filter((t) => !goal || t.goal === goal)
			const index = getSkillIndex()
			const items = Object.values(index).map(({ itemId, title, kind, medium, tags, done, doneAt, evidence, parentItemId }) => ({
				itemId,
				title,
				kind,
				medium,
				tags,
				done,
				doneAt,
				evidence,
				parentItemId,
			}))
			const nodes: JsonValue[] = []
			if (ctx.editor) {
				const treeIds = new Set(ctx.editor.getCurrentPageShapes().flatMap((s) => (s.type === 'node.skill' ? [(s.props as { treeId: string }).treeId] : [])))
				for (const treeId of treeIds) {
					const tree = treeNodes(ctx.editor, treeId)
					const status = treeStatus(ctx.editor, treeId)
					for (const n of tree) {
						const s = status.get(n.props.nodeId)
						nodes.push({
							treeId,
							nodeId: n.props.nodeId,
							name: n.props.name,
							state: s?.state ?? 'locked',
							mastery: s?.mastery.tier ?? 0,
							unmet: s?.conditions.filter((c) => !c.met).map((c) => `${c.label} ${c.have}/${c.need}`) ?? [],
						})
					}
				}
			}
			// The index entries are plain JSON already; the round trip drops undefined fields and satisfies JsonValue.
			return ok(JSON.parse(JSON.stringify({ tracks, items, nodes })) as JsonValue)
		},
	}),
	defineOperation({
		id: 'skill.track.show',
		title: 'Show a track as a list',
		description:
			'Puts a list of a vault track on the open board: the whole outline in reading order, every entry folding to its works, ticking in place. The same track can be listed on any number of boards.',
		params: {
			track: {
				type: 'string',
				description: 'The track id.',
				required: true,
				liveChoices: () => Object.values(getTracks()).filter((t) => !t.draft).map((t) => t.trackId).sort(),
			},
		},
		run: async (ctx, args) => {
			const editor = ctx.editor
			if (!editor) return fail(NO_BOARD)
			const track = getTrack(args.track)
			if (!track) return fail(`No track "${args.track}". Tracks: ${Object.keys(getTracks()).join(', ') || 'none yet'}.`)
			const c = editor.getViewportPageBounds().center
			const id = showTrack(editor, track.trackId, { x: c.x - 190, y: c.y - 280 })
			editor.setSelectedShapes([id])
			return ok({ shown: track.trackId, entries: track.order.length })
		},
	}),
	defineOperation({
		id: 'skill.draft.confirm',
		title: 'Confirm the syllabus draft',
		description: 'Confirms every draft (dashed) syllabus shape on the open board, so it joins the index. The user does this, with Confirm on the bar at the top of the board.',
		params: {},
		propose: () => ({ refuse: 'The user confirms a draft, with Confirm on the bar at the top of the board. Ask them to look it over.' }),
		run: async (ctx) => (ctx.editor ? ok({ confirmed: confirmDraft(ctx.editor) }) : fail(NO_BOARD)),
	}),
	defineOperation({
		id: 'skill.draft.discard',
		title: 'Discard the syllabus draft',
		description: 'Deletes every draft (dashed) syllabus shape on the open board.',
		params: {},
		run: async (ctx) => (ctx.editor ? ok({ discarded: discardDraft(ctx.editor) }) : fail(NO_BOARD)),
	}),
]
