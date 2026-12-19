import { usePhone } from '@lifeboard/node-kit'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { JournalTarget } from './route'
import { useTurn, type Direction } from './turn'

/** A traveler's notebook page, 110 × 210 mm, in CSS pixels at 96 to the inch. */
export const PAGE = { w: 416, h: 794 }
/** The cover round the pages, the bookmarks over it and the ribbon's end under it. */
const COVER = 9
const MARKS = 38
const TAIL = 30
/** A notebook is never drawn larger than this, nor too small to read. */
const SCALE = { min: 0.3, max: 1.35 }

/** The notebook's bookmarks, in its order. */
export const BOOKMARKS = [
	{ id: 'quests', label: 'Quests', to: { page: 'quests' } },
	{ id: 'day', label: 'Day', to: {} },
	{ id: 'week', label: 'Week', to: { page: 'week' } },
	{ id: 'month', label: 'Month', to: { page: 'month' } },
	{ id: 'life', label: 'Life', to: { page: 'life' } },
] as const satisfies readonly { id: string; label: string; to: JournalTarget }[]
export type BookmarkId = (typeof BOOKMARKS)[number]['id']

export interface BookProps {
	/** The bookmark this part of the notebook is at. */
	at: BookmarkId
	onGo: (to: JournalTarget) => void
	/** How many pages this sheet has, always an even number, and the one in view, from 0. */
	pages: number
	page: number
	/** Shows another page of this sheet. */
	onPage: (page: number) => void
	/** Goes past this sheet's last page, or before its first; left out where there is nothing there. */
	onPast?: (direction: Direction) => void
	canPast?: (direction: Direction) => boolean
	/** The number at a page's foot. */
	numberOf?: (page: number) => ReactNode
	/** A ribbon out of the bottom of the notebook, which goes somewhere: the tracked quest. */
	ribbon?: { label: string; go: () => void }
	children: (page: number) => ReactNode
}

/** The page in view, and the one beside it on a spread. */
export function pagesInView(page: number, pages: number, single: boolean): number[] {
	const at = Math.max(0, Math.min(pages - 1, page))
	return single ? [at] : [at - (at % 2), at - (at % 2) + 1]
}

/** Whether a key pressed here is being typed into something. */
export const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * The notebook, open: two facing pages in a leather cover with cloth bookmarks along its top, or one page
 * on a phone. It keeps a page's size on paper and is scaled to the room it has.
 */
export function Book({ at, onGo, pages, page, onPage, onPast, canPast = () => !!onPast, numberOf = (p) => p + 1, ribbon, children }: BookProps) {
	const single = usePhone()
	const { spread, turn } = useTurn()
	const frame = useRef<HTMLDivElement>(null)
	const [scale, setScale] = useState(1)
	const shown = pagesInView(page, pages, single)
	const natural = { w: shown.length * PAGE.w + COVER * 2, h: MARKS + PAGE.h + COVER * 2 + TAIL }

	useLayoutEffect(() => {
		const el = frame.current
		if (!el) return
		const fit = () => {
			const { width, height } = el.getBoundingClientRect()
			// A phone's page is as wide as the screen, which scrolls; elsewhere the whole spread is in view.
			const room = single ? width / natural.w : Math.min(width / natural.w, height / natural.h)
			setScale(Math.max(SCALE.min, Math.min(SCALE.max, room)))
		}
		fit()
		const observer = new ResizeObserver(fit)
		observer.observe(el)
		return () => observer.disconnect()
	}, [single, natural.w, natural.h])

	const reaches = (direction: Direction) => (direction > 0 ? shown.at(-1)! < pages - 1 : shown[0]! > 0)
	const can = (direction: Direction) => reaches(direction) || canPast(direction)
	const go = (direction: Direction) => {
		if (reaches(direction)) turn(direction, () => onPage(direction > 0 ? shown.at(-1)! + 1 : shown[0]! - 1))
		else if (canPast(direction)) onPast?.(direction)
	}

	// The arrow keys turn the page, unless something else is using them.
	const step = useRef(go)
	step.current = (direction) => can(direction) && go(direction)
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
			if (typing(e.target) || (e.target instanceof HTMLElement && e.target.closest('[role="tablist"], [role="dialog"]'))) return
			step.current(e.key === 'ArrowRight' ? 1 : -1)
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [])

	const corner = (direction: Direction) =>
		can(direction) && (
			<button type="button" className="lb-nb__corner" data-side={direction > 0 ? 'right' : 'left'} aria-label={direction > 0 ? 'Next page' : 'Previous page'} title={direction > 0 ? 'Turn the page' : 'Turn back'} onClick={() => go(direction)}>
				{direction > 0 ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
			</button>
		)

	return (
		<div className="lb-nb__frame" ref={frame}>
			<div className="lb-nb__sizer" style={{ width: natural.w * scale, height: natural.h * scale }}>
				<div className="lb-nb" data-single={single || undefined} style={{ width: natural.w, height: natural.h, transform: `scale(${scale})`, '--page-w': `${PAGE.w}px`, '--page-h': `${PAGE.h}px` } as CSSProperties}>
					<nav className="lb-nb__marks" aria-label="Journal">
						{BOOKMARKS.map((mark) => (
							<button key={mark.id} type="button" className="lb-nb__mark" data-mark={mark.id} aria-current={mark.id === at ? 'page' : undefined} onClick={() => onGo(mark.to)}>
								{mark.label}
							</button>
						))}
					</nav>
					<div className="lb-nb__cover">
						<div className="lb-nb__spread" ref={spread}>
							{shown.map((p) => (
								<article key={p} className="lb-nb__page" data-side={p % 2 ? 'right' : 'left'} data-page={p} aria-label={`Page ${p + 1} of ${pages}`}>
									{children(p)}
									<span className="lb-nb__number">{numberOf(p)}</span>
								</article>
							))}
						</div>
						{corner(-1)}
						{corner(1)}
						{ribbon && (
							<button type="button" className="lb-nb__ribbon" onClick={ribbon.go}>
								<span>{ribbon.label}</span>
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	)
}
