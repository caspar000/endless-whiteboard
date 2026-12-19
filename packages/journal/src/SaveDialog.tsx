import { useEffect, useRef } from 'react'
import { WEEKDAYS, monthName, shortDay, weekNumber, weekday, withLayoutFrom, withPageLayout, type Day, type PageKind } from './model'
import { updateSetup, type LayoutDraft } from './store'

/** What a page is called where its changes are saved: `Monday Nov 30`, `Week 49`, `December 2026`. */
const pageName = (kind: PageKind, day: Day) => (kind === 'daily' ? `${WEEKDAYS[weekday(day)]} ${shortDay(day)}` : kind === 'review' ? `Week ${weekNumber(day)}` : monthName(day))

/**
 * Where a page's changes go, asked as a calendar asks about a repeating event: this page alone, or this
 * page and every one after it. Earlier pages are never changed.
 */
export function SaveDialog({ kind, day, stray, onAnswer, onCancel }: { kind: PageKind; day: Day; stray: boolean; onAnswer: (change: ((d: LayoutDraft) => void) | null) => void; onCancel: () => void }) {
	const first = useRef<HTMLButtonElement>(null)
	useEffect(() => first.current?.focus(), [])
	const name = pageName(kind, day)
	// A day has a page; a week and a month have a review.
	const page = kind === 'daily' ? 'page' : 'review'
	return (
		<div
			className="lb-daily-modal"
			onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
			onKeyDown={(e) => {
				if (e.key === 'Escape') onCancel()
			}}
		>
			<div className="lb-daily-modal__card" role="dialog" aria-modal="true" aria-labelledby="lb-daily-save-title">
				<h2 id="lb-daily-save-title">
					Save the changes to {name}’s {page}
				</h2>
				<p className="lb-daily-faint">{kind === 'daily' ? 'Pages' : 'Reviews'} before it stay as they are.</p>
				<div className="lb-daily-modal__choices">
					<button ref={first} type="button" className="lb-daily-modal__choice" onClick={() => onAnswer((d) => updateSetup((s) => withPageLayout(s, d.day, d.widgets, d.kind)))}>
						<strong>Only this {page}</strong>
						<span className="lb-daily-faint">
							{name} alone. The {page}s after it keep the layout they have.
						</span>
					</button>
					<button type="button" className="lb-daily-modal__choice" onClick={() => onAnswer((d) => updateSetup((s) => withLayoutFrom(s, d.day, d.base, d.widgets, d.kind)))}>
						<strong>This and all future {page}s</strong>
						<span className="lb-daily-faint">
							{name} and every {page} after it, including ones changed on their own.
						</span>
					</button>
				</div>
				<div className="lb-daily-modal__foot">
					<button type="button" className="lb-daily-linkbtn lb-daily-linkbtn--danger" onClick={() => onAnswer(null)}>
						Discard changes
					</button>
					<button type="button" className="lb-daily-btn" onClick={onCancel}>
						{stray ? `Back to ${name}` : 'Keep editing'}
					</button>
				</div>
			</div>
		</div>
	)
}
