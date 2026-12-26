import { useValue } from '@lifeboard/canvas'
import { agentAsker, openAppLink } from '@lifeboard/node-kit'
import { ArrowDown, ArrowUp, MessageSquare, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@lifeboard/practice'
import { isMade, type AnyPart, type Said } from './draft'

/** The parts the three stops share. */

export const useAsker = () => useValue('lifeboard:field-asker', agentAsker, [])

/** What a part or a test is from: its page as a link, a mark on Claude's own, nothing on yours. */
export function From({ by, from, link = '' }: { by: Said['by']; from: string; link?: string }) {
	if (isMade({ by, from })) return <span className="lb-prac-made">Added by the agent</span>
	if (!from) return null
	if (!link) return <span className="lb-prac-dim">{from}</span>
	return (
		<a
			className="lb-prac-link"
			href={link}
			onClick={(e) => {
				if (!e.metaKey && !e.ctrlKey && openAppLink(link)) e.preventDefault()
			}}
		>
			{from}
		</a>
	)
}

export interface Edits {
	change: (id: string, patch: Partial<AnyPart>) => void
	move: (id: string, by: -1 | 1) => void
	remove: (id: string) => void
}

/** The name of an area, tier or skill, to write over, with what can be done to it and the comments on it. */
export function PartLine({ part, what, edits, fresh, number, from = part }: { part: AnyPart; what: string; edits: Edits; /** Just added: its name is there to be typed over. */ fresh?: boolean; number?: number; /** What its source is shown of, when not its name's. */ from?: { by: Said['by']; from: string; link?: string } }) {
	const [talking, setTalking] = useState(false)
	const [note, setNote] = useState('')
	const name = part.name || `this ${what.toLowerCase()}`
	const asker = useAsker()
	return (
		<>
			<div className="lb-field-line">
				{number !== undefined && <b className="lb-field-line__n">{number}</b>}
				<input aria-label={what} value={part.name} autoFocus={fresh} onFocus={(e) => fresh && e.target.select()} onChange={(e) => edits.change(part.id, { name: e.target.value, by: 'you' })} />
				<From {...from} />
				<span className="lb-field-line__tools">
					{asker && (
						<IconButton label={`Comment on ${name}`} onClick={() => setTalking(!talking)}>
							<MessageSquare size={15} aria-hidden="true" />
						</IconButton>
					)}
					<IconButton label={`Move ${name} up`} onClick={() => edits.move(part.id, -1)}>
						<ArrowUp size={15} aria-hidden="true" />
					</IconButton>
					<IconButton label={`Move ${name} down`} onClick={() => edits.move(part.id, 1)}>
						<ArrowDown size={15} aria-hidden="true" />
					</IconButton>
					<IconButton label={`Delete ${name}`} onClick={() => edits.remove(part.id)}>
						<Trash2 size={15} aria-hidden="true" />
					</IconButton>
				</span>
			</div>
			{part.notes.map((text, i) => (
				<p key={i} className="lb-field-note">
					{text}
					<IconButton label="Delete the comment" onClick={() => edits.change(part.id, { notes: part.notes.filter((_, k) => k !== i) })}>
						<X size={14} aria-hidden="true" />
					</IconButton>
				</p>
			))}
			{talking && (
				<form
					className="lb-field-say"
					onSubmit={(e) => {
						e.preventDefault()
						if (note.trim()) edits.change(part.id, { notes: [...part.notes, note.trim()] })
						setNote('')
						setTalking(false)
					}}
				>
					<input autoFocus aria-label={`Comment on ${name}`} placeholder="What should change" value={note} onChange={(e) => setNote(e.target.value)} />
					<button type="submit" className="lb-btn">
						Add
					</button>
				</form>
			)}
		</>
	)
}

/** A test or a drill, to write over. */
export function Words({ label, value, placeholder, rows = 2, onChange }: { label: string; value: Said; placeholder: string; rows?: number; onChange: (next: Said) => void }) {
	return (
		<label className="lb-field-words">
			<span>
				{placeholder} <From {...value} />
			</span>
			<textarea rows={rows} aria-label={label} value={value.text} onChange={(e) => onChange({ text: e.target.value, by: 'you', from: '' })} />
		</label>
	)
}
