import type { Extension } from '@lifeboard/node-kit'
import { LEARNING } from '@lifeboard/skill-tree'
import { Hexagon } from 'lucide-react'
import { lazy } from 'react'
import { fieldDrafts, STOPS } from './draft'
import { FIELD_PAGE, openDraft } from './open'
import { fieldOperations, findDraft } from './operations'

export const FIELDS_EXTENSION_ID = 'lifeboard.fields'

/**
 * New Field: a skill tree for a whole field, drafted from your sources (docs/learning-plan.md). A page and no
 * node types, so the server needs no part of it.
 */
export const fieldsExtension: Extension = {
	id: FIELDS_EXTENSION_ID,
	name: 'New Field',
	icon: Hexagon,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'A skill tree for a new field, drafted from your books, videos and articles and approved by you as it grows.',
	details: [
		'Name the field and choose its sources. Connected, the agent reads them and drafts the tree. It stops for you at the areas, and again at the skills of each area. It works by the same guide each time: areas are parts of the ability, and every node is a skill that gets better with practice.',
		'At each stop you can rename, move, delete and add, comment on a line, or ask for changes. What no source backs is marked as added by the agent. Without an agent you can write all of it yourself.',
		'Approving the first area makes the tree, ready to practise. The other areas get their skills one at a time, each approved the same way.',
		'It builds on the Library, the skill trees and Practice. Switched off, the trees it made stay, and drafts wait in your vault.',
	],
	nodes: [],
	stores: [fieldDrafts],
	pages: [
		{
			id: FIELD_PAGE,
			label: 'New Field',
			icon: Hexagon,
			group: LEARNING,
			Component: lazy(() => import('./FieldPage')),
			agentContext: (path) => {
				const draft = path ? findDraft(decodeURIComponent(path)) : undefined
				return draft ? `page: New Field, drafting ${draft.name || 'one without a name'} (${draft.id}), at ${STOPS[draft.stop].toLowerCase()}. field.read has it` : 'page: New Field, nothing chosen yet'
			},
		},
	],
	commands: [{ id: 'field.new', title: 'Start a new field', group: 'Navigate', run: () => openDraft() }],
	operations: [...fieldOperations],
}
