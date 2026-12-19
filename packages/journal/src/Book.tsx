import { usePhone } from '@lifeboard/node-kit'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { JournalTarget } from './route'
import { IndexTabs, type PageIndex } from './tabs'
import { useTurn, type Direction } from './turn'

/** A traveler's notebook page, 110 × 210 mm, in CSS pixels at 96 to the inch. */
export const PAGE = { w: 416, h: 794 }
/** Between the two pages, as the PDF reader lays a spread. */
const GAP = 12
/** The room beside the pages for what they are of and the sections' tabs, and for the index. */
const SIDES = 220 + 140
/** The least width with the tabs on the pages' edges. Narrower than this, they are rows over the pages. */
const WIDE = 980
/** A notebook is never drawn larger than this, nor too small to read. */
const SCALE = { min: 0.3, max: 1.35 }

/** The notebook's sections, in its order: the tabs on its left edge. */
export const SECTIONS = [
	{ id: 'quests', label: 'Quests', to: { page: 'quests' } },
	{ id: 'day', label: 'Day', to: {} },
	{ id: 'week', label: 'Week', to: { page: 'week' } },
	{ id: 'month', label: 'Month', to: { page: 'month' } },
	{ id: 'life', label: 'Life', to: { page: 'life' } },
] as const satisfies readonly { id: string; label: string; to: JournalTarget }[]
export type SectionId = (typeof SECTIONS)[number]['id']

export interface BookProps {
	/** The section this part of the notebook is in. */
	at: SectionId
	/** What the pages are of, and what can be done with them: beside the pages, or over them in a narrow window. */
	head: ReactNode
	/** The pages next to this one, as tabs on the right edge. */
	index?: PageIndex
	/** The layout is being edited: the pages are alone between the Library and the Inspector. */
	editing?: boolean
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
 * The notebook, open: two loose pages side by side, with index tabs on their outer edges, or one page on
 * a phone. The pages are scaled to the room they have, and nothing beside or over them takes more of it in
 * one section than in another, so the notebook keeps its size from page to page.
 */
export function Book({ at, onGo, pages, page, onPage, onPast, canPast = () => !!onPast, numberOf = (p) => p + 1, head, index, editing = false, children }: BookProps) {
	const single = usePhone()
	const { spread, turn } = useTurn()
	const frame = useRef<HTMLDivElement>(null)
	const room = useRef<HTMLDivElement>(null)
	const [scale, setScale] = useState(1)
	const [wide, setWide] = useState(true)
	const shown = pagesInView(page, pages, single)
	const natural = { w: shown.length * PAGE.w + (shown.length - 1) * GAP, h: PAGE.h }

	useLayoutEffect(() => {
		const outer = frame.current
		const inner = room.current
		if (!outer || !inner) return
		const fit = () => {
			const all = outer.getBoundingClientRect()
			const beside = !single && !editing && all.width >= WIDE
			setWide(beside)
			const { width, height } = beside ? { width: all.width - SIDES, height: all.height } : inner.getBoundingClientRect()
			// A phone's page is as wide as the screen, which scrolls; elsewhere the whole spread is in view.
			const fits = single ? width / natural.w : Math.min(width / natural.w, height / natural.h)
			setScale(Math.max(SCALE.min, Math.min(SCALE.max, fits)))
		}
		fit()
		const observer = new ResizeObserver(fit)
		observer.observe(outer)
		observer.observe(inner)
		return () => observer.disconnect()
	}, [single, editing, wide, natural.w, natural.h])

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
		<div className="lb-nb__frame" data-wide={(wide && !single && !editing) || undefined} data-editing={editing || undefined} ref={frame}>
			{!editing && (
				<>
					<div className="lb-nb__side">
						{head}
						<nav className="lb-nb__marks" aria-label="Journal">
							{SECTIONS.map((section) => (
								<button key={section.id} type="button" className="lb-nb__mark" aria-current={section.id === at ? 'page' : undefined} onClick={() => onGo(section.to)}>
									{section.label}
								</button>
							))}
						</nav>
					</div>
					{/* Laid out afresh as it goes from a column to a row, with the current tab scrolled to. */}
					<IndexTabs key={String(wide)} index={index} onGo={onGo} />
				</>
			)}
			<div className="lb-nb__room" ref={room}>
				<div className="lb-nb__sizer" style={{ width: natural.w * scale, height: natural.h * scale }}>
					<div className="lb-nb" style={{ width: natural.w, height: natural.h, transform: `scale(${scale})`, '--page-w': `${PAGE.w}px`, '--page-h': `${PAGE.h}px`, '--page-gap': `${GAP}px` } as CSSProperties}>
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
					</div>
				</div>
			</div>
		</div>
	)
}
