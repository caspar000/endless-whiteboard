import { librarySources } from '@lifeboard/library'
import { replaceTreeDefs } from '@lifeboard/skill-tree'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseTopics } from './operations'
import { parseSlides, richBody } from './slides'
import { placeTopics, shareSides, spanOf, type TopicBox } from './topics/layout'

beforeEach(() => {
	librarySources.replace({ loomis: { id: 'loomis', kind: 'book', title: 'Fun with a Pencil', fileSrc: 'asset:x', format: 'pdf', at: 1 } } as never)
	replaceTreeDefs({ draw: { treeId: 'draw', name: 'Drawing', nodes: [{ nodeId: 'draw/box', name: 'Boxes', kind: 'skill', icon: '', sector: '', ring: '', requires: '' }] } })
})

describe('slides', () => {
	it('say where they are from, and refuse a link that opens nothing', () => {
		expect(parseSlides('[{"title":"Balls","points":["Round"," "],"link":"#/library/read/loomis/12"},{"title":"Mine"}]')).toEqual([
			{ title: 'Balls', text: '', points: ['Round'], from: 'Fun with a Pencil, p. 12', link: '#/library/read/loomis/12' },
			{ title: 'Mine', text: '', points: [], from: '', link: '' },
		])
		expect(parseSlides('[{"points":["x"]},{"title":"B","link":"#/library/read/gone/1"}]')).toMatch(/Slide 1 has no title\. Slide 2: .* opens nothing/)
		expect(parseSlides('[]')).toMatch('at least one')
		expect(parseSlides('{')).toMatch("isn't JSON")
	})

	it('keep their words as the canvas does, bold included', () => {
		expect(richBody('Draw **round** first', ['One'])).toEqual({
			type: 'doc',
			content: [
				{ type: 'paragraph', content: [{ type: 'text', text: 'Draw ' }, { type: 'text', text: 'round', marks: [{ type: 'bold' }] }, { type: 'text', text: ' first' }] },
				{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One' }] }] }] },
			],
		})
		// An empty text node is not one the canvas takes.
		expect(richBody('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
	})
})

describe('the topics of a mind map', () => {
	it('mark what no source backs, except a heading and a skill', () => {
		const topics = parseTopics('[{"text":"Solids","children":[{"text":"Eight corners"},{"text":"Boxes","skill":"boxes"},{"text":"A ball","link":"#/library/read/loomis/12"}]}]', true)
		expect(topics).toMatchObject([{ made: false, children: [{ made: true }, { made: false, nodeId: 'draw/box' }, { made: false, from: 'Fun with a Pencil, p. 12' }] }])
		expect(parseTopics('["Just words"]', false)).toMatchObject([{ text: 'Just words', made: false }])
		expect(parseTopics('[{"text":"A","skill":"Juggling"},{"children":[]}]', true)).toMatch(/no skill is called "Juggling".*has no text/)
	})

	it('stand either side of the middle, none over another', () => {
		const leaf = (id: string, h = 30): TopicBox => ({ id, w: 100, h, children: [] })
		const branches = [{ ...leaf('a'), children: [leaf('a1'), leaf('a2', 90)] }, leaf('b'), leaf('c'), leaf('d')]
		const root: TopicBox = { id: 'root', w: 200, h: 120, children: branches }
		const sides = shareSides(branches)
		expect([sides.right.map((t) => t.id), sides.left.map((t) => t.id)]).toEqual([['a'], ['b', 'c', 'd']])
		const places = placeTopics(root, sides, { x: 0, y: 0 })
		expect(places.get('root')).toMatchObject({ x: -100, y: -60, level: 0 })
		expect(places.get('a2')!.x).toBeGreaterThan(places.get('a')!.x + 100)
		expect(places.get('b')!.x + 100).toBeLessThan(-100)
		expect(places.get('a1')!.y + 30).toBeLessThan(places.get('a2')!.y)
		// A branch stands level with the middle of what grows from it.
		expect(places.get('a')!.y + 15).toBe(places.get('a1')!.y + spanOf(branches[0]!, 1) / 2)
		expect(shareSides([leaf('only')]).right).toHaveLength(1)
	})
})
