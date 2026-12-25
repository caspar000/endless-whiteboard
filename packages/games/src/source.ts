import type { ItemSource, SourceKind } from '@lifeboard/node-kit'
import { Gamepad2 } from 'lucide-react'
import { ALL_GAMES, describe, filterOf } from './filter'
import { GameFilters } from './GameFilters'
import { emptyNote, gamesOf, getStatus, watchGames } from './library'

export const GAMES_EXTENSION_ID = 'lifeboard.games'
export const GAMES_SOURCE_ID = 'games'

// Screenshots are wider than tall and boxes the other way, so either sits whole on the mat.
const KIND: SourceKind = { noun: 'games', one: 'game', creator: 'Developer', tag: '', shape: 'poster' }

/**
 * Every game LaunchBox knows, for a randomizer to draw from. One choice, narrowed by filters, rather
 * than one for each of 188 platforms: what you stamped then stays stamped whichever platforms you draw
 * from, and one ranking can hold games from all of them.
 */
export const gamesSource: ItemSource = {
	id: GAMES_SOURCE_ID,
	label: 'Games',
	icon: Gamepad2,
	extensionId: GAMES_EXTENSION_ID,
	drawOnly: true,
	choices: () => [{ id: ALL_GAMES, label: 'All games', group: '' }],
	choice: (choiceId) => {
		const filter = filterOf(choiceId)
		if (!filter) return null
		const status = getStatus()
		return { id: choiceId, label: describe(filter, status.state === 'ready' ? status.platforms : []), group: '' }
	},
	baseOf: () => ALL_GAMES,
	entries: gamesOf,
	kind: () => KIND,
	watch: watchGames,
	emptyNote,
	Filters: GameFilters,
}
