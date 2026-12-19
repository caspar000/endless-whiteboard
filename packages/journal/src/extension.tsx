import type { Command, Extension } from '@lifeboard/node-kit'
import { CalendarDays } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { monthOf, pagePhotoHashes, today, weekOf } from './model'
import { addQuest, errandAsked, journalQuests, trackedQuest } from './quests'
import { JOURNAL_PAGE_ID, journalHash, type JournalTarget } from './route'
import { journalSheets, sheetHashes } from './sheets'
import { dailyPages } from './store'

export const JOURNAL_EXTENSION_ID = 'lifeboard.journal'

/** The journal's own page in Settings → Extensions, where its areas, cycles and numbers are set. */
export const JOURNAL_SETTINGS_HASH = `#/settings/extensions/${JOURNAL_EXTENSION_ID}`

// The app routes by the hash, so a command can go there without a handle on it.
const go = (to: JournalTarget) => {
	window.location.hash = journalHash(to)
}

const commands: Command[] = [
	{ id: 'view.daily', title: 'Open today’s daily page', group: 'Navigate', run: () => go({}) },
	{ id: 'view.daily-review', title: 'Open this week’s review', group: 'Navigate', run: () => go({ day: weekOf(today()), page: 'week' }) },
	{ id: 'view.journal-weeks', title: 'Open all weekly reviews', group: 'Navigate', run: () => go({ page: 'weeks' }) },
	{ id: 'view.journal-month', title: 'Open this month’s review', group: 'Navigate', run: () => go({ day: monthOf(today()), page: 'month' }) },
	{ id: 'view.journal-months', title: 'Open all monthly reviews', group: 'Navigate', run: () => go({ page: 'months' }) },
	{ id: 'view.journal-life', title: 'Open your life in weeks', group: 'Navigate', run: () => go({ page: 'life' }) },
	{ id: 'view.journal-quests', title: 'Open quests', group: 'Navigate', run: () => go({ page: 'quests' }) },
	{
		id: 'view.journal-tracked',
		title: 'Open the tracked quest',
		group: 'Navigate',
		// With none tracked, the list to track one from.
		run: () => {
			const quest = trackedQuest(journalQuests.get())
			go(quest ? { page: 'quest', quest: quest.questId } : { page: 'quests' })
		},
	},
	{ id: 'journal.new-quest', title: 'New quest', group: 'Create', run: () => go({ page: 'quest', quest: addQuest('main') }) },
	{
		id: 'journal.new-errand',
		title: 'New errand',
		group: 'Create',
		run: () => {
			errandAsked.set(true)
			go({ page: 'quests' })
		},
	},
	{
		id: 'journal.settings',
		title: 'Edit journal areas and week cycles',
		group: 'Navigate',
		run: () => {
			window.location.hash = JOURNAL_SETTINGS_HASH
		},
	},
]

// Loaded with the pages that show them: a board needs neither.
const JournalScreen = lazy(() => import('./JournalScreen'))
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
 * Extensions, and its page. It has no node types, so the server needs no part of it and it is registered
 * by the app (`extensions.ts`) rather than in `SHIPPED_EXTENSIONS`.
 *
 * Switching it off hides the Journal row in the sidebar and its commands. The quests, pages, weeks and months
 * stay in the vault, and the journal's links say it is switched off.
 */
export const journalExtension: Extension = {
	id: JOURNAL_EXTENSION_ID,
	name: 'Journal',
	icon: CalendarDays,
	description: 'An open notebook: quests to keep track of, two pages a day built from widgets, and a weekly and a monthly review.',
	details: [
		'Each day has two facing pages of widgets: tasks, numbers, fasting, food photos, the day’s focus and notes. The weekly and the monthly reviews are built the same way and written from the days. Life shows a 90-year life in weeks, filled in from your birthday. Any empty paper can be written on, drawn on or have a picture taped to it.',
		'Quests are for things that don’t fit a syllabus or a skill tree. A main or a side quest has pages of its own with its objectives and its reward, and an errand is one line that goes to an archive once it is ticked. Quests stay apart from your days and reviews.',
		'Areas are the parts of life you give your evenings to. A week cycle is a set of areas: give a week a cycle and its days take those areas in turn. Pick each week’s cycle from the week strip on the daily page, or a month ahead in the monthly review.',
		'Switching the journal off hides it from the sidebar and ⌘K. Nothing written in it is deleted.',
	],
	nodes: [],
	pages: [{ id: JOURNAL_PAGE_ID, aliases: ['daily'], label: 'Journal', icon: CalendarDays, count: () => new Date().getDate(), Component: JournalScreen }],
	usedFiles: () => [...pagePhotoHashes(Object.values(dailyPages.get())), ...sheetHashes(Object.values(journalSheets.get()))],
	commands,
	settings: { title: 'Areas, cycles and numbers', Component: JournalSettingsPanel },
}
