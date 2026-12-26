import { useValue } from '@lifeboard/canvas'
import { agentAsker, openAppLink } from '@lifeboard/node-kit'
import { nodeName } from '@lifeboard/practice'
import { Check, Minus, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { answerTo, flip, writeAnswer } from './sheet'
import { GRADE_NAMES, type Card } from './store'

/** The small parts Recall's page, windows and steps share. */

/** Where a card's answer is, as a link that opens it over whatever is on screen. */
export function CardSource({ card }: { card: Card }) {
	if (!card.link) return card.from ? <span className="lb-prac-dim">{card.from}</span> : card.by === 'claude' ? <span className="lb-prac-made">Not from a source</span> : null
	const inside = card.link.startsWith('#/')
	return (
		<a
			className="lb-prac-link"
			href={card.link}
			{...(inside ? {} : { target: '_blank', rel: 'noreferrer' })}
			onClick={(e) => {
				if (inside && !e.metaKey && !e.ctrlKey && openAppLink(card.link)) e.preventDefault()
			}}
		>
			{card.from || 'Its source'}
		</a>
	)
}

/** A button that asks Claude, there only while Claude is connected. */
export function AskClaude({ children, ask }: { children: ReactNode; ask: () => string }) {
	const send = useValue('lifeboard:recall-asker', agentAsker, [])
	if (!send) return null
	return (
		<button type="button" className="lb-btn lb-btn--icon" onClick={() => send(ask())}>
			<Sparkles size={14} aria-hidden="true" /> {children}
		</button>
	)
}

export const draftPrompt = (nodeId: string): string => `Write flashcards for the skill "${nodeName(nodeId)}". Read the pages that teach it first, and link each card to its page.`
export const CHECK_PROMPT = 'Check the answers I have on screen against the ideas of their flashcards.'

/** One question: the answer being written, then what of it was covered, idea by idea. */
export function Question({ card, autoFocus, onSubmit }: { card: Card; autoFocus?: boolean; /** ⌘↵ in the answer. */ onSubmit: () => void }) {
	const answer = useValue('lifeboard:recall-answer', () => answerTo(card.id), [card.id])
	if (!answer.covered) {
		return (
			<textarea
				className="lb-recall-answer"
				rows={4}
				autoFocus={autoFocus}
				aria-label={`Your answer to: ${card.q}`}
				placeholder="Your answer"
				value={answer.text}
				onChange={(e) => writeAnswer(card.id, e.target.value)}
				onKeyDown={(e) => {
					if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
					e.preventDefault()
					onSubmit()
				}}
			/>
		)
	}
	return (
		<div className="lb-recall-checked">
			<div className="lb-recall-mine">
				<span className="lb-prac-label">Your answer</span>
				<p>{answer.text.trim() || 'Nothing written'}</p>
			</div>
			<ul className="lb-recall-ideas">
				{card.ideas.map((idea, i) => {
					const covered = !!answer.covered![i]
					return (
						<li key={i}>
							<button type="button" aria-pressed={covered} title={`Change to ${covered ? 'missed' : 'covered'}`} onClick={() => flip(card.id, i)}>
								<i>{covered ? <Check size={15} aria-hidden="true" /> : <Minus size={15} aria-hidden="true" />}</i>
								{covered ? 'Covered' : 'Missed'}
							</button>
							<div>
								<p>{idea}</p>
								{!answer.claude && !!answer.hit[i]?.length && <small className="lb-prac-dim">Matched on {answer.hit[i].join(', ')}</small>}
							</div>
						</li>
					)
				})}
			</ul>
			{answer.claude && (
				<p className="lb-recall-claude" role="status">
					<b>The agent{answer.claude.grade ? ` would say ${GRADE_NAMES[answer.claude.grade].toLowerCase()}` : ' checked it'}.</b> {answer.claude.note}
				</p>
			)}
			<CardSource card={card} />
		</div>
	)
}
