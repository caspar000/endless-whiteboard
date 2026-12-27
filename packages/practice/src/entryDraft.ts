import { dayOf } from './days'
import type { LogEntry, LogItem } from './rules'
import { newRecordId, practiceLog } from './store'

/** An entry being written: its minutes as typed, so a half-typed number isn't corrected. */
export interface EntryDraft {
	day: string
	minutes: string
	items: LogItem[]
	note: string
}

export const blankDraft = (): EntryDraft => ({ day: dayOf(), minutes: '', items: [], note: '' })
export const draftOf = (e: LogEntry): EntryDraft => ({ day: e.day, minutes: String(e.minutes), items: e.items, note: e.note })

/** What is wrong with a draft, or '' when it can be kept. */
export function problemWith(draft: EntryDraft): string {
	// A page marked as read, a quiz and what was learnt before are logged without a time.
	const untimed = draft.items.some((i) => i.kind === 'read' || i.kind === 'quiz' || i.kind === 'before') && draft.minutes.trim() !== ''
	if (!(Number(draft.minutes) > (untimed ? -1 : 0))) return 'Enter how many minutes you practised.'
	if (!draft.day || draft.day > dayOf()) return 'Pick a day that isn’t in the future.'
	if (!draft.items.length && !draft.note.trim()) return 'Add a skill, or write what you practised in the note.'
	return ''
}

/** Writes a draft to the log, over the entry it came from if any. Returns the entry's id. */
export function keepDraft(draft: EntryDraft, over?: LogEntry): string {
	const id = over?.id ?? newRecordId()
	practiceLog.put({
		id,
		kind: over?.kind ?? 'free',
		at: over?.at ?? Date.now(),
		...(over?.by ? { by: over.by } : {}),
		day: draft.day,
		minutes: Math.min(1440, Math.round(Number(draft.minutes))),
		items: draft.items,
		note: draft.note.trim(),
	})
	return id
}
