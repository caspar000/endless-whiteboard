import { atom } from '@lifeboard/canvas'
import { openWindow } from '@lifeboard/node-kit'
import { blankDraft, type EntryDraft } from './entryDraft'
import { exerciseFor, exercisesOf, stepOf } from './exercises'
import { gradeOf, GRADES, repsOf, tally, type Grade } from './rules'
import { nodeName } from './skills'
import { settings } from './store'

export const FREE_WINDOW = 'practice.free'

/** Free practice going on: a running clock, and what you say you played. */
interface Free {
	spent: number
	since: number | null
	draft: EntryDraft
	/** The skill reps are counted for, and whether its last set is still going on. */
	skill: string
	open: boolean
}

export const fresh = (): Free => ({ spent: 0, since: Date.now(), draft: blankDraft(), skill: '', open: false })
export const free = atom<Free | null>('lifeboard:practice-free', null)

/** One rep of the skill picked, in the set going on or a new one. */
export function freeRep(grade: Grade): void {
	const f = free.get()
	if (!f?.skill) return
	const { items } = f.draft
	const last = items.at(-1)
	const going = f.open && last?.nodeId === f.skill && last.count ? last : undefined
	const { id, count, minutes } = exerciseFor(stepOf(f.skill, exercisesOf(f.skill)[0]))
	const was = going?.count ?? { unit: 'reps' as const, of: count?.unit === 'reps' ? count.of : 10, did: 0, missed: 0 }
	const now = { ...was, ...tally(repsOf(was) + GRADES.indexOf(grade)) }
	const item = { nodeId: f.skill, name: nodeName(f.skill), kind: 'set' as const, minutes, ...(id ? { exercise: id } : {}), count: now, grade: gradeOf(now, false, settings().rules) }
	free.set({ ...f, open: true, draft: { ...f.draft, items: going ? [...items.slice(0, -1), item] : [...items, item] } })
}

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
