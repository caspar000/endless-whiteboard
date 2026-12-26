import { atom } from '@lifeboard/canvas'
import { openWindow } from '@lifeboard/node-kit'
import { blankDraft, type EntryDraft } from './entryDraft'

export const FREE_WINDOW = 'practice.free'

/** Free practice going on: a running clock, and what you say you played. */
interface Free {
	spent: number
	since: number | null
	draft: EntryDraft
}

export const fresh = (): Free => ({ spent: 0, since: Date.now(), draft: blankDraft() })
export const free = atom<Free | null>('lifeboard:practice-free', null)

export function startFree(): void {
	if (!free.get()) free.set(fresh())
	openWindow(FREE_WINDOW)
}

export const secondsIn = (f: Free) => f.spent + (f.since === null ? 0 : (Date.now() - f.since) / 1000)
export const minutesIn = (f: Free) => Math.max(1, Math.round(secondsIn(f) / 60))

/** Closing it without logging throws the clock away, so it asks first when there is something to lose. */
export const freeMayClose = (): boolean => {
	const f = free.get()
	if (f && (f.draft.items.length || f.draft.note.trim() || secondsIn(f) > 60) && !window.confirm('Close without logging this practice?')) return false
	free.set(null)
	return true
}
