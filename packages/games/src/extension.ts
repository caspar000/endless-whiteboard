import type { Extension } from '@lifeboard/node-kit'
import { Gamepad2 } from 'lucide-react'
import { GAMES_EXTENSION_ID } from './source'

/** Games: LaunchBox's database of every console, computer and arcade game, for a randomizer to draw from. */
export const gamesExtension: Extension = {
	id: GAMES_EXTENSION_ID,
	name: 'Games',
	description: 'Every console, computer and arcade game LaunchBox knows, for a randomizer to draw from.',
	details: [
		'Set a Randomizer’s source to “All games”, or run “Add a game picker” in ⌘K, which puts a randomizer, a tier list and a scoring note on the board together.',
		'Double-click the randomizer to narrow what it draws from: platforms, years, genres and rating. With no platform chosen, each platform is as likely as the next, so a small one comes up as often as Windows.',
		'“Best quarter of its platform” compares a game with others on the same machine, which is kinder to old and odd games than a fixed score. “Hardly anyone has rated it” finds the unknown ones.',
		'Stamp a game Liked or Disliked and it leaves the shuffle. It stays out when you change the filters.',
		'The window shows a gameplay screenshot, or the box art if you prefer. The button at the top opens the game’s page on LaunchBox. The games themselves are not included.',
		'The Lifeboard server fetches the list from LaunchBox the first time you use it, and again each month. A card downloads only the platforms it draws from. Add-ons, ROM hacks, unreleased games, games with no picture and most adult games are left out.',
		'Turning this off takes games out of the randomizer’s menu. Cards already drawing them keep working, and so do your stamps and rankings.',
	],
	icon: Gamepad2,
	version: '0.1.0',
	author: 'Lifeboard',
	nodes: [],
}
