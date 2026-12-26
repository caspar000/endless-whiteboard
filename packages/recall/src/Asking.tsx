import { useValue } from '@lifeboard/canvas'
import { useEffect, useRef, type ReactNode } from 'react'
import { AskClaude, CHECK_PROMPT, Question } from './parts'
import { answerTo, check } from './sheet'
import { GRADE_NAMES, GRADES, type Card, type Grade } from './store'

/** One flashcard: write the answer, check it, grade yourself. The same on the page and in a session. */
export function Asking({ card, onGrade, children }: { card: Card; onGrade: (grade: Grade) => void; /** Buttons beside Check. */ children?: ReactNode }) {
	const answer = useValue('lifeboard:recall-answer', () => answerTo(card.id), [card.id])
	const checked = !!answer.covered
	const grades = useRef<HTMLDivElement>(null)
	const grade = useRef(onGrade)
	grade.current = onGrade

	// The numbers grade while an answer is checked, wherever the focus went after the last button did.
	useEffect(() => {
		if (!checked) return
		grades.current?.focus({ preventScroll: true })
		const frame: HTMLElement | Document = grades.current?.closest<HTMLElement>('.lb-window') ?? document
		const onKey = (e: Event) => {
			const { key, metaKey, ctrlKey, altKey, target } = e as KeyboardEvent
			if (metaKey || ctrlKey || altKey || (target instanceof HTMLElement && target.closest('input, textarea, select'))) return
			// On the page, a window over it has the keys.
			if (frame === document && target instanceof HTMLElement && target.closest('.lb-window, .lb-agent-panel')) return
			const picked = GRADES[Number(key) - 1]
			if (!picked) return
			e.preventDefault()
			grade.current(picked)
		}
		frame.addEventListener('keydown', onKey)
		return () => frame.removeEventListener('keydown', onKey)
	}, [checked, card.id])

	return (
		<div className="lb-recall-asking">
			<h3>{card.q}</h3>
			<Question key={card.id} card={card} autoFocus onSubmit={() => check(card.id)} />
			{checked ? (
				<>
					<div className="lb-recall-grades" role="group" aria-label="Your grade" tabIndex={-1} ref={grades}>
						{GRADES.map((g, i) => (
							<button key={g} type="button" className="lb-btn lb-prac-big" onClick={() => onGrade(g)}>
								{GRADE_NAMES[g]} <kbd>{i + 1}</kbd>
							</button>
						))}
					</div>
					{!answer.claude && <AskClaude ask={() => CHECK_PROMPT}>Ask the agent to check</AskClaude>}
				</>
			) : (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={() => check(card.id)}>
						Check <kbd>⌘ ↵</kbd>
					</button>
					{children}
				</div>
			)}
		</div>
	)
}
