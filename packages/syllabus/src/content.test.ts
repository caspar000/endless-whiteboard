import { describe, expect, it } from 'vitest'
import adlerYaml from '../../../syllabi/adler.yaml?raw'
import mucoreYaml from '../../../syllabi/mucore.yaml?raw'
import filmYaml from '../../../syllabi/film.yaml?raw'
import theatreYaml from '../../../syllabi/theatre.yaml?raw'
import gamesYaml from '../../../syllabi/games.yaml?raw'
import productionYaml from '../../../syllabi/music_production.yaml?raw'
import balisongYaml from '../../../syllabi/balisong_unified.yaml?raw'
import lifeYaml from '../fixtures/whole-life-test.yaml?raw'
import { evaluateTree, parentsOf, parseRequirements, prerequisitesOf } from '@lifeboard/skill-tree'
import { parseSyllabus, type DocItem } from './syllabusYaml'

/** The syllabi in syllabi/ at the repo root, and the whole-life fixture: they parse, and their trees hold together. */
const load = (text: string) => {
	const result = parseSyllabus(text)
	if (!result.ok) throw new Error(result.errors.join('\n'))
	return result.doc
}

/** Every tag names a node, every node is reachable from the root, and no count asks for more than its node can get. */
function checkTree(doc: ReturnType<typeof load>) {
	const items = doc.tracks.flatMap((t) => t.items)
	const tree = doc.trees[0]!
	const nodeIds = new Set(tree.nodes.map((n) => n.nodeId))
	for (const item of items) for (const tag of item.tags) expect(nodeIds.has(tag), `${item.title} → ${tag}`).toBe(true)
	const root = tree.nodes.find((n) => n.kind === 'root')!.nodeId
	const reached = new Set([root])
	for (let grew = true; grew; ) {
		grew = false
		for (const node of tree.nodes) {
			// What it grows from: its prerequisites, or the node it is drawn after.
			const pre = parentsOf(node)
			if (!reached.has(node.nodeId) && pre.length && pre.every((p) => reached.has(p))) {
				reached.add(node.nodeId)
				grew = true
			}
		}
	}
	expect([...nodeIds].filter((id) => !reached.has(id))).toEqual([])
	for (const node of tree.nodes) {
		const parsed = parseRequirements(node.requires)
		expect(parsed.ok, node.nodeId).toBe(true)
		if (!parsed.ok) continue
		for (const c of parsed.conditions) {
			const count = c.value as { min: number; method?: string }
			if (c.key !== 'count' || count.method) continue
			const available = items.filter((i) => i.tags.includes(node.nodeId)).reduce((n, i) => n + leaves(i), 0)
			expect(count.min, node.nodeId).toBeLessThanOrEqual(available)
		}
	}
}

describe('a syllabus with one track', () => {
	it('names its track and its tree the same, as the app keeps them (treeNames.ts)', () => {
		for (const doc of [load(adlerYaml), load(mucoreYaml)]) {
			expect(doc.tracks).toHaveLength(1)
			expect(doc.trees[0]!.name).toBe(doc.tracks[0]!.name)
		}
	}, 30000)
})

/** A name without case, punctuation or "&" for "and": "Drum & Bass" is "Drum and Bass". */
const plain = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const leaves = (item: DocItem): number => (item.children.length ? item.children.reduce((n, c) => n + leaves(c), 0) : 1)

describe('syllabi/adler.yaml', () => {
	const doc = load(adlerYaml)
	const items = doc.tracks[0]!.items
	const tree = doc.trees[0]!
	const nodeIds = new Set(tree.nodes.map((n) => n.nodeId))

	it('holds all 137 entries, in order, as one track', () => {
		expect(doc.tracks).toHaveLength(1)
		expect(items).toHaveLength(137)
		expect(items.map((i) => i.itemId.slice(6, 9))).toEqual(Array.from({ length: 137 }, (_, i) => String(i + 1).padStart(3, '0')))
	})

	it('names each entry by its author, and keeps the ids it has always had', () => {
		expect(items[4]!.title).toBe('Herodotus')
		expect(items[4]!.children.map((c) => c.title)).toEqual(['History'])
		expect(items[9]!.title).toBe('Plato')
	})

	it('keeps the node ids it has always had', () => {
		for (const id of ['root', 'inspectional', 'analytical', 'greek-epic-drama', 'greek-philosophy', 'greek-science', 'greek-history', 'reading-habit']) {
			expect(nodeIds.has(`adler/${id}`)).toBe(true)
		}
	})

	it('tags every entry with a node of the tree', () => {
		for (const item of items) {
			expect(item.tags, item.title).toHaveLength(1)
			expect(nodeIds.has(item.tags[0]!), `${item.title} → ${item.tags[0]}`).toBe(true)
		}
	})

	it('reaches every node from the root, and asks no node for more than it can get', () => {
		checkTree(doc)
		const reached = new Set(['adler/root'])
		for (let grew = true; grew; ) {
			grew = false
			for (const node of tree.nodes) {
				const pre = prerequisitesOf(node.requires)
				if (!reached.has(node.nodeId) && pre.length && pre.every((p) => reached.has(p))) {
					reached.add(node.nodeId)
					grew = true
				}
			}
		}
		expect([...nodeIds].filter((id) => !reached.has(id))).toEqual([])
		for (const node of tree.nodes) {
			const parsed = parseRequirements(node.requires)
			expect(parsed.ok, node.nodeId).toBe(true)
			if (!parsed.ok) continue
			for (const c of parsed.conditions) {
				const count = c.value as { min: number; method?: string }
				if (c.key !== 'count' || count.method) continue
				const available = items.filter((i) => i.tags.includes(node.nodeId)).reduce((n, i) => n + leaves(i), 0)
				expect(count.min, node.nodeId).toBeLessThanOrEqual(available)
			}
		}
	})
})

describe('syllabi/mucore.yaml', () => {
	const doc = load(mucoreYaml)
	const all = doc.tracks[0]!.items
	// The chart's 84 families come first, then the genres of the /mu/ wiki's Essential Charts.
	const units = all.slice(0, 84)
	const genres = all.slice(84)

	it('holds every one of the 1111 recordings once, grouped into 84 families in chart order', () => {
		const recordings = units.flatMap((u) => u.children)
		expect(recordings).toHaveLength(1111)
		expect(new Set(recordings.map((r) => r.itemId)).size).toBe(1111)
		expect(recordings[0]!.title).toMatch(/^Prehistoric: /)
	})

	it("files the Essential Charts' albums once each, in 178 genres, 13 of them folded into the /mu/core node of their name", () => {
		expect(genres).toHaveLength(178)
		const albums = genres.flatMap((g) => g.children)
		expect(albums).toHaveLength(11506)
		expect(new Set([...units, ...genres].flatMap((u) => u.children).map((a) => a.itemId)).size).toBe(1111 + 11506)
		const nodes = new Map(doc.trees[0]!.nodes.map((n) => [n.nodeId, n]))
		const own = genres.filter((g) => g.tags[0] === g.itemId)
		expect(own).toHaveLength(165)
		for (const genre of own) expect(nodes.has(genre.itemId), genre.itemId).toBe(true)
		// Baroque's chart albums are Baroque's: no second Baroque node below it.
		const folded = genres.filter((g) => g.tags[0] !== g.itemId)
		for (const genre of folded) {
			expect(nodes.has(genre.itemId), genre.itemId).toBe(false)
			expect(plain(nodes.get(genre.tags[0]!)?.name ?? ''), genre.itemId).toBe(plain(genre.title))
		}
		expect(folded.map((g) => g.itemId)).toContain('mucore/baroque')
	})

	it('names no node like the skill it grows from', () => {
		const nodes = new Map(doc.trees[0]!.nodes.map((n) => [n.nodeId, n]))
		// The chart's own Rhythm & Blues and Experimental families sit under pillars of their name; a
		// genre under a skill of its name would be that skill twice.
		const twins = [...nodes.values()].filter((n) => parentsOf(n).some((p) => nodes.get(p)?.kind !== 'pillar' && plain(nodes.get(p)?.name ?? '') === plain(n.name)))
		expect(twins.map((n) => n.nodeId)).toEqual([])
	})

	it('locks no node: a genre waits for nothing above it, and lights at a fifth of its albums as /mu/core nodes do', () => {
		const tree = doc.trees[0]!
		const statuses = evaluateTree(tree.nodes, [])
		expect(tree.nodes.filter((n) => statuses.get(n.nodeId)?.state === 'locked').map((n) => n.nodeId)).toEqual([])
		const black = tree.nodes.find((n) => n.nodeId === 'mucore/black-metal')!
		expect(parentsOf(black)).toEqual(['mucore/rock-metal'])
		expect(prerequisitesOf(black.requires)).toEqual([])
		expect(black.requires).toContain('min: 108')
	})

	it('gives every entry and every node an id of its own', () => {
		expect(new Set(all.map((u) => u.itemId)).size).toBe(all.length)
		const nodes = doc.trees[0]!.nodes.map((n) => n.nodeId)
		expect(new Set(nodes).size).toBe(nodes.length)
	})

	it('feeds every family node, and the tree holds together', () => {
		const tree = doc.trees[0]!
		const pillars = tree.nodes.filter((n) => n.kind === 'pillar')
		// The chart's 16 categories, and the 3 hip-hop families the Essential Charts added.
		expect(pillars).toHaveLength(19)
		for (const unit of all) expect(unit.tags).toHaveLength(1)
		checkTree(doc)
	})

	it('lights no node before an album is ticked, only the root and the pillars standing open', () => {
		const statuses = evaluateTree(doc.trees[0]!.nodes, [])
		const lit = doc.trees[0]!.nodes.filter((n) => n.kind !== 'root' && n.kind !== 'pillar' && statuses.get(n.nodeId)?.state === 'unlocked')
		expect(lit.map((n) => n.nodeId)).toEqual([])
	})
})

describe('fixtures/whole-life-test.yaml', () => {
	const doc = load(lifeYaml)
	const nodes = new Map(doc.trees.flatMap((t) => t.nodes.map((n) => [n.nodeId, t.treeId] as const)))

	it('puts you at the centre of five pillars, and a tree on each of the other four', () => {
		const mastery = doc.trees.find((t) => t.treeId === 'mastery')!
		expect(mastery.nodes.filter((n) => n.kind === 'pillar').map((n) => n.name)).toEqual(['Physical', 'Mental', 'Spiritual', 'Practical', 'Social'])
		const mounts = new Set(doc.trees.flatMap((t) => t.mounts))
		expect([...mounts].sort()).toEqual(['mastery/mental', 'mastery/physical', 'mastery/social', 'mastery/spiritual'])
	})

	it('tags every item to a node it has, and requires only nodes it has', () => {
		for (const item of doc.tracks.flatMap((t) => t.items)) for (const tag of item.tags) expect(nodes.has(tag), `${item.title} → ${tag}`).toBe(true)
		for (const tree of doc.trees)
			for (const node of tree.nodes) for (const id of prerequisitesOf(node.requires)) expect(nodes.has(id), `${node.nodeId} → ${id}`).toBe(true)
	})

	it('shares Steady Attention between Meditation and Attention', () => {
		const steady = doc.trees.find((t) => t.treeId === 'meditation')!.nodes.find((n) => n.nodeId === 'meditation/steady-attention')!
		expect(prerequisitesOf(steady.requires).map((id) => nodes.get(id))).toEqual(['meditation', 'attention'])
	})
})

describe('syllabi/film.yaml', () => {
	const doc = load(filmYaml)
	const entries = doc.tracks.flatMap((t) => t.items)

	it('has a tree that holds together, hung under the Practical pillar', () => {
		checkTree(doc)
		expect(doc.trees[0]!.mounts).toEqual(['mastery/practical'])
	})

	it('keeps every skill node to a dozen entries or so, each a person with their works', () => {
		const per = new Map<string, number>()
		for (const e of entries) per.set(e.tags[0]!, (per.get(e.tags[0]!) ?? 0) + 1)
		for (const [node, n] of per) expect(n, node).toBeLessThanOrEqual(12)
		const tarkovsky = entries.find((e) => e.itemId === 'film/tarkovsky')!
		expect(tarkovsky.title).toBe('Андрей Тарковский')
		expect(tarkovsky.children.map((c) => c.title)).toContain('Сталкер (1979)')
	})
})

describe('syllabi/theatre.yaml', () => {
	const doc = load(theatreYaml)
	const entries = doc.tracks.flatMap((t) => t.items)

	it('has a tree that holds together, hung under the Practical pillar', () => {
		checkTree(doc)
		expect(doc.trees[0]!.mounts).toEqual(['mastery/practical'])
	})

	it('keeps every skill node to a dozen entries or so, Russian and Georgian people under their own names', () => {
		const per = new Map<string, number>()
		for (const e of entries) per.set(e.tags[0]!, (per.get(e.tags[0]!) ?? 0) + 1)
		for (const [node, n] of per) expect(n, node).toBeLessThanOrEqual(12)
		expect(entries.find((e) => e.itemId === 'theatre/stanislavsky')!.title).toBe('Константин Станиславский')
		const sturua = entries.find((e) => e.itemId === 'theatre/sturua')!
		expect(sturua.title).toBe('რობერტ სტურუა')
		expect(sturua.children.map((c) => c.title)).toContain('რიჩარდ III (1979)')
	})
})

describe('syllabi/games.yaml', () => {
	const doc = load(gamesYaml)
	const entries = doc.tracks.flatMap((t) => t.items)

	it('has a tree that holds together, hung under the Practical pillar', () => {
		checkTree(doc)
		expect(doc.trees[0]!.mounts).toEqual(['mastery/practical'])
	})

	it('keeps every skill node to a dozen entries or so, each a studio or designer with their games', () => {
		const per = new Map<string, number>()
		for (const e of entries) per.set(e.tags[0]!, (per.get(e.tags[0]!) ?? 0) + 1)
		for (const [node, n] of per) expect(n, node).toBeLessThanOrEqual(12)
		const valve = entries.find((e) => e.itemId === 'games/valve')!
		expect(valve.children.map((c) => c.title)).toEqual(['Half-Life (1998)', 'Portal (2007)', 'Team Fortress 2 (2007)', 'Left 4 Dead (2008)', 'Half-Life: Alyx (2020)'])
		expect(entries.find((e) => e.itemId === 'games/pajitnov')!.title).toBe('Алексей Пажитнов')
	})
})

describe('syllabi/music_production.yaml', () => {
	const doc = load(productionYaml)
	const tree = doc.trees[0]!
	const byId = new Map(tree.nodes.map((n) => [n.nodeId, n]))
	const conditions = (requires: string) => {
		const parsed = parseRequirements(requires)
		return parsed.ok ? parsed.conditions : []
	}
	const BRANCHES = ['theory', 'piano', 'mpc', 'writing', 'sound', 'mixing', 'mastering', 'game-audio'].map((id) => `production/${id}`)
	/** A node's branch: the pillar the node it grows from leads back to. */
	const branchOf = (id: string): string => {
		for (let at = id, guard = 0; guard < 64; guard++) {
			if (BRANCHES.includes(at)) return at
			const first = prerequisitesOf(byId.get(at)?.requires ?? '')[0]
			if (!first) return ''
			at = first
		}
		return ''
	}
	/** The nodes a node waits for without growing from them: locks the tree draws no line for. */
	const needsOf = (requires: string) => conditions(requires).flatMap((c) => (c.key === 'needs' ? (c.value as string[]) : []))
	/** The one list's entries, a branch each, and what a branch holds: its skills' entries and its shipped pieces. */
	const branches = doc.tracks[0]!.items
	const inBranch = (id: string) => branches.find((entry) => entry.itemId === `production/${id}`)!.children
	/** Every item under these, each carrying the tags of the entries it sits in, as the app reads them. */
	const flat = (items: readonly DocItem[], inherited: readonly string[] = []): DocItem[] =>
		items.flatMap((item) => {
			const tags = [...inherited, ...item.tags]
			return [{ ...item, tags }, ...flat(item.children, tags)]
		})
	const SIDE = ['piano-neo-soul', 'drums-boom-bap', 'drums-house', 'style-hip-hop', 'style-electronic', 'style-jazz-soul', 'orchestration', 'mix-vocals'].map((id) => `production/${id}`)

	it('has one root and eight branches standing open under it', () => {
		expect(tree.nodes.filter((n) => n.kind === 'root').map((n) => n.nodeId)).toEqual(['production/root'])
		const pillars = tree.nodes.filter((n) => n.kind === 'pillar')
		expect(pillars.map((n) => n.nodeId)).toEqual(BRANCHES)
		for (const pillar of pillars) expect(conditions(pillar.requires), pillar.nodeId).toEqual([{ key: 'node', value: ['production/root'] }])
	})

	it('gives every node an id of its own, names only nodes it has, and reaches every node from the root', () => {
		expect(byId.size).toBe(tree.nodes.length)
		for (const node of tree.nodes) {
			expect(parseRequirements(node.requires).ok, node.nodeId).toBe(true)
			for (const pre of [...prerequisitesOf(node.requires), ...needsOf(node.requires)]) expect(byId.has(pre), `${node.nodeId} → ${pre}`).toBe(true)
			// One line into every node, so the tree view draws a tree.
			if (node.kind !== 'root') expect(prerequisitesOf(node.requires), node.nodeId).toHaveLength(1)
		}
		const reached = new Set(['production/root'])
		for (let grew = true; grew; ) {
			grew = false
			for (const node of tree.nodes) {
				// Every lock counts here, drawn or not: a node that needs one of its own descendants could never open.
				const pre = [...prerequisitesOf(node.requires), ...needsOf(node.requires)]
				if (!reached.has(node.nodeId) && pre.length && pre.every((p) => reached.has(p))) {
					reached.add(node.nodeId)
					grew = true
				}
			}
		}
		expect(tree.nodes.map((n) => n.nodeId).filter((id) => !reached.has(id))).toEqual([])
	})

	it('unlocks a skill on one test ticked by hand, a goal on a shipped piece, and the method ladder on analyses', () => {
		for (const node of tree.nodes) {
			const own = conditions(node.requires).filter((c) => c.key !== 'node' && c.key !== 'needs')
			if (node.kind === 'skill') {
				expect(own.map((c) => c.key), node.nodeId).toEqual(['manual'])
				expect((own[0]!.value as string).length, node.nodeId).toBeGreaterThan(20)
			} else if (node.kind === 'keystone') {
				expect(own, node.nodeId).toEqual([{ key: 'count', value: { min: 1, kind: 'ship' } }])
			} else if (node.kind === 'method') {
				// Counted across the whole tree, as a method node's evidence is.
				expect(own.map((c) => (c.value as { medium?: string }).medium), node.nodeId).toEqual(['analysis'])
			}
		}
		expect(tree.nodes.filter((n) => n.kind === 'keystone')).toHaveLength(10)
		expect(tree.nodes.filter((n) => n.kind === 'method').map((n) => (conditions(n.requires).find((c) => c.key === 'count')!.value as { min: number }).min)).toEqual([1, 5, 15])
	})

	it('puts every node in a branch, and requires no style or side node', () => {
		for (const node of tree.nodes) if (node.kind !== 'root') expect(branchOf(node.nodeId), node.nodeId).not.toBe('')
		for (const id of SIDE) expect(byId.has(id), id).toBe(true)
		for (const node of tree.nodes) for (const pre of [...prerequisitesOf(node.requires), ...needsOf(node.requires)]) expect(SIDE.includes(pre), `${node.nodeId} → ${pre}`).toBe(false)
	})

	it('locks a skill behind another branch in few places, the goals aside', () => {
		const locks = tree.nodes
			.filter((n) => n.kind === 'skill')
			.flatMap((n) => needsOf(n.requires).filter((pre) => branchOf(pre) !== branchOf(n.nodeId)).map((pre) => `${n.nodeId} → ${pre}`))
		expect(locks.length).toBeLessThanOrEqual(16)
		// The quick jobs on the MPC wait for the skill, not the tool.
		expect(locks).toContain('production/mpc-rough-mix → production/mix-balance')
		expect(locks).toContain('production/mpc-quick-master → production/master-limiting')
	})
	it('is one list, with an entry for every branch that has lessons and one for the finger drumming path', () => {
		// One track, named as the tree is: a tree made from a file with one track takes that track's name.
		expect(doc.tracks.map((track) => [track.trackId, track.name, track.state])).toEqual([['production/production', tree.name, 'active']])
		// Piano's lessons are not written, and an entry with nothing in it would be a box to tick.
		expect(branches.map((entry) => entry.itemId)).toEqual([...BRANCHES.filter((id) => id !== 'production/piano'), 'production/finger-drumming'])
		for (const entry of branches) {
			expect(entry.title, entry.itemId).toBe(byId.get(entry.itemId)?.name ?? 'Finger drumming')
			expect([entry.tags, entry.childRule], entry.itemId).toEqual([[], 'all'])
			expect(entry.children.length, entry.itemId).toBeGreaterThan(0)
		}
		const all = flat(branches)
		expect(new Set(all.map((item) => item.itemId)).size).toBe(all.length)
		for (const item of all) for (const tag of item.tags) expect(byId.has(tag), `${item.itemId} → ${tag}`).toBe(true)
	})

	it('gives a theory skill one entry named for it, its lessons and drills each a link to their source', () => {
		const entries = inBranch('theory')
		const HOSTS = ['viva.pressbooks.pub', 'www.musictheory.net', 'tonedear.com', 'www.teoria.com', 'www.miles.be']
		for (const entry of entries) {
			expect(entry.tags, entry.itemId).toHaveLength(1)
			const node = byId.get(entry.tags[0]!)!
			expect(branchOf(node.nodeId), entry.itemId).toBe('production/theory')
			expect(entry.title).toBe(node.name)
			expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
			expect(entry.childRule).toBe('all')
			expect(entry.children.length, entry.itemId).toBeGreaterThan(0)
			for (const work of entry.children) {
				expect(['Study', 'Practice'], work.itemId).toContain(work.kind)
				expect(HOSTS, work.itemId).toContain(new URL(work.url).host)
			}
		}
		// Every theory skill but the two that are practised by doing their own test.
		const taught = new Set(entries.map((entry) => entry.tags[0]!))
		const untaught = tree.nodes.filter((n) => n.kind === 'skill' && branchOf(n.nodeId) === 'production/theory' && !taught.has(n.nodeId)).map((n) => n.nodeId)
		expect(untaught).toEqual(['production/ear-songs', 'production/ear-jazz'])
		expect(entries).toHaveLength(33)
		expect(entries.reduce((n, entry) => n + entry.children.length, 0)).toBe(117)
	})
	it("files the MPC Bible's chapters once each under the MPC skill they teach, titled as the book titles them", () => {
		const entries = inBranch('mpc')
		for (const entry of entries) {
			expect(entry.tags, entry.itemId).toHaveLength(1)
			const node = byId.get(entry.tags[0]!)!
			expect(branchOf(node.nodeId), entry.itemId).toBe('production/mpc')
			expect(entry.title).toBe(node.name)
			expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
			expect(entry.childRule).toBe('all')
		}
		const chapters = entries.flatMap((entry) => entry.children)
		for (const chapter of chapters) expect(chapter.title, chapter.itemId).toMatch(/^MPC Bible (000|[A-E]\d\d:?|Appendix [AB]:) \S/)
		const codes = chapters.map((chapter) => /^MPC Bible (000|[A-E]\d\d|Appendix [AB])/.exec(chapter.title)![1]!)
		// Five A, thirteen B, ten C, four of the five D (not D03, the MPC2 migration guide), four E, two appendices.
		expect([...codes].sort()).toEqual(
			['000', ...[1, 2, 3, 4, 5].map((n) => `A0${n}`), 'Appendix A', 'Appendix B', ...Array.from({ length: 13 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`), ...Array.from({ length: 10 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`), 'D01', 'D02', 'D04', 'D05', 'E01', 'E02', 'E03', 'E04'].sort()
		)
		expect(chapters.find((chapter) => chapter.itemId.endsWith('/bible-b13'))!.title).toBe('MPC Bible B13: Mixing & Exporting')
		// The one chapter on mixing and exporting also counts for the export and the rough mix.
		expect(chapters.find((chapter) => chapter.itemId.endsWith('/bible-b13'))!.tags).toEqual(['production/mpc-export', 'production/mpc-rough-mix'])
	})
	it('teaches composition from checked sources, with the pieces its goals count and the analyses its ladder counts', () => {
		const items = inBranch('writing')
		const HOSTS = ['viva.pressbooks.pub', 'learningmusic.ableton.com', 'makingmusic.ableton.com', 'www.hooktheory.com', 'alanbelkinmusic.com', 'www.halleonard.com']
		const entries = items.filter((item) => item.children.length)
		for (const entry of entries) {
			expect(entry.tags, entry.itemId).toHaveLength(1)
			const node = byId.get(entry.tags[0]!)!
			expect(branchOf(node.nodeId), entry.itemId).toBe('production/writing')
			expect(entry.title).toBe(node.name)
			expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
			for (const work of entry.children) {
				// A lesson links to its source; a piece of your own or an analysis has nowhere to link.
				if (work.url) expect(HOSTS, work.itemId).toContain(new URL(work.url).host)
				else expect(['track', 'analysis'], work.itemId).toContain(work.medium)
			}
		}
		// A shipped piece stands alone in the track, tagged to its goal first and then the skills it shows.
		const ships = items.filter((item) => !item.children.length)
		expect(ships.map((ship) => [ship.kind, ship.medium, ship.tags[0]])).toEqual(['loop', 'beat', 'track', 'ep', 'album'].map((goal) => ['Ship', 'track', `production/ks-${goal}`]))
		for (const ship of ships) expect(byId.get(ship.tags[0]!)!.kind, ship.itemId).toBe('keystone')
		// Fifteen analyses, enough for the last step of the ladder, split over its three nodes.
		const analyses = entries.flatMap((entry) => entry.children.filter((work) => work.medium === 'analysis').map(() => entry.tags[0]!.replace('production/deconstruct-', '')))
		expect(analyses.filter((n) => n === '1')).toHaveLength(1)
		expect(analyses.filter((n) => n === '5')).toHaveLength(4)
		expect(analyses.filter((n) => n === '15')).toHaveLength(10)
		const taught = new Set(entries.map((entry) => entry.tags[0]!))
		const untaught = tree.nodes.filter((n) => n.kind === 'skill' && branchOf(n.nodeId) === 'production/writing' && !taught.has(n.nodeId)).map((n) => n.nodeId.replace('production/', ''))
		expect(untaught).toEqual(['drums-boom-bap', 'drums-house', 'hooks', 'sample-writing', 'theme-variations', 'record-planning', 'style-hip-hop', 'style-electronic', 'style-jazz-soul'])
	})
	it('opens a goal once its skills are ticked and its piece is shipped, and the ladder as analyses are done', () => {
		const all = flat(branches)
		const evidenceOf = (pick: (item: DocItem) => boolean) =>
			all.filter((item) => !item.children.length && pick(item)).map((item) => ({ id: item.itemId, title: item.title, doneAt: '2026-11-28', kind: item.kind, medium: item.medium, method: '', tags: item.tags }))
		const nodes = (ticked: boolean) => tree.nodes.map((n) => ({ nodeId: n.nodeId, name: n.name, requires: n.requires, kind: n.kind, tickedAt: ticked && n.kind === 'skill' ? '2026-11-28' : '' }))
		const stateOf = (status: ReturnType<typeof evaluateTree>, id: string) => status.get(`production/${id}`)!.state

		// Every skill ticked and nothing shipped: the goals are in reach and none is met.
		const skilled = evaluateTree(nodes(true), [])
		expect(stateOf(skilled, 'ks-loop')).toBe('available')
		expect(stateOf(skilled, 'ks-beat')).toBe('locked')

		const shipped = evaluateTree(nodes(true), evidenceOf((item) => item.kind === 'Ship'))
		for (const goal of ['loop', 'beat', 'track', 'ep', 'album', 'game-cue', 'game-score']) expect(stateOf(shipped, `ks-${goal}`), goal).toBe('unlocked')
		// The piano's pieces arrive with its branch.
		expect(stateOf(shipped, 'ks-blues-solo')).toBe('available')

		const analysed = (n: number) => evaluateTree(nodes(false), evidenceOf((item) => item.medium === 'analysis').slice(0, n))
		expect(['deconstruct-1', 'deconstruct-5', 'deconstruct-15'].map((id) => stateOf(analysed(4), id))).toEqual(['unlocked', 'available', 'locked'])
		expect(stateOf(analysed(15), 'deconstruct-15')).toBe('unlocked')
		// Nothing ticked, nothing open but the root and the branches.
		const cold = evaluateTree(nodes(false), [])
		expect(tree.nodes.filter((n) => cold.get(n.nodeId)!.state === 'unlocked').map((n) => n.kind)).toEqual(['root', ...BRANCHES.map(() => 'pillar')])
	})
	it('teaches sound design from checked sources, and counts five MPC chapters for the sampling skills they teach', () => {
		const entries = inBranch('sound')
		const HOSTS = ['www.soundonsound.com', 'learningsynths.ableton.com', 'www.syntorial.com', 'www.weslpress.org', 'www.dukeupress.edu']
		for (const entry of entries) {
			expect(entry.tags, entry.itemId).toHaveLength(1)
			const node = byId.get(entry.tags[0]!)!
			expect(branchOf(node.nodeId), entry.itemId).toBe('production/sound')
			expect(entry.title).toBe(node.name)
			expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
			expect(entry.children.length, entry.itemId).toBeGreaterThan(0)
			for (const work of entry.children) expect(HOSTS, work.itemId).toContain(new URL(work.url).host)
		}
		expect(entries).toHaveLength(15)
		expect(entries.reduce((n, entry) => n + entry.children.length, 0)).toBe(52)
		// A chapter of the MPC Bible that teaches a sound skill counts there too, ticked once.
		const lent = inBranch('mpc').flatMap((entry) => entry.children)
			.flatMap((chapter) => chapter.tags.filter((tag) => branchOf(tag) === 'production/sound').map((tag) => `${chapter.itemId.split('/').pop()} → ${tag.replace('production/', '')}`))
		expect(lent.sort()).toEqual(['bible-b02 → drum-layering', 'bible-b06 → sample-editing', 'bible-c01 → sample-key-tempo', 'bible-c02 → sample-flipping', 'bible-c06 → synth-wavetable'])
		const fed = new Set([...entries.map((entry) => entry.tags[0]!), ...lent.map((line) => `production/${line.split(' → ')[1]}`)])
		const unfed = tree.nodes.filter((n) => n.kind === 'skill' && branchOf(n.nodeId) === 'production/sound' && !fed.has(n.nodeId)).map((n) => n.nodeId.replace('production/', ''))
		expect(unfed).toEqual(['synth-bass', 'sample-texture', 'resampling', 'sound-library'])
	})
	it('teaches mixing and mastering by the chapters of three books, with slots for practice mixes and masters', () => {
		const HOSTS = ['www.taylorfrancis.com', 'www.routledge.com', 'harmanhowtolisten.blogspot.com', 'cambridge-mt.com']
		for (const [branch, count, works] of [
			['mixing', 25, 51],
			['mastering', 10, 24],
		] as const) {
			const entries = inBranch(branch)
			for (const entry of entries) {
				expect(entry.tags, entry.itemId).toHaveLength(1)
				const node = byId.get(entry.tags[0]!)!
				expect(branchOf(node.nodeId), entry.itemId).toBe(`production/${branch}`)
				expect(entry.title).toBe(node.name)
				expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
				for (const work of entry.children) {
					if (work.url) expect(HOSTS, work.itemId).toContain(new URL(work.url).host)
					else expect(work.medium, work.itemId).toBe('track')
				}
			}
			expect(entries).toHaveLength(count)
			expect(entries.reduce((n, entry) => n + entry.children.length, 0)).toBe(works)
		}
		const all = branches.flatMap((entry) => entry.children).flatMap((entry) => entry.children)
		// Senior's twenty chapters and the twenty of Katz's twenty-three that are about stereo mastering, once each.
		expect(all.filter((work) => work.title.startsWith('Mike Senior, Mixing Secrets: Chapter ')).map((work) => Number(/Chapter (\d+)/.exec(work.title)![1])).sort((x, y) => x - y)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
		expect(all.filter((work) => work.title.startsWith('Bob Katz, Mastering Audio: Chapter ')).map((work) => Number(/Chapter (\d+)/.exec(work.title)![1])).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 20, 21, 22, 23])
		// A practice mix or master is a made thing: it is what gives these skills their shipped pieces.
		expect(all.filter((work) => /^Practice (mix|master) \d$/.test(work.title)).map((work) => work.kind)).toEqual(Array.from({ length: 6 }, () => 'Ship'))
		const taught = new Set(branches.flatMap((entry) => entry.children).flatMap((entry) => entry.tags))
		const untaught = tree.nodes.filter((n) => n.kind === 'skill' && ['production/mixing', 'production/mastering'].includes(branchOf(n.nodeId)) && !taught.has(n.nodeId)).map((n) => n.nodeId.replace('production/', ''))
		expect(untaught).toEqual(['mix-ear-compression', 'mix-instruments', 'mix-vocals'])
	})
	it('teaches game audio on FMOD and Godot, with the two pieces its goals count', () => {
		const items = inBranch('game-audio')
		const HOSTS = ['www.informit.com', 'www.taylorfrancis.com', 'www.fmod.com', 'fmod-gdextension.readthedocs.io', 'en.wikipedia.org']
		const entries = items.filter((item) => item.children.length)
		for (const entry of entries) {
			expect(entry.tags, entry.itemId).toHaveLength(1)
			const node = byId.get(entry.tags[0]!)!
			expect(branchOf(node.nodeId), entry.itemId).toBe('production/game-audio')
			expect(entry.title).toBe(node.name)
			expect(entry.itemId.split('/').pop()).toBe(node.nodeId.replace('production/', 'learn-'))
			for (const work of entry.children) expect(HOSTS, work.itemId).toContain(new URL(work.url).host)
		}
		expect(entries).toHaveLength(16)
		expect(entries.reduce((n, entry) => n + entry.children.length, 0)).toBe(46)
		// The integration's guide, in its own order, is what "FMOD in Godot" works through.
		expect(entries.find((entry) => entry.itemId === 'production/game-audio/learn-fmod-godot')!.children.map((work) => work.title.replace('fmod-gdextension: ', ''))).toEqual([
			'Setup guide',
			'Initialization',
			'Using FMOD plugin',
			'Loading banks',
			'Playing events',
			'Playing sounds',
			'Other FmodServer api examples',
		])
		const ships = items.filter((item) => !item.children.length)
		expect(ships.map((ship) => [ship.kind, ship.medium, ship.tags[0]])).toEqual([
			['Ship', 'track', 'production/ks-game-cue'],
			['Ship', 'track', 'production/ks-game-score'],
		])
		// Ambiences are fed by the instrument reference, filed under variation.
		const fed = new Set(entries.flatMap((entry) => [...entry.tags, ...entry.children.flatMap((work) => work.tags)]))
		expect(tree.nodes.filter((n) => n.kind === 'skill' && branchOf(n.nodeId) === 'production/game-audio' && !fed.has(n.nodeId))).toEqual([])
	})
	it('grows a finger drumming path from the MPC that nothing outside it requires, taught by one course', () => {
		const path = tree.nodes.filter((n) => n.nodeId.startsWith('production/fd-'))
		expect(path).toHaveLength(11)
		const inPath = new Set(path.map((n) => n.nodeId))
		// It starts at "Building drum kits", and every later step grows from a step of the path.
		expect(prerequisitesOf(path[0]!.requires)).toEqual(['production/mpc-kits'])
		for (const node of path.slice(1)) expect(inPath.has(prerequisitesOf(node.requires)[0]!), node.nodeId).toBe(true)
		for (const node of tree.nodes) {
			if (inPath.has(node.nodeId)) continue
			for (const pre of [...prerequisitesOf(node.requires), ...needsOf(node.requires)]) expect(inPath.has(pre), `${node.nodeId} → ${pre}`).toBe(false)
		}
		const items = inBranch('finger-drumming')
		const entries = items.filter((item) => item.children.length)
		expect(entries.map((entry) => entry.tags[0])).toEqual(path.map((n) => n.nodeId))
		for (const entry of entries) {
			expect(entry.title).toBe(byId.get(entry.tags[0]!)!.name)
			for (const work of entry.children) {
				expect(work.title, work.itemId).toMatch(/^The Quest for Groove, [^:]+: \S/)
				expect(new URL(work.url).host, work.itemId).toBe('questforgroove.com')
			}
		}
		expect(entries.reduce((n, entry) => n + entry.children.length, 0)).toBe(59)
		// One made thing, so the path's skills can earn a tier.
		expect(items.filter((item) => !item.children.length).map((item) => [item.kind, item.tags])).toEqual([['Ship', ['production/fd-timing', 'production/fd-fills', 'production/fd-foundation']]])
	})
})

describe('syllabi/balisong_unified.yaml', () => {
	const doc = load(balisongYaml)
	const tree = doc.trees[0]!

	it('parses, tags only nodes it has and reaches every node from the root', () => {
		expect(doc.tracks).toHaveLength(1)
		checkTree(doc)
	})

	it('draws one line into every node and opens no node on its own descendants', () => {
		const byId = new Map(tree.nodes.map((n) => [n.nodeId, n]))
		expect(byId.size).toBe(tree.nodes.length)
		const locks = (requires: string) => {
			const parsed = parseRequirements(requires)
			const needs = parsed.ok ? parsed.conditions.flatMap((c) => (c.key === 'needs' ? (c.value as string[]) : [])) : []
			return [...prerequisitesOf(requires), ...needs]
		}
		const reached = new Set(tree.nodes.filter((n) => n.kind === 'root').map((n) => n.nodeId))
		for (let grew = true; grew; ) {
			grew = false
			for (const node of tree.nodes) {
				if (node.kind !== 'root') expect(prerequisitesOf(node.requires), node.nodeId).toHaveLength(1)
				if (!reached.has(node.nodeId) && locks(node.requires).every((id) => reached.has(id))) {
					reached.add(node.nodeId)
					grew = true
				}
			}
		}
		expect(tree.nodes.map((n) => n.nodeId).filter((id) => !reached.has(id))).toEqual([])
	})

	it('has five modules, whose routines practise each of their skills', () => {
		const skillOf = new Map(doc.exercises.map((e) => [e.id, e.skill]))
		expect(doc.modules.map((m) => m.title)).toEqual(['First openings', 'Rolls and fans', 'Chaplins and hand changes', 'First aerials', 'First flow'])
		for (const module of doc.modules) {
			const practised = new Set(module.routine.flatMap((step) => ('exercise' in step ? [skillOf.get(step.exercise)] : [])))
			expect([...practised].sort(), module.title).toEqual([...module.skills].sort())
		}
		const inModules = new Set(doc.modules.flatMap((m) => m.skills))
		expect(doc.exercises.map((e) => e.skill).filter((skill) => !inModules.has(skill))).toEqual([])
	})

	it('says what each answer means, and shows every exercise but the last', () => {
		for (const e of doc.exercises) expect(Object.values(e.results).every(Boolean), e.id).toBe(true)
		expect(doc.exercises.filter((e) => !e.show).map((e) => e.skill)).toEqual(['balisong-unified/ks-beginner'])
		for (const { id, show } of doc.exercises) if (show) expect(show.to, id).toBeGreaterThan(show.from)
	})
})
