import { type Command, type Extension } from '@lifeboard/node-kit'
import { UserRound } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { CHARACTER_EXTENSION_ID, CHARACTER_PAGE_ID, openResult, RESULT_WINDOW } from './ids'
import { characterOperations } from './operations'
import { attribute, attributeStore, currentView, measureStore, resultStore, settingsStore, viewStore } from './store'

const Settings = lazy(() => import('./CharacterSettings'))

const go = (path = '') => {
	window.location.hash = `#/${CHARACTER_PAGE_ID}${path && `/${path}`}`
}

const commands: Command[] = [
	{ id: 'view.character', title: 'Open Character', group: 'Navigate', run: () => go() },
	{ id: 'character.add-result', title: 'Add a result', group: 'Character', run: () => openResult() },
	{ id: 'character.edit', title: 'Change the groups and attributes of Character', group: 'Character', run: () => go('edit') },
	{
		id: 'character.settings',
		title: 'Change how character scores count',
		group: 'Character',
		run: () => {
			window.location.hash = `#/settings/extensions/${CHARACTER_EXTENSION_ID}`
		},
	},
]

/** What is on screen, for the agent: the attribute by the id its tools take. */
function pageContext(path: string): string {
	const [first = '', ...rest] = path.split('/')
	const id = decodeURIComponent(rest.join('/'))
	if (first === 'a' && attribute(id)) return `page: Character, the attribute ${attribute(id)!.name} (${id})`
	const group = first === 'g' ? currentView().groups.find((g) => g.id === id) : undefined
	return `page: Character, the view ${currentView().name}${group ? `, the group ${group.name}` : ''}`
}

/**
 * Character: where you stand in each area of your life (docs/character-plan.md). It reads the practice log
 * and the trees through their packages, keeps results of its own, and works out every score from those.
 */
export const characterExtension: Extension = {
	id: CHARACTER_EXTENSION_ID,
	name: 'Character',
	icon: UserRound,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'You as a character sheet: a letter from E to SSS for your strength, cardio, focus, languages and whatever else you follow, worked out from results and skill trees.',
	details: [
		'Character shows each area of your life as a letter from E to SSS, on one chart. Your attributes are in groups, physical and mental to begin with, and a third is empty for you to fill. Add, rename, move or remove any of them, and keep other views, such as the six abilities of D&D.',
		'A score comes from what you can do. Add a lift, a 5 km time, a jump, a reading from your scale or a chess rating, and it is compared with a published table for people of your sex, age and body weight. The page names the table each time. B is better than 80% of the people in it, S better than 99%.',
		'What nobody has a table for, such as coordination or focus, goes by your skill trees. Connect a tree, one of its areas or a single skill to an attribute, and its rank becomes the letter, marked as an estimate. Nothing counts until you connect it.',
		'Sets you log in Practice can count as results too, for exercises that say what they measure. After a month a result begins to fade, so the page shows where you are now. A setting shows your best ever instead.',
		'Your sex, date of birth and height are asked for because the tables differ by them. Like the rest they stay in your vault.',
		'Switching Character off hides its page. Your results and attributes stay in your vault.',
	],
	nodes: [],
	pages: [{ id: CHARACTER_PAGE_ID, label: 'Character', icon: UserRound, Component: lazy(() => import('./CharacterPage')), agentContext: pageContext }],
	windows: [{ id: RESULT_WINDOW, title: ({ result }) => (result ? 'Correct a Result' : 'Add a Result'), size: 'side', Component: lazy(() => import('./ResultForm')) }],
	stores: [attributeStore, viewStore, measureStore, resultStore, settingsStore],
	commands,
	operations: characterOperations,
	settings: {
		title: 'You and Your Scores',
		Component: () => (
			<Suspense fallback={null}>
				<Settings />
			</Suspense>
		),
	},
}
