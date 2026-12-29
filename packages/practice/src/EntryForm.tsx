import { Select } from '@lifeboard/node-kit'
import { RANKS } from '@lifeboard/skill-tree'
import { useState } from 'react'
import { dayOf } from './days'
import { blankDraft, draftOf, keepDraft, problemWith, type EntryDraft } from './entryDraft'
import { exercisesOf } from './exercises'
import { GRADE_NAMES, GRADES, sayTries, type LogEntry, type LogItem } from './rules'
import { SkillMark, SkillPicker, StoodSelect, Choice, Remove } from './parts'
import { nodeName, skillInfo } from './skills'
import { settings } from './store'

/** The fields of an entry: the skills in it with how each went, and a note. */
export function EntryFields({ draft, onChange, withTime = true }: { draft: EntryDraft; onChange: (draft: EntryDraft) => void; withTime?: boolean }) {
	const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch })
	const setItem = (at: number, item: LogItem) => set({ items: draft.items.map((i, n) => (n === at ? item : i)) })
	return (
		<div className="lb-prac-form">
			{withTime && (
				<div className="lb-prac-form__two">
					<label>
						Day
						<input type="date" max={dayOf()} value={draft.day} onChange={(e) => set({ day: e.target.value })} />
					</label>
					<label>
						Minutes
						<input type="number" min={0} max={1440} inputMode="numeric" value={draft.minutes} onChange={(e) => set({ minutes: e.target.value })} />
					</label>
				</div>
			)}
			<div>
				<span className="lb-prac-label">Skills, if any</span>
				{draft.items.length > 0 && (
					<ul className="lb-prac-form__items">
						{draft.items.map((item, at) => (
							<li key={`${item.nodeId}-${at}`}>
								<SkillMark nodeId={item.nodeId} size={22} />
								<span>{nodeName(item.nodeId) === item.nodeId ? item.name || item.nodeId : nodeName(item.nodeId)}</span>
								<HowItWent item={item} onChange={(next) => setItem(at, next)} />
								<Remove label={`Remove ${item.name}`} onClick={() => set({ items: draft.items.filter((_, n) => n !== at) })} />
							</li>
						))}
					</ul>
				)}
				<SkillPicker label="Add a skill" skip={draft.items.map((i) => i.nodeId)} onPick={(nodeId) => set({ items: [...draft.items, { nodeId, name: nodeName(nodeId), kind: skillInfo(nodeId)?.type === 'theory' ? 'read' : 'free' }] })} />
			</div>
			<label>
				Note
				<textarea rows={3} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
			</label>
		</div>
	)
}

/** How a skill was used: graded, which earns XP, or only used. */
const WENT = [['free', 'Used it'], ...GRADES.map((g) => [g, GRADE_NAMES[g]] as const)] as const

function HowItWent({ item, onChange }: { item: LogItem; onChange: (item: LogItem) => void }) {
	const plain = { work: 'Drill', tier: 'Tier test', cards: 'Flashcards', cold: sayTries(item.tries), testout: sayTries(item.tries), moved: `Moved to ${RANKS[item.to ?? 1]}` }[item.kind as string]
	if (plain) return <small className="lb-prac-dim">{plain}</small>
	if (item.kind === 'before') return <StoodSelect nodeId={item.nodeId} label="How far it was" value={item.stood ?? 'unlocked'} onChange={(stood) => stood && onChange({ ...item, stood })} />
	const base = { nodeId: item.nodeId, name: item.name }
	// Theory still to be known was read, or gone over.
	if (item.kind === 'read' || (item.kind === 'free' && skillInfo(item.nodeId)?.type === 'theory')) {
		return (
			<Choice
				label="What you did"
				value={item.kind}
				options={[
					['read', 'Read it'],
					['free', 'Went over it'],
				]}
				onChange={(kind) => onChange({ ...base, kind })}
			/>
		)
	}
	if (item.kind === 'recall' || item.kind === 'quiz') {
		const [fine, shaky] = item.kind === 'quiz' ? ['Passed', 'Not passed'] : ['Knew it', 'Not quite']
		return (
			<Choice
				label="How it went"
				value={item.how ?? 'fine'}
				options={[
					['fine', fine!],
					['shaky', shaky!],
				]}
				onChange={(how) => onChange({ ...item, how })}
			/>
		)
	}
	if (skillInfo(item.nodeId)?.type === 'performance') return <small className="lb-prac-dim">Used it</small>
	return (
		<Select
			className="lb-prac-field"
			aria-label="How it went"
			value={item.kind === 'set' ? (item.grade ?? 'got') : 'free'}
			onChange={(value) => {
				const grade = GRADES.find((g) => g === value)
				onChange(grade ? { minutes: exercisesOf(item.nodeId)[0]?.minutes ?? settings().rules.setMinutes, ...(item.kind === 'set' ? item : base), kind: 'set', grade } : { ...base, kind: 'free' })
			}}
		>
			{WENT.map(([value, name]) => (
				<option key={value} value={value}>
					{name}
				</option>
			))}
		</Select>
	)
}

/** An entry to add or correct, with its buttons. */
export function EntryForm({ over, onDone, onDelete }: { over?: LogEntry; onDone: () => void; onDelete?: () => void }) {
	const [draft, setDraft] = useState(() => (over ? draftOf(over) : blankDraft()))
	const [problem, setProblem] = useState('')
	return (
		<form
			className="lb-prac-entryform"
			onSubmit={(e) => {
				e.preventDefault()
				const wrong = problemWith(draft)
				setProblem(wrong)
				if (wrong) return
				keepDraft(draft, over)
				onDone()
			}}
		>
			<EntryFields
				draft={draft}
				onChange={(next) => {
					setDraft(next)
					setProblem('')
				}}
			/>
			{problem && (
				<p className="lb-prac-problem" role="alert">
					{problem}
				</p>
			)}
			<div className="lb-prac-actions">
				{onDelete && (
					<button type="button" className="lb-btn lb-btn--ghost" onClick={onDelete}>
						Delete entry
					</button>
				)}
				<span className="lb-prac-grow" />
				<button type="button" className="lb-btn lb-btn--ghost" onClick={onDone}>
					Cancel
				</button>
				<button type="submit" className="lb-btn lb-btn--primary">
					{over ? 'Save' : 'Add to log'}
				</button>
			</div>
		</form>
	)
}
