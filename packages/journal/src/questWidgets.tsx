import { Select } from '@lifeboard/node-kit'
import { X } from 'lucide-react'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { longDay, newId, shortDay, type Widget } from './model'
import { tickObjective, type Objective, type Quest, type QuestKind, type QuestState } from './quests'

/** The quest whose spread is open, for its widgets and for the Inspector. */
interface QuestValue {
	quest: Quest
	update: (change: (quest: Quest) => Quest) => void
	/** Its layout is being edited: what is written is only shown. */
	editing: boolean
}

export const QuestContext = createContext<QuestValue | null>(null)

export function useQuest(): QuestValue {
	const value = useContext(QuestContext)
	if (!value) throw new Error('useQuest must be used inside a quest')
	return value
}

export function QuestWidget({ widget }: { widget: Widget }) {
	switch (widget.type) {
		case 'questTitle':
			return <TitleWidget />
		case 'questDescription':
			return <DescriptionWidget title={widget.title} />
		case 'questObjectives':
			return <ObjectivesWidget title={widget.title || 'Objectives'} />
		case 'questReward':
			return <RewardWidget title={widget.title || 'Reward'} />
		default:
			return null
	}
}

const STAMPS: Record<Exclude<QuestState, 'active'>, string> = { done: 'Done', failed: 'Failed', abandoned: 'Abandoned' }

/** How a quest ended, as a rubber stamp. */
export function Stamp({ quest, dated }: { quest: Quest; dated?: boolean }) {
	if (quest.state === 'active') return null
	return (
		<span className="lb-quest-stamp" data-state={quest.state} title={quest.ended && longDay(quest.ended)}>
			{STAMPS[quest.state]}
			{dated && quest.ended && <small>{longDay(quest.ended)}</small>}
		</span>
	)
}

/** A field as tall as what is written in it. */
export function Field({ value, onChange, label, className, placeholder, autoFocus, readOnly, onKeyDown, onBlur }: {
	value: string
	onChange: (value: string) => void
	label: string
	className?: string
	placeholder?: string
	autoFocus?: boolean
	readOnly?: boolean
	onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void
	onBlur?: () => void
}) {
	const field = useRef<HTMLTextAreaElement>(null)
	useLayoutEffect(() => {
		const el = field.current
		if (!el) return
		el.style.height = '0'
		el.style.height = `${el.scrollHeight}px`
	}, [value])
	useEffect(() => {
		if (autoFocus) field.current?.focus({ preventScroll: true })
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only as it is first shown
	}, [])
	return <textarea ref={field} rows={1} className={`lb-quest-field ${className ?? ''}`} value={value} aria-label={label} placeholder={placeholder} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} onBlur={onBlur} />
}

/** A field of one line, which Enter leaves rather than breaks: a title, an objective, an errand. */
const oneLine = (value: string) => value.replace(/\s*\n\s*/g, ' ')

function TitleWidget() {
	const { quest, update, editing } = useQuest()
	return (
		<header className="lb-quest-title">
			<div className="lb-quest-title__top">
				<Select className="lb-quest-kind" aria-label="Kind of quest" value={quest.kind} disabled={editing} onChange={(value) => update((q) => ({ ...q, kind: value as QuestKind }))}>
					<option value="main">Main quest</option>
					<option value="side">Side quest</option>
				</Select>
				<Stamp quest={quest} dated />
			</div>
			<Field
				className="lb-nb__title"
				label="Quest title"
				placeholder="Name the quest"
				value={quest.title}
				readOnly={editing}
				// A quest just started is named first.
				autoFocus={!editing && !quest.title && !quest.description && !quest.objectives.length}
				onChange={(title) => update((q) => ({ ...q, title: oneLine(title) }))}
				onKeyDown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault()
						e.currentTarget.blur()
					}
				}}
			/>
		</header>
	)
}

/** The description, which opens with a large letter until it is written in. */
function DescriptionWidget({ title }: { title?: string }) {
	const { quest, update, editing } = useQuest()
	const [writing, setWriting] = useState(false)
	return (
		<section className="lb-quest-part" aria-label="Description">
			{title && <h3 className="lb-quest-heading">{title}</h3>}
			{writing || !quest.description.trim() ? (
				<Field autoFocus={writing} label="Description" placeholder="What is it about, and why?" value={quest.description} readOnly={editing} onChange={(description) => { setWriting(true); update((q) => ({ ...q, description })) }} onBlur={() => setWriting(false)} />
			) : (
				// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it turns into a field when it is reached
				<p className="lb-quest-text" tabIndex={editing ? -1 : 0} onClick={() => !editing && setWriting(true)} onFocus={(e) => !editing && e.currentTarget.matches(':focus-visible') && setWriting(true)}>
					{quest.description}
				</p>
			)}
		</section>
	)
}

function RewardWidget({ title }: { title: string }) {
	const { quest, update, editing } = useQuest()
	return (
		<section className="lb-quest-part" aria-label="Reward">
			<h3 className="lb-quest-heading">{title}</h3>
			<Field label="Reward" placeholder="What is waiting at the end?" value={quest.reward} readOnly={editing} onChange={(reward) => update((q) => ({ ...q, reward }))} />
		</section>
	)
}

/** A line that can be ticked, changed and taken out: an objective or an errand. Emptied, it is gone. */
export function Line({ text, done, label, readOnly, onTick, onText, onRemove, children }: {
	text: string
	done: boolean
	label: string
	readOnly?: boolean
	onTick: () => void
	onText: (text: string) => void
	onRemove: () => void
	/** What stands after the words. */
	children?: ReactNode
}) {
	return (
		<li className="lb-quest-line" data-done={done || undefined}>
			<input type="checkbox" className="lb-quest-box" aria-label={text || label} checked={done} disabled={readOnly} onChange={onTick} />
			<Field
				label={label}
				value={text}
				readOnly={readOnly}
				onChange={(next) => onText(oneLine(next))}
				onBlur={() => !text.trim() && onRemove()}
				onKeyDown={(e) => {
					if (e.key !== 'Enter' && e.key !== 'Escape') return
					e.preventDefault()
					e.currentTarget.blur()
				}}
			/>
			{children}
			{!readOnly && (
				<button type="button" className="lb-quest-line__remove" aria-label={`Remove “${text}”`} title="Remove" onClick={onRemove}>
					<X size={12} aria-hidden="true" />
				</button>
			)}
		</li>
	)
}

/** The line a new one is written on. */
export function NewLine({ label, onAdd, focused }: { label: string; onAdd: (text: string) => void; focused?: boolean }) {
	const [draft, setDraft] = useState('')
	const field = useRef<HTMLInputElement>(null)
	useEffect(() => {
		if (focused) field.current?.focus()
	}, [focused])
	const add = () => {
		if (draft.trim()) onAdd(draft.trim())
		setDraft('')
	}
	return (
		<form
			className="lb-quest-new"
			onSubmit={(e) => {
				e.preventDefault()
				add()
			}}
		>
			<span aria-hidden="true">+</span>
			<input ref={field} value={draft} placeholder={label} aria-label={label} autoComplete="off" enterKeyHint="done" onChange={(e) => setDraft(e.target.value)} onBlur={add} />
		</form>
	)
}

function ObjectivesWidget({ title }: { title: string }) {
	const { quest, update, editing } = useQuest()
	const change = (id: string, next: (o: Objective) => Objective) => update((q) => ({ ...q, objectives: q.objectives.map((o) => (o.id === id ? next(o) : o)) }))
	return (
		<section className="lb-quest-part" aria-label="Objectives">
			<h3 className="lb-quest-heading">{title}</h3>
			<ul className="lb-quest-lines">
				{quest.objectives.map((o) => (
					<Line
						key={o.id}
						text={o.text}
						done={!!o.done}
						label="Objective"
						readOnly={editing}
						onTick={() => update((q) => tickObjective(q, o.id))}
						onText={(text) => change(o.id, (was) => ({ ...was, text }))}
						onRemove={() => update((q) => ({ ...q, objectives: q.objectives.filter((x) => x.id !== o.id) }))}
					>
						{o.done ? (
							<span className="lb-quest-line__note">{shortDay(o.done)}</span>
						) : (
							<button
								type="button"
								className="lb-quest-line__note"
								aria-pressed={!!o.optional}
								disabled={editing}
								title={o.optional ? 'Make it needed' : 'Make it optional'}
								onClick={() => change(o.id, ({ optional, ...was }) => (optional ? was : { ...was, optional: true }))}
							>
								optional
							</button>
						)}
					</Line>
				))}
			</ul>
			{!editing && <NewLine label={quest.objectives.length ? 'Next objective' : 'First objective'} onAdd={(text) => update((q) => ({ ...q, objectives: [...q.objectives, { id: newId('o'), text }] }))} />}
		</section>
	)
}
