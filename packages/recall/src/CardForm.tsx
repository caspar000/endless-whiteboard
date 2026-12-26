import { Select } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { useState } from 'react'
import { sourceChoices } from './sources'
import { newCard, recallCards, type Card } from './store'

const KEPT = 'kept'

/** A card to write or change. */
export function CardForm({ nodeId, card, start, onDone, onCancel }: { nodeId: string; card?: Card; /** What to begin with, for one made from an answer of the agent's. */ start?: Partial<Card>; onDone: (card: Card) => void; onCancel?: () => void }) {
	const had = card ?? start
	const choices = useValue('lifeboard:recall-sources', () => sourceChoices(nodeId), [nodeId])
	const [q, setQ] = useState(had?.q ?? '')
	const [ideas, setIdeas] = useState((had?.ideas ?? []).join('\n'))
	const first = had?.from || had?.link ? KEPT : card ? '' : (choices.find((c) => c.key.startsWith('p:'))?.key ?? '')
	const [source, setSource] = useState(first)
	const [page, setPage] = useState(String(choices.find((c) => c.key === first)?.page || ''))
	const [problem, setProblem] = useState('')
	const choice = choices.find((c) => c.key === source)

	const save = () => {
		const list = ideas.split('\n').map((i) => i.replace(/^\s*[-*•]\s+/, '').trim()).filter(Boolean)
		if (!q.trim()) return setProblem('Write the question first.')
		if (!list.length) return setProblem('Write at least one idea to check your answer against.')
		const from = source === KEPT ? { from: had?.from ?? '', link: had?.link ?? '' } : (choice?.at(Math.max(0, Math.round(Number(page) || 0))) ?? { from: '', link: '' })
		const next = { ...(card ?? newCard({ nodeId, q: '', ideas: [] })), q: q.trim(), ideas: list, ...from, by: 'you' as const }
		recallCards.put(next)
		onDone(next)
	}

	return (
		<form
			className="lb-prac-form"
			onSubmit={(e) => {
				e.preventDefault()
				save()
			}}
		>
			<label>
				Question
				<textarea rows={2} autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
			</label>
			<label>
				Ideas a good answer covers, one on each line
				<textarea rows={5} value={ideas} onChange={(e) => setIdeas(e.target.value)} />
			</label>
			<div className={choice && choice.page !== null ? 'lb-prac-form__two lb-recall-from' : undefined}>
				<label>
					Where it is from
					<Select
						value={source}
						onChange={(value) => {
							setSource(value)
							setPage(String(choices.find((c) => c.key === value)?.page || ''))
						}}
					>
						<option value="">Nowhere in particular</option>
						{first === KEPT && <option value={KEPT}>{had?.from || had?.link}</option>}
						{choices.map((c) => (
							<option key={c.key} value={c.key}>
								{c.label}
							</option>
						))}
					</Select>
				</label>
				{choice && choice.page !== null && (
					<label>
						Page
						<input type="number" min={1} inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
					</label>
				)}
			</div>
			{problem && (
				<p className="lb-prac-problem" role="alert">
					{problem}
				</p>
			)}
			<div className="lb-prac-actions">
				<button type="submit" className="lb-btn lb-btn--primary">
					Save card
				</button>
				{onCancel && (
					<button type="button" className="lb-btn lb-btn--ghost" onClick={onCancel}>
						Cancel
					</button>
				)}
			</div>
		</form>
	)
}
