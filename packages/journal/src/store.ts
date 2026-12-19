import { atom, computed } from '@lifeboard/canvas'
import { keyedStore } from '@lifeboard/node-kit'
import {
	defaultSetup,
	editBase,
	newMonth,
	newWeek,
	readJournalLayouts,
	readMonth,
	readPage,
	readSetup,
	readWeek,
	today,
	type DailySetup,
	type Day,
	type DayPage,
	type JournalLayouts,
	type MonthPlan,
	type PageKind,
	type WeekPlan,
	type Widget,
} from './model'
import { layoutsFrom } from './notebook'

/**
 * The journal's data, kept in the vault as rankings and backlogs are (the app's `app/journal.ts`): the
 * only copy there is, saved the moment it changes and sent to the server for every device.
 *
 * The setup is one record, and the notebook's layouts another (`JournalLayouts`). `getSetup` is the two
 * together. A vault with no setup yet shows `defaultSetup`, and one with no notebook layouts shows the
 * setup's own put on the notebook's pages; each is kept from the first change to it on.
 */

const storedSetup = atom<DailySetup | null>('lifeboard:daily-setup', null)
const storedLayouts = atom<JournalLayouts | null>('lifeboard:journal-layouts', null)
/** What a vault with no setup of its own shows, made once so its ids and its first day stay put. */
let fallback: DailySetup | null = null
let persistSetup: ((value: unknown) => void) | null = null
let persistLayouts: ((value: unknown) => void) | null = null

const kept = () => storedSetup.get() ?? (fallback ??= defaultSetup(today()))
const converted = computed('lifeboard:journal-layouts-converted', () => layoutsFrom(kept()))
const shown = computed('lifeboard:journal-setup', (): DailySetup => {
	const { daily, review, month } = storedLayouts.get() ?? converted.get()
	return { ...kept(), layouts: daily, reviewLayouts: review, monthLayouts: month }
})

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Read through atoms, so a `useValue` follows it. */
export function getSetup(): DailySetup {
	return shown.get()
}

export function setSetup(next: DailySetup): void {
	const before = getSetup()
	const layoutsOf = (s: DailySetup): JournalLayouts => ({ daily: s.layouts, review: s.reviewLayouts, month: s.monthLayouts })
	// The record itself keeps the layouts it had, which are on the old grids.
	const { layouts, reviewLayouts, monthLayouts, review } = kept()
	const setup: DailySetup = { ...next, layouts, reviewLayouts, monthLayouts, review }
	if (!same(layoutsOf(next), layoutsOf(before))) {
		storedLayouts.set(layoutsOf(next))
		persistLayouts?.(layoutsOf(next))
	}
	if (!same(setup, storedSetup.get())) {
		storedSetup.set(setup)
		persistSetup?.(setup)
	}
}

export function updateSetup(change: (setup: DailySetup) => DailySetup): void {
	setSetup(change(getSetup()))
}

/**
 * A page's layout as it is being edited, not saved until it is said whether the change is that page's
 * alone or the pages' after it too. Kept here rather than in the screen, so leaving the journal and
 * coming back doesn't lose it; never stored, so a reload does.
 */
export interface LayoutDraft {
	/** Which page it is of: a day's, a week's review or a month's. */
	kind: PageKind
	/** The page's own day: a day, a week's Monday or a month's first day. */
	day: Day
	/** The layout the day had when the editing began: what "all future pages" takes the changes from. */
	base: Widget[]
	widgets: Widget[]
}

export const layoutDraft = atom<LayoutDraft | null>('lifeboard:daily-layout-draft', null)

export const dailyPages = keyedStore<DayPage>('lifeboard:daily-pages', readPage, (p) => p.date)
export const dailyWeeks = keyedStore<WeekPlan>('lifeboard:daily-weeks', readWeek, (w) => w.week)
export const dailyMonths = keyedStore<MonthPlan>('lifeboard:daily-months', readMonth, (m) => m.month)

/**
 * Changes a day's page: the stored one as it is now, with what the page shows and hasn't stored yet
 * (`shown`: lists carried from an earlier day) put in first (`editBase`).
 */
export function updatePage(date: Day, change: (page: DayPage) => DayPage, shown?: DayPage): void {
	dailyPages.put(date, change(editBase(dailyPages.one(date), shown, date)))
}

export function updateWeek(week: Day, change: (plan: WeekPlan) => WeekPlan): void {
	dailyWeeks.put(week, change(dailyWeeks.one(week) ?? newWeek(week)))
}

export function updateMonth(month: Day, change: (plan: MonthPlan) => MonthPlan): void {
	dailyMonths.put(month, change(dailyMonths.one(month) ?? newMonth(month)))
}

/** The setup as a store the app can save, as the keyed stores are. */
export const dailySetup = {
	get: () => storedSetup.get(),
	replace: (raw: unknown) => storedSetup.set(readSetup(raw)),
	setPersistence: (listener: ((value: unknown) => void) | null) => {
		persistSetup = listener
	},
}

/** The notebook's layouts, the same way. */
export const journalLayouts = {
	get: () => storedLayouts.get(),
	replace: (raw: unknown) => storedLayouts.set(readJournalLayouts(raw)),
	setPersistence: (listener: ((value: unknown) => void) | null) => {
		persistLayouts = listener
	},
}
