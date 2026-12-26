import { citeLink } from '@lifeboard/library'
import { createShapeId, type Editor, type TLShape, type TLShapeId } from '@lifeboard/canvas'

/**
 * A slide deck is a board of frames, one to a slide, read in rows (docs/learning-plan.md). Everything on a
 * slide is an ordinary shape, so it is edited like any board; the app's present mode shows them in turn.
 */
export interface Slide {
	title: string
	/** Plain text under the title. `**bold**` is the only marking. */
	text: string
	points: string[]
	/** Where it is from, in words and as a link. Both empty for one no source backs. */
	from: string
	link: string
}

export const SLIDE = { w: 960, h: 540 }
const GAP = 80
const PER_ROW = 4
const MARGIN = 60
const FOOT = 56
/** The sizes a slide's text is tried at, the first that fits. */
const SCALES = [1.4, 1.2, 1, 0.85, 0.7]

/** What a slide's frame remembers besides its name. */
const SLIDE_META = 'lifeboard.slide'
export const slideMeta = (shape: Pick<TLShape, 'type' | 'meta'>): { from: string; link: string } | null => {
	if (shape.type !== 'frame') return null
	const meta = shape.meta[SLIDE_META] as { from?: unknown; link?: unknown } | undefined
	return meta ? { from: String(meta.from ?? ''), link: String(meta.link ?? '') } : null
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** The slides in some JSON, or what is wrong with it. */
export function parseSlides(json: string): Slide[] | string {
	let raw: unknown
	try {
		raw = JSON.parse(json)
	} catch (error) {
		return `slides isn't JSON: ${error instanceof Error ? error.message : String(error)}`
	}
	if (!Array.isArray(raw) || !raw.length) return 'slides must be a list with at least one slide.'
	const problems: string[] = []
	const slides = raw.map((r: unknown, i): Slide => {
		const s = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
		const title = str(s.title)
		if (!title) problems.push(`Slide ${i + 1} has no title.`)
		const cited = str(s.link) ? citeLink(str(s.link)) : null
		if (str(s.link) && !cited) problems.push(`Slide ${i + 1}: "${str(s.link)}" opens nothing. Use a link that library.read gave you.`)
		return { title, text: str(s.text), points: Array.isArray(s.points) ? s.points.map(str).filter(Boolean) : [], from: str(s.from) || (cited?.from ?? ''), link: cited?.link ?? '' }
	})
	return problems.length ? problems.join(' ') : slides
}

type Rich = { type: string; text?: string; marks?: { type: string }[]; content?: Rich[] }

function paragraph(line: string): Rich {
	const content = line
		.split(/(\*\*[^*]+\*\*)/)
		.filter(Boolean)
		.map((part): Rich => (/^\*\*[^*]+\*\*$/.test(part) ? { type: 'text', text: part.slice(2, -2), marks: [{ type: 'bold' }] } : { type: 'text', text: part }))
	return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

/** A slide's words as the canvas keeps them: its paragraphs, then its points as a list. */
export function richBody(text: string, points: readonly string[] = []): Rich {
	const content = text ? text.split('\n').map(paragraph) : []
	if (points.length) content.push({ type: 'bulletList', content: points.map((p) => ({ type: 'listItem', content: [paragraph(p)] })) })
	return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

const slideFrames = (editor: Editor): TLShape[] => editor.getCurrentPageShapes().filter((s) => slideMeta(s))
export const hasSlides = (editor: Editor): boolean => editor.getCurrentPageShapes().some((s) => slideMeta(s))

/** Where the next slide goes: on the last row after the last one, or on a new row. */
function nextSpot(editor: Editor): { x: number; y: number } {
	const boxes = slideFrames(editor).flatMap((s) => editor.getShapePageBounds(s) ?? [])
	if (!boxes.length) {
		// Beside what is on the board already, never over it.
		const taken = editor.getCurrentPageBounds()
		return taken ? { x: taken.maxX + GAP * 2, y: taken.minY } : { x: 0, y: 0 }
	}
	const left = Math.min(...boxes.map((b) => b.x))
	const lastRow = boxes.filter((b) => b.y > Math.max(...boxes.map((o) => o.y)) - SLIDE.h / 2)
	const last = lastRow.reduce((a, b) => (b.x > a.x ? b : a))
	return lastRow.length < PER_ROW ? { x: last.maxX + GAP, y: last.y } : { x: left, y: Math.max(...lastRow.map((b) => b.maxY)) + GAP }
}

/** One frame with its words in it. `false` when they run off it however small. */
function drawSlide(editor: Editor, slide: Slide, at: { x: number; y: number }, byClaude: boolean): { id: TLShapeId; fits: boolean } {
	const id = createShapeId()
	const opening = !slide.points.length && slide.text.length < 140
	const foot = slide.from || (byClaude && !opening ? 'Added by the agent, from no source' : '')
	const width = SLIDE.w - MARGIN * 2
	const words = (richText: Rich, x: number, y: number, size: 's' | 'm' | 'l' | 'xl', color: 'black' | 'grey', scale = 1): TLShapeId => {
		const textId = createShapeId()
		editor.createShape({
			id: textId,
			type: 'text',
			parentId: id,
			x,
			y,
			props: { richText, size, color, font: 'sans', textAlign: 'start', autoSize: false, w: width / scale, scale },
		} as never)
		return textId
	}
	const heightOf = (shape: TLShapeId) => editor.getShapeGeometry(shape).bounds.h

	editor.createShape({
		id,
		type: 'frame',
		...at,
		props: { ...SLIDE, name: slide.title, color: 'grey' },
		meta: { [SLIDE_META]: { from: slide.from, link: slide.link } },
	} as never)
	const title = words(richBody(`**${slide.title.replaceAll('*', '')}**`), MARGIN, MARGIN - 12, opening ? 'xl' : 'l', 'black', opening ? 1.5 : 1.15)
	let fits = true
	let top = MARGIN - 12 + heightOf(title) + 24
	if (slide.text || slide.points.length) {
		const body = words(richBody(slide.text, slide.points), MARGIN, top, 'm', opening ? 'grey' : 'black')
		const room = SLIDE.h - FOOT - top
		for (const scale of SCALES) {
			editor.updateShape({ id: body, type: 'text', props: { scale, w: width / scale } } as never)
			fits = heightOf(body) <= room
			if (fits) break
		}
		if (opening) {
			// The first slide says one thing, in the middle of its height.
			const all = heightOf(title) + 20 + heightOf(body)
			top = (SLIDE.h - all) / 2
			editor.updateShapes([
				{ id: title, type: 'text', y: top },
				{ id: body, type: 'text', y: top + heightOf(title) + 20 },
			])
		}
	} else if (opening) editor.updateShape({ id: title, type: 'text', y: (SLIDE.h - heightOf(title)) / 2 })
	if (foot) words(richBody(foot), MARGIN, SLIDE.h - FOOT + 12, 's', 'grey', 0.85)
	return { id, fits }
}

/** Draws slides after those on the board, as one undo step. Returns the names of those too long for a slide. */
export function drawSlides(editor: Editor, slides: readonly Slide[], byClaude = false): { ids: TLShapeId[]; tooLong: string[] } {
	const ids: TLShapeId[] = []
	const tooLong: string[] = []
	editor.run(() => {
		editor.markHistoryStoppingPoint('add slides')
		for (const slide of slides) {
			const { id, fits } = drawSlide(editor, slide, nextSpot(editor), byClaude)
			ids.push(id)
			if (!fits) tooLong.push(slide.title)
		}
	})
	return { ids, tooLong }
}
