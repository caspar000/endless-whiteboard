import { PageSettings, type PageTab } from './Inspector'
import { useJournalData } from './journalData'
import './daily.css'

const SECTIONS: { tab: PageTab; title: string }[] = [
	{ tab: 'areas', title: 'Areas' },
	{ tab: 'week', title: 'Week cycles' },
	{ tab: 'numbers', title: 'Numbers' },
]

/**
 * The journal's panel on its page in Settings → Extensions: the same editor as the Inspector's page
 * settings, every section at once, so the areas and cycles can be changed without opening the layout
 * editor. Changes are saved as they are made.
 */
export default function JournalSettings() {
	const { setup } = useJournalData()
	return (
		<div className="lb-journal-settings">
			{SECTIONS.map(({ tab, title }) => (
				<div key={tab} className="lb-appearance__card lb-journal-settings__card" aria-label={title} role="group">
					<h3 className="lb-journal-settings__title">{title}</h3>
					<PageSettings setup={setup} tab={tab} inSettings />
				</div>
			))}
		</div>
	)
}
