import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Images, Maximize, X } from 'lucide-react'
import { openAppLink } from '@lifeboard/node-kit'
import { useEditor, useValue, type Editor, type TLShapeId } from '@lifeboard/canvas'
import { closeQuickLook, getQuickLook, goToSlide, setPresentingFoot } from './quickLook'

/** The bar under the slide, and the row of pictures above it. */
const BAR = 56
const STRIP = 92
/** Room for the pictures without the slide giving up more than it can spare. */
const roomForStrip = () => window.innerWidth >= 900 && window.innerHeight >= 640

/**
 * Presenting a board: its frames one at a time, on a page of their own, over the app's bars.
 *
 * The slide is the frame itself, seen through a hole, as in Quick look, whose camera this uses. A click on
 * it goes on to the next one, so nothing on it can be moved by accident.
 */
export function PresentOverlay() {
	const editor = useEditor()
	const presenting = useValue('lifeboard:presenting', () => !!getQuickLook(editor)?.presenting, [editor])
	return presenting ? <Presenting editor={editor} /> : null
}

function Presenting({ editor }: { editor: Editor }) {
	const { ids, index } = useValue('lifeboard:presenting-at', () => getQuickLook(editor) ?? { ids: [], index: 0 }, [editor])
	const [strip, setStrip] = useState(roomForStrip)
	const foot = BAR + (strip ? STRIP : 0)
	const slide = useValue(
		'lifeboard:presenting-slide',
		() => {
			const shape = ids[index] && editor.getShape(ids[index])
			const bounds = shape && editor.getShapePageBounds(shape)
			if (!shape || !bounds) return null
			const min = editor.pageToViewport(bounds.point)
			const max = editor.pageToViewport({ x: bounds.maxX, y: bounds.maxY })
			// Slides made from sources say where they are from (packages/study-boards).
			const source = shape.meta['lifeboard.slide'] as { from?: string; link?: string } | undefined
			// Inside the frame's own line.
			return { x: min.x + 2, y: min.y + 2, w: max.x - min.x - 4, h: max.y - min.y - 4, from: source?.from ?? '', link: source?.link ?? '' }
		},
		[editor, ids, index]
	)
	const size = useValue('lifeboard:presenting-size', () => `${editor.getViewportScreenBounds().w}x${editor.getViewportScreenBounds().h}`, [editor])
	const wentFull = useRef(false)

	useEffect(() => {
		setPresentingFoot(editor, foot)
	}, [editor, foot])
	const gone = !slide
	useEffect(() => {
		if (gone) closeQuickLook(editor, { animate: false })
	}, [gone, editor])

	// The app's bars step aside (styles.css), and going anywhere else in the app ends it.
	useEffect(() => {
		document.body.dataset.presenting = ''
		const leave = () => closeQuickLook(editor, { animate: false })
		window.addEventListener('hashchange', leave)
		return () => {
			delete document.body.dataset.presenting
			window.removeEventListener('hashchange', leave)
			if (wentFull.current && document.fullscreenElement) void document.exitFullscreen()
		}
	}, [editor])

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return
			// A source opened over the slide has its own keys, and the palette its own.
			if (event.target instanceof Element && event.target.closest('input, textarea, .lb-window, [role="dialog"]')) return
			const at = getQuickLook(editor)?.index ?? 0
			const last = (getQuickLook(editor)?.ids.length ?? 1) - 1
			const to = { ArrowRight: at + 1, ArrowDown: at + 1, PageDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, PageUp: at - 1, Home: 0, End: last }[event.key]
			if (event.key === 'Escape') closeQuickLook(editor)
			else if (to === undefined) return
			else goToSlide(editor, to)
			event.preventDefault()
			event.stopPropagation()
		}
		window.addEventListener('keydown', onKeyDown, { capture: true })
		return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
	}, [editor])

	if (!slide) return null
	const stop = (e: React.SyntheticEvent) => e.stopPropagation()
	const { x, y, w, h } = slide
	return (
		<div className="lb-present" role="region" aria-label="Presentation" data-size={size} onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onWheel={stop}>
			<div className="lb-present__page" style={{ clipPath: `path(evenodd, "M0 0H100000V100000H0ZM${x} ${y}H${x + w}V${y + h}H${x}Z")` }} />
			<div
				className="lb-present__click"
				style={{ bottom: foot }}
				onClick={(e) => {
					// The left third goes back, as it does on a phone's stories.
					const box = e.currentTarget.getBoundingClientRect()
					goToSlide(editor, index + (e.clientX - box.left < box.width / 3 ? -1 : 1))
				}}
			/>
			<div className="lb-present__foot">
				{strip && <Strip editor={editor} ids={ids} index={index} />}
				<div className="lb-present__bar">
					<button type="button" aria-label="Previous slide" disabled={index === 0} onClick={() => goToSlide(editor, index - 1)}>
						<ChevronLeft size={20} aria-hidden="true" />
					</button>
					<span role="status">
						{index + 1} of {ids.length}
					</span>
					<button type="button" aria-label="Next slide" disabled={index === ids.length - 1} onClick={() => goToSlide(editor, index + 1)}>
						<ChevronRight size={20} aria-hidden="true" />
					</button>
					<span className="lb-present__from">
						{slide.link ? (
							<button type="button" onClick={() => openAppLink(slide.link)}>
								{slide.from}
							</button>
						) : (
							slide.from
						)}
					</span>
					<button type="button" aria-label="Show every slide" title="Show every slide" aria-pressed={strip} onClick={() => setStrip(!strip)}>
						<Images size={18} aria-hidden="true" />
					</button>
					{document.fullscreenEnabled && (
						<button
							type="button"
							aria-label="Full screen"
							title="Full screen"
							onClick={() => {
								if (document.fullscreenElement) return void document.exitFullscreen()
								wentFull.current = true
								void document.documentElement.requestFullscreen()
							}}
						>
							<Maximize size={17} aria-hidden="true" />
						</button>
					)}
					<button type="button" aria-label="Stop presenting" title="Stop presenting (Esc)" onClick={() => closeQuickLook(editor)}>
						<X size={19} aria-hidden="true" />
					</button>
				</div>
			</div>
		</div>
	)
}

/** Every slide, small. Drawn one after another once the slide is up, so opening waits for none of them. */
function Strip({ editor, ids, index }: { editor: Editor; ids: readonly TLShapeId[]; index: number }) {
	const [pictures, setPictures] = useState<ReadonlyMap<TLShapeId, string>>(new Map())
	const row = useRef<HTMLDivElement>(null)
	useEffect(() => {
		let over = false
		const urls: string[] = []
		void (async () => {
			for (const id of ids) {
				const bounds = editor.getShapePageBounds(id)
				if (over || !bounds) continue
				try {
					const { blob } = await editor.toImage([id], { format: 'webp', scale: 128 / bounds.w, padding: 0, background: true })
					if (over) return
					const url = URL.createObjectURL(blob)
					urls.push(url)
					setPictures((had) => new Map(had).set(id, url))
				} catch {
					// Its number stands in for it.
				}
			}
		})()
		return () => {
			over = true
			urls.forEach((url) => URL.revokeObjectURL(url))
		}
	}, [editor, ids])
	useEffect(() => {
		row.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
	}, [index])
	return (
		<div className="lb-present__strip" ref={row}>
			{ids.map((id, i) => {
				const frame = editor.getShape(id)
				const name = (frame?.props as { name?: string } | undefined)?.name || `Slide ${i + 1}`
				return (
					<button key={id} type="button" aria-label={`Slide ${i + 1}, ${name}`} aria-current={i === index ? 'true' : undefined} title={name} onClick={() => goToSlide(editor, i)}>
						{pictures.has(id) ? <img src={pictures.get(id)} alt="" /> : i + 1}
					</button>
				)
			})}
		</div>
	)
}
