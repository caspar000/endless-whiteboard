import { useState } from 'react'
import { Asking } from './Asking'
import { wentWell } from './run'
import { forget } from './sheet'
import { byFaded, cardsOf, graded, recallCards, type Grade } from './store'
import '@lifeboard/practice/practice.css'
import './recall.css'

/** Cards in one step of a session, which has other skills waiting. */
const MOST = 5

/** The step of a session that goes over a theory skill: its most faded cards, one after another. */
export default function SessionCards({ nodeId, onDone }: { nodeId: string; onDone: (how: 'fine' | 'shaky') => void }) {
	const [ids] = useState(() => {
		const picked = byFaded(cardsOf(nodeId)).slice(0, MOST).map((c) => c.id)
		forget(...picked)
		return picked
	})
	const [grades, setGrades] = useState<Grade[]>([])
	const card = recallCards.one(ids[grades.length] ?? '')
	if (!card) return null
	return (
		<Asking
			card={card}
			onGrade={(grade) => {
				recallCards.put(graded(card, grade))
				forget(card.id)
				const all = [...grades, grade]
				setGrades(all)
				if (all.length === ids.length) onDone(wentWell(all) ? 'fine' : 'shaky')
			}}
		/>
	)
}
