import { describe, expect, it } from 'vitest'
import type { NodeDef, TreeDef, TreeDefs } from './treeDefs'
import { MAX_SHOWN_ITEMS, reachFrom, rootOfTree, treeGraph, viewContents, viewStart } from './views'

const node = (nodeId: string, requires: string[] = [], kind = 'skill'): NodeDef => ({
	nodeId,
	name: nodeId,
	kind,
	icon: '',
	sector: '',
	ring: '',
	requires: requires.length ? `- node: [${requires.join(', ')}]` : '',
})
const tree = (treeId: string, nodes: NodeDef[], ...mounts: string[]): TreeDef => ({ treeId, name: treeId, goal: '', sectors: '', rings: '', mounts, nodes, removed: [], draft: '', ticked: {}, madeFrom: [], deleted: false })

/** Mastery, two pillars, a tree on each pillar, and a tree hanging from nothing. */
const VAULT: TreeDefs = {
	mastery: tree('mastery', [node('mastery/root', [], 'mastery'), node('mastery/mental', ['mastery/root'], 'pillar'), node('mastery/physical', ['mastery/root'], 'pillar')]),
	adler: tree('adler', [node('adler/root', [], 'root'), node('adler/epic', ['adler/root']), node('adler/method', [], 'method')], 'mastery/mental'),
	body: tree('body', [node('body/train'), node('body/strength', ['body/train'])], 'mastery/physical'),
	loose: tree('loose', [node('loose/a')]),
}

describe('treeGraph', () => {
	it('finds each root, hangs loose nodes from it, and mounts trees on their node', () => {
		const g = treeGraph(VAULT)
		expect(g.rootOf.get('adler')).toBe('adler/root')
		expect(g.rootOf.get('body')).toBe('body/train')
		expect(g.loose).toContainEqual({ from: 'adler/root', to: 'adler/method' })
		expect(g.mounts).toEqual([
			{ from: 'mastery/mental', to: 'adler/root', treeId: 'adler' },
			{ from: 'mastery/physical', to: 'body/train', treeId: 'body' },
		])
	})

	it('takes a prerequisite from another tree: the node is shared and reached from both', () => {
		const vault = { ...VAULT, body: tree('body', [node('body/train'), node('body/strength', ['body/train']), node('body/calm', ['body/train', 'adler/epic'])], 'mastery/physical') }
		const g = treeGraph(vault)
		expect(g.prerequisites).toContainEqual({ from: 'adler/epic', to: 'body/calm' })
		expect(g.prerequisites).toContainEqual({ from: 'body/train', to: 'body/calm' })
		expect(reachFrom(g, 'mastery/mental').has('body/calm')).toBe(true)
		expect(reachFrom(g, 'mastery/physical').has('body/calm')).toBe(true)
	})

	it('ignores a prerequisite no tree has', () => {
		const g = treeGraph({ a: tree('a', [node('a/x'), node('a/y', ['a/x', 'gone/z'])]) })
		expect(g.prerequisites).toEqual([{ from: 'a/x', to: 'a/y' }])
	})

	it('ignores a mount on a missing node or on the tree itself', () => {
		const g = treeGraph({ a: tree('a', [node('a/x')], 'nowhere'), b: tree('b', [node('b/x')], 'b/x') })
		expect(g.mounts).toEqual([])
	})
})

describe('reachFrom', () => {
	it('from Mastery reaches every pillar and every tree mounted on them, not the unmounted one', () => {
		const reach = reachFrom(treeGraph(VAULT), 'mastery/root')
		expect([...reach].sort()).toEqual(
			['mastery/root', 'mastery/mental', 'mastery/physical', 'adler/root', 'adler/epic', 'adler/method', 'body/train', 'body/strength'].sort()
		)
	})

	it('from a pillar reaches only that pillar and its trees', () => {
		expect([...reachFrom(treeGraph(VAULT), 'mastery/physical')].sort()).toEqual(['body/strength', 'body/train', 'mastery/physical'])
	})
})

describe('viewStart and rootOfTree', () => {
	it('starts at the chosen root, else the tree root', () => {
		const g = treeGraph(VAULT)
		expect(viewStart(g, { treeId: 'adler', root: '' })).toBe('adler/root')
		expect(viewStart(g, { treeId: 'adler', root: 'adler/epic' })).toBe('adler/epic')
		expect(viewStart(g, { treeId: 'adler', root: 'gone' })).toBe('adler/root')
	})

	it('prefers a node of kind root or mastery, then one without prerequisites', () => {
		expect(rootOfTree([node('x/a', ['x/b']), node('x/b')])).toBe('x/b')
		expect(rootOfTree([node('x/a'), node('x/b', [], 'root')])).toBe('x/b')
	})
})

describe('viewContents', () => {
	const graph = treeGraph(VAULT)
	const entry = (itemId: string, tags: string[], children: string[] = []) => ({ itemId, parent: '', children, tags })
	const work = (itemId: string, parent: string) => ({ itemId, parent, children: [], tags: [] })
	const ITEMS = {
		'a/homer': entry('a/homer', ['adler/epic'], ['a/homer/iliad', 'a/homer/odyssey']),
		'a/homer/iliad': work('a/homer/iliad', 'a/homer'),
		'a/homer/odyssey': work('a/homer/odyssey', 'a/homer'),
		'a/virgil': entry('a/virgil', ['adler/epic']),
		'a/plato': entry('a/plato', ['adler/root']),
		'x/elsewhere': entry('x/elsewhere', ['nowhere']),
	}
	const view = (mode: string) => viewContents(graph, ITEMS, { treeId: 'adler', root: '', mode })

	it('shows skill nodes only in the overview', () => {
		const v = view('overview')
		expect([...v.skills].sort()).toEqual(['adler/epic', 'adler/method', 'adler/root'])
		expect(v.items.size).toBe(0)
		expect(v.context).toBe('overview')
	})

	it('shows every entry tagged to the tree, with its works, in all', () => {
		const v = view('all')
		expect([...v.items.keys()].sort()).toEqual(['a/homer', 'a/homer/iliad', 'a/homer/odyssey', 'a/plato', 'a/virgil'])
		expect(v.items.get('a/homer')).toEqual({ parent: 'adler/epic', variant: 'entry' })
		expect(v.items.get('a/homer/iliad')).toEqual({ parent: 'a/homer', variant: 'work' })
		expect(v.tooMany).toBe(0)
	})

	it('takes an entry from inside an item that only groups it, and leaves the group out', () => {
		const items = {
			...ITEMS,
			'a/poets': { itemId: 'a/poets', parent: '', children: ['a/poets/dante'], tags: [] },
			'a/poets/dante': { itemId: 'a/poets/dante', parent: 'a/poets', children: ['a/poets/dante/inferno'], tags: ['adler/epic'] },
			// A work with a tag of its own stays a work of its entry.
			'a/poets/dante/inferno': { itemId: 'a/poets/dante/inferno', parent: 'a/poets/dante', children: [], tags: ['adler/root'] },
		}
		const v = viewContents(graph, items, { treeId: 'adler', root: '', mode: 'all' })
		expect(v.items.has('a/poets')).toBe(false)
		expect(v.items.get('a/poets/dante')).toEqual({ parent: 'adler/epic', variant: 'entry' })
		expect(v.items.get('a/poets/dante/inferno')).toEqual({ parent: 'a/poets/dante', variant: 'work' })
	})

	it('shows only the skill nodes of a tree with more entries and works than a board can draw', () => {
		const many = (n: number) => {
			const works = Array.from({ length: n - 1 }, (_, i) => `big/${i}`)
			return Object.fromEntries([['big', entry('big', ['adler/epic'], works)], ...works.map((id) => [id, work(id, 'big')])])
		}
		const at = viewContents(graph, many(MAX_SHOWN_ITEMS), { treeId: 'adler', root: '', mode: 'all' })
		expect([at.context, at.items.size, at.tooMany]).toEqual(['all', MAX_SHOWN_ITEMS, 0])
		const over = viewContents(graph, many(MAX_SHOWN_ITEMS + 1), { treeId: 'adler', root: '', mode: 'all' })
		expect([over.context, over.items.size, over.tooMany]).toEqual(['overview', 0, MAX_SHOWN_ITEMS + 1])
		expect([...over.skills].sort()).toEqual(['adler/epic', 'adler/method', 'adler/root'])
	})
})
