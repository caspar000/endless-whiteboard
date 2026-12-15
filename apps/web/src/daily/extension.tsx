import { getDisabledExtensions, subscribeToNodeDefinitions, type Command, type Extension } from '@lifeboard/node-kit'
import { CalendarDays } from 'lucide-react'
import { lazy, Suspense, useSyncExternalStore } from 'react'
import { toHash, type Route } from '../app/useHashRoute'
import { monthOf, today, weekOf } from './model'

export const JOURNAL_EXTENSION_ID = 'lifeboard.journal'

/** The journal's own page in Settings → Extensions, where its areas, cycles and numbers are set. */
export const JOURNAL_SETTINGS_HASH = `#/settings/extensions/${JOURNAL_EXTENSION_ID}`

/** Whether the journal is switched on, followed as it changes. */
export function useJournalEnabled(): boolean {
	return !useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions).has(JOURNAL_EXTENSION_ID)
}

// The app routes by the hash, so a command can go there without a handle on App.
const go = (route: Route) => {
	window.location.hash = toHash(route)
}

const commands: Command[] = [
	{ id: 'view.daily', title: 'Open today’s daily page', group: 'Navigate', run: () => go({ view: 'daily' }) },
	{ id: 'view.daily-review', title: 'Open this week’s review', group: 'Navigate', run: () => go({ view: 'daily', day: weekOf(today()), page: 'week' }) },
	{ id: 'view.journal-weeks', title: 'Open all weekly reviews', group: 'Navigate', run: () => go({ view: 'daily', page: 'weeks' }) },
	{ id: 'view.journal-month', title: 'Open this month’s review', group: 'Navigate', run: () => go({ view: 'daily', day: monthOf(today()), page: 'month' }) },
	{ id: 'view.journal-months', title: 'Open all monthly reviews', group: 'Navigate', run: () => go({ view: 'daily', page: 'months' }) },
	{ id: 'view.journal-life', title: 'Open your life in weeks', group: 'Navigate', run: () => go({ view: 'daily', page: 'life' }) },
	{
		id: 'journal.settings',
		title: 'Edit journal areas and week cycles',
		group: 'Navigate',
		run: () => go({ view: 'settings', tab: 'extensions', extensionId: JOURNAL_EXTENSION_ID }),
	},
]

// Loaded with the page that shows it: the editor comes from the journal's Inspector.
const Settings = lazy(() => import('./JournalSettings'))

function JournalSettingsPanel() {
	return (
		<Suspense fallback={<p className="lb-settings__hint">Loading…</p>}>
			<Settings />
		</Suspense>
	)
}

/**
 * The journal as an extension: its switch, its commands and its settings on a page in Settings →
 * Extensions. It has no node types, so the server needs no part of it and it is registered by the app
 * (`extensions.ts`) rather than in `SHIPPED_EXTENSIONS`.
 *
 * Switching it off hides the Journal row in the sidebar and its commands. The pages, weeks and months
 * stay in the vault, and the journal's links say it is switched off.
 */
export const journalExtension: Extension = {
	id: JOURNAL_EXTENSION_ID,
	name: 'Journal',
	icon: CalendarDays,
	description: 'A page a day built from widgets, a weekly review and a monthly review, with evenings that rotate through the areas you choose.',
	details: [
		'Each day is an A5 page of widgets: tasks, numbers, fasting, food photos, the day’s focus and notes. The weekly and the monthly reviews are A4 pages built the same way, written from the days. Life shows a 90-year life in weeks, filled in from your birthday.',
		'Areas are the parts of life you give your evenings to. A week cycle is a set of areas: give a week a cycle and its days take those areas in turn. Pick each week’s cycle from the week strip on the daily page, or a month ahead in the monthly review.',
		'Switching the journal off hides it from the sidebar and ⌘K. Nothing written in it is deleted.',
	],
	nodes: [],
	commands,
	settings: { title: 'Areas, cycles and numbers', Component: JournalSettingsPanel },
}
