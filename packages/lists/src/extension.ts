import { defineNode, type Extension } from '@lifeboard/node-kit'
import { ListFilter } from 'lucide-react'
import { listNodeDefinition } from './definition'
import { listFileImport } from './fileImport'
import { ListSettings } from './ListSettings'
import { fileOf } from './model'
import { LISTS_EXTENSION_ID } from './source'
import { savedLists } from './store'

/**
 * Lists: what there is to choose from, as a backlog is what you chose. One the server keeps (every game
 * there is), or one pasted in, on a card that searches and filters it, and offered as a source to any
 * card that takes one. Needs no other extension.
 */
export const listsExtension: Extension = {
	id: LISTS_EXTENSION_ID,
	name: 'Lists',
	description: 'Long lists to choose from: every console, computer and arcade game, or your own from a paste or a CSV file. Search one, filter it, and send it to a backlog or a randomizer.',
	details: [
		'Add a List card from the dock’s node picker or with “Add list” in ⌘K, then choose a ready-made list, one you have, or make your own. The ready-made one is every console, computer and arcade game LaunchBox knows, about 175,000 of them.',
		'To make your own, paste one item on each line (Title — creator — year) or rows copied from a spreadsheet, or open a CSV file, such as an export from Letterboxd, IMDb or Goodreads. Dropping a CSV or TSV file on a board makes a list of it too. Columns called title, director, author, artist, year, rating, cover or link are understood; others that repeat a few values, like a genre or a country, become filters.',
		'Filters narrow a list by its fields, years and rating. Click a choice for only those, again to leave them out. “Keep this as a list of its own” saves what they show under another name, and the list you started from goes back to how it was.',
		'Drop a List card on a backlog and the whole list goes in as one collection. Every list is also in the menus of backlogs, randomizers and rankings, on every board. Or drag single covers from the card to a backlog.',
		'A list keeps its stamps and tiers when its filters change. Items added again keep theirs too.',
		'Lists are kept in your vault, however long they are: the items are in a file beside it, or on the server for a ready-made one. Below, delete the ones you no longer need.',
		'For something you work through in order and tick off, use a syllabus instead.',
		'Turning this off takes the card out of the dock and ⌘K and its lists out of other cards’ menus. Cards on your boards keep showing, and your lists stay in your vault.',
	],
	icon: ListFilter,
	version: '0.1.0',
	author: 'Lifeboard',
	nodes: [defineNode(listNodeDefinition)],
	fileImports: [listFileImport],
	settings: { title: 'Your lists', Component: ListSettings },
	usedFiles: () => Object.values(savedLists.get()).flatMap((list) => fileOf(list.from) ?? []),
}
