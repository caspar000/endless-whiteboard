import {
	createShapePropsMigrationIds,
	createShapePropsMigrationSequence,
	type NodeDefinition,
	titleCase,
} from '@lifeboard/node-kit'
import { openContextMenu, T } from '@lifeboard/canvas'
import { Sparkle } from 'lucide-react'
import { SKILL_TYPE, type SkillNodeProps, type SkillShape } from '../board'
import { makeItemId } from '../ids'
import { openNode } from '../sources'
import { SkillComponent } from './SkillComponent'
import { hexOutline } from '../hex/outline'
import { getLayoutConfig } from '../tree/layoutConfig'
import { hexagonsShown } from '../treePrefs'

export const SKILL_SIZE = 150

/**
 * A click waits this long, in ms, for a second one. Opened at once, a skill's panel would land on the nodes
 * at the right of the board, and take the second click. Shorter than the longest double-click, which would
 * be felt on every click.
 */
const SECOND_CLICK = 250
let opening: ReturnType<typeof setTimeout> | undefined

/**
 * How big a skill node of this kind is drawn: the middle of the tree large, like the class portrait
 * at the middle of Path of Exile's tree; a pillar, the root of one area of life, bigger than a skill
 * node. The middle is You on Mastery and the node a view starts from (`start`) on any other tree, so
 * every tree's root is as big as You. From the layout settings (tree/layoutConfig.ts).
 */
export function sizeOfKind(kind: string, start = false): number {
	const c = getLayoutConfig()
	return Math.max(1, start || kind === 'mastery' ? c.masterySize : kind === 'pillar' ? c.pillarSize : c.skillSize)
}

const versions = createShapePropsMigrationIds(SKILL_TYPE, { AddIcon: 1, AddPicture: 2 })

/** One perk on a skill tree (docs/skill-tree-plan.md, "Trees and skill nodes"). */
export const skillNodeDefinition: NodeDefinition<SkillNodeProps> = {
	type: SKILL_TYPE,
	label: 'Skill node',
	icon: '✦',
	toolbarIcon: Sparkle,
	props: {
		nodeId: T.string,
		treeId: T.string,
		name: T.string,
		kind: T.string,
		sector: T.string,
		ring: T.string,
		requires: T.string,
		icon: T.string,
		picture: T.string,
	},
	migrations: createShapePropsMigrationSequence({
		sequence: [
			{
				id: versions.AddIcon,
				up(props) {
					props.icon = ''
				},
			},
			{
				id: versions.AddPicture,
				up(props) {
					props.picture = ''
				},
			},
		],
	}),
	defaultProps: () => ({
		nodeId: '',
		treeId: '',
		name: '',
		kind: 'skill',
		sector: '',
		ring: '',
		requires: '',
		icon: '',
		picture: '',
	}),
	onCreate: ({ shape }) => (shape.props.nodeId ? null : { nodeId: makeItemId(shape.props.name || 'skill') }),
	defaultSize: { w: SKILL_SIZE, h: SKILL_SIZE },
	aspectRatioLocked: true,
	// A disc: arrows end on its circle, the same distance from its middle whichever way they come in.
	outline: (shape) => ({ cx: shape.props.w / 2, cy: shape.props.h / 2, r: Math.min(shape.props.w, shape.props.h) / 2 }),
	indicator: (shape) => (hexagonsShown() ? hexOutline(shape.props, shape.props.kind === 'keystone') : null),
	// In hexagons a node is only its label, hidden from afar: the page draws that faster than it can be read back.
	gpu: () => !hexagonsShown(),
	// The maze is a locked structure: dragging a skill node leaves it where the layout put it.
	pinned: true,
	component: SkillComponent,
	// A click opens its skill, where a source has a window for it, and a double-click its menu. Edit is in there.
	canEdit: true,
	onClick: ({ shape }) => {
		clearTimeout(opening)
		opening = setTimeout(openNode, SECOND_CLICK, (shape as unknown as SkillShape).props.nodeId)
	},
	onDoubleClick: ({ editor }) => {
		clearTimeout(opening)
		openContextMenu(editor)
		return true
	},
	agentEdits: 'A skill node is a view of its tree, and the user approves changes to a tree. Propose them with skill.tree.change.',
	getLabel: (shape) => titleCase(shape.props.name) || undefined,
}
