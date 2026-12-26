import { describe, expect, it } from 'vitest'
import { readArticle, sectionOf } from './article'
import { endOf, looksCited, parseCitation, sameName } from './citations'
import { playerUrl, readTime, readVideo, sayTime } from './video'

describe('citations', () => {
	it('reads the ways a syllabus writes them', () => {
		expect(parseCitation('The little-finger break (Card College 1, ch. 1, p. 28)')).toEqual({ what: 'The little-finger break', name: 'Card College 1', chapter: '1', from: 28, to: 28 })
		expect(parseCitation('Words for enthusiasts (Card College 3, p. 495)')).toMatchObject({ name: 'Card College 3', chapter: '', from: 495 })
		expect(parseCitation('Book: Cards as Weapons ch. 12, pp. 54–57')).toMatchObject({ what: '', name: 'Cards as Weapons', chapter: '12', from: 54, to: 57 })
		expect(parseCitation('Counterpoint (The Study of Counterpoint, chapter 3)')).toMatchObject({ name: 'The Study of Counterpoint', chapter: '3', from: 0 })
	})
	it('leaves other titles alone', () => {
		for (const title of ['Homer - Iliad', 'Ten tries (slowly)', 'Chopin: Nocturne op. 9', 'The Champ (1931)']) expect(parseCitation(title)).toBeNull()
		expect(looksCited('Page 28')).toBe(true)
		expect(parseCitation('Page 28')).toBeNull()
	})
	it('ends a citation where the next begins', () => {
		expect(endOf(28, [15, 28, 29, 31])).toBe(29)
		expect(endOf(31, [15, 31, 90])).toBe(43)
		expect(endOf(90, [15, 90])).toBe(93)
		expect(sameName('Card College, Vol. 1')).toBe(sameName('card college vol 1'))
		for (const title of ['Card College. Volume 1', 'Card College Vol.1', 'Card College 1']) expect(sameName(title)).toBe('card college 1')
		expect(sameName('The Volume 12 Songs of Volta')).toBe('the 12 songs of volta')
		expect(sameName('Volume and Tone')).toBe('volume and tone')
	})
})

describe('videos', () => {
	it('finds the video and its times', () => {
		expect(readVideo('https://www.youtube.com/watch?v=CxgKj8O8Ckc&t=1m30s')).toEqual({ host: 'youtube', id: 'CxgKj8O8Ckc', start: 90, end: 0 })
		expect(readVideo('https://youtu.be/CxgKj8O8Ckc?t=12')).toMatchObject({ id: 'CxgKj8O8Ckc', start: 12 })
		expect(readVideo('https://www.youtube.com/results?search_query=x')).toBeNull()
		expect(readVideo('https://vimeo.com/12345678')).toMatchObject({ host: 'vimeo', id: '12345678' })
		expect(playerUrl({ host: 'youtube', id: 'CxgKj8O8Ckc', start: 90, end: 120 })).toBe('https://www.youtube-nocookie.com/embed/CxgKj8O8Ckc?rel=0&start=90&end=120')
	})
	it('reads and says times', () => {
		expect(['90', '1:30', '1m30s', '1:01:30', '', 'x'].map(readTime)).toEqual([90, 90, 90, 3690, 0, null])
		expect([5, 90, 3690].map(sayTime)).toEqual(['0:05', '1:30', '1:01:30'])
	})
})

describe('articles', () => {
	const page = `<html><head><title>Site</title><meta property="og:title" content="On Breaks"><script>window.bad = 1</script></head><body>
		<nav><p>Home and other links that go on for a while here</p></nav>
		<main><h1>On Breaks</h1><p>A break is a small gap held by the tip of the little finger.</p><p><img src="/a.jpg" alt="A hand"></p>
		<h2>Holding it</h2><p>Hold it with <b>no pressure</b>, or the front edge will show the gap.</p><ul><li>Relax<ul><li>Then relax more</li></ul></li></ul>
		<h3>From the side</h3><p>The side is the hard one, so check it in a mirror first of all.</p><h2>Later</h2><p>Lose the break when you no longer need it at all.</p></main>
		<footer><p>Copyright and a long line of text about the company</p></footer></body></html>`
	it('keeps the words and leaves the page', () => {
		const { title, blocks } = readArticle(page, 'https://example.com/breaks')
		expect(title).toBe('On Breaks')
		expect(blocks.map((b) => b.text).join('|')).not.toMatch(/Home|Copyright|bad/)
		expect(blocks.slice(0, 5)).toEqual([
			{ kind: 'text', text: 'A break is a small gap held by the tip of the little finger.' },
			{ kind: 'picture', text: 'A hand', src: 'https://example.com/a.jpg' },
			{ kind: 'heading', text: 'Holding it', level: 2 },
			{ kind: 'text', text: 'Hold it with no pressure, or the front edge will show the gap.' },
			{ kind: 'item', text: 'Relax' },
		])
		const section = sectionOf(blocks, 'Holding it')!
		expect(blocks.slice(section.from, section.to).at(-1)!.text).toMatch(/^The side/)
	})
})
