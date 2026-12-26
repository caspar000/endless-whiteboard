/** A saved article: its words in order, without the page around them. */
export interface Block {
	kind: 'heading' | 'text' | 'item' | 'quote' | 'code' | 'picture'
	text: string
	/** 2 to 4, for a heading. */
	level?: number
	/** For a picture: where it was, and `asset:` once saved. */
	src?: string
}

export interface Article {
	title: string
	author: string
	blocks: Block[]
}

const JUNK = 'script, style, noscript, template, nav, aside, footer, form, button, svg, iframe, dialog, [hidden], [aria-hidden="true"], [role="navigation"], [role="complementary"], [role="banner"], .mw-editsection, .reference, .toc, #toc, .navbox, .infobox'
const words = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
const meta = (doc: Document, ...names: string[]): string => {
	for (const name of names) {
		const found = doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content')?.trim()
		if (found) return found
	}
	return ''
}

/** The element most of the page's prose is in: each paragraph speaks for its parent, and half as loud for the one above. */
function proseOf(doc: Document): Element {
	const score = new Map<Element, number>()
	for (const p of doc.querySelectorAll('p, pre, blockquote')) {
		const length = words(p).length
		const parent = p.parentElement
		if (length < 25 || !parent) continue
		score.set(parent, (score.get(parent) ?? 0) + length)
		const above = parent.parentElement
		if (above) score.set(above, (score.get(above) ?? 0) + length / 2)
	}
	const best = [...score].sort((a, b) => b[1] - a[1])[0]?.[0]
	return best?.closest('article, main, [role="main"]') ?? best ?? doc.body
}

/**
 * The article of a page, from its HTML. The page is parsed and never run: a parsed document loads nothing
 * and runs no script, and only its text is kept.
 */
export function readArticle(html: string, address: string): Article {
	const doc = new DOMParser().parseFromString(html, 'text/html')
	const title = meta(doc, 'og:title', 'twitter:title') || words(doc.querySelector('h1') ?? doc.createElement('i')) || doc.title.trim() || address
	const author = meta(doc, 'author', 'article:author', 'og:site_name')
	for (const el of doc.querySelectorAll(JUNK)) el.remove()

	const blocks: Block[] = []
	const push = (block: Block) => {
		if (block.text || block.src) blocks.push(block)
	}
	const walk = (el: Element) => {
		const tag = el.tagName.toLowerCase()
		if (/^h[1-6]$/.test(tag)) {
			const text = words(el)
			// The title is over the article already.
			if (text !== title || blocks.length) push({ kind: 'heading', text, level: Math.min(4, Math.max(2, Number(tag[1]))) })
		} else if (tag === 'p' || tag === 'figcaption' || tag === 'dt' || tag === 'dd') {
			for (const img of el.querySelectorAll('img')) walk(img)
			push({ kind: 'text', text: words(el) })
		} else if (tag === 'li') {
			const inner = [...el.children].filter((c) => /^(ul|ol)$/i.test(c.tagName))
			const own = el.cloneNode(true) as Element
			for (const list of own.querySelectorAll('ul, ol')) list.remove()
			push({ kind: 'item', text: words(own) })
			inner.forEach(walk)
		} else if (tag === 'blockquote') push({ kind: 'quote', text: words(el) })
		else if (tag === 'pre') push({ kind: 'code', text: (el.textContent ?? '').replace(/\s+$/, '') })
		else if (tag === 'tr') push({ kind: 'text', text: [...el.children].map(words).filter(Boolean).join(' · ') })
		else if (tag === 'img') {
			const src = el.getAttribute('data-src') ?? el.getAttribute('src') ?? ''
			try {
				const url = new URL(src, address)
				if (url.protocol === 'https:' && !/\.svg$/i.test(url.pathname)) push({ kind: 'picture', text: el.getAttribute('alt')?.trim() ?? '', src: url.href })
			} catch {
				// No address, no picture.
			}
		} else if (el.children.length && [...el.children].some((c) => !INLINE.test(c.tagName) || c.querySelector('p, h1, h2, h3, h4, li, pre, img'))) [...el.children].forEach(walk)
		else push({ kind: 'text', text: words(el) })
	}
	walk(proseOf(doc))
	return { title: title.slice(0, 300), author: author.slice(0, 200), blocks }
}
const INLINE = /^(a|abbr|b|br|cite|code|em|i|kbd|mark|q|s|small|span|strong|sub|sup|time|u|var|wbr)$/i

/** The blocks a heading is over: up to the next one as high. */
export function sectionOf(blocks: readonly Block[], heading: string): { from: number; to: number } | null {
	const from = blocks.findIndex((b) => b.kind === 'heading' && b.text === heading)
	if (from < 0) return null
	const level = blocks[from]!.level ?? 2
	const next = blocks.findIndex((b, i) => i > from && b.kind === 'heading' && (b.level ?? 2) <= level)
	return { from, to: next < 0 ? blocks.length : next }
}

export function readBlocks(raw: unknown): Block[] {
	const kinds: readonly Block['kind'][] = ['heading', 'text', 'item', 'quote', 'code', 'picture']
	return (Array.isArray(raw) ? raw : []).flatMap((b: Record<string, unknown> | null) => {
		const kind = kinds.find((k) => k === b?.kind)
		if (!b || !kind || typeof b.text !== 'string') return []
		return [{ kind, text: b.text, ...(typeof b.level === 'number' ? { level: b.level } : {}), ...(typeof b.src === 'string' ? { src: b.src } : {}) }]
	})
}
