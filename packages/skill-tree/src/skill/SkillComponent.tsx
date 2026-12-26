import { getIconBridge, NodeEditorPopover, useAssetUrl, type NodeComponentProps } from '@lifeboard/node-kit'
import { stopEventPropagation, useValue } from '@lifeboard/canvas'
import { memo } from 'react'
import { AGGREGATE_KINDS, draftClass, type SkillNodeProps, type SkillShape } from '../board'
import { conditionFraction, TIER_AT, TIERS, type NodeStatus } from '../requirements'
import { treeStatus } from '../tree/status'
import { branchProgress, inFinishedBranch } from '../tree/branch'
import { formatFill, nodeFill, type NodeFill } from '../tree/fill'
import { getLit } from '../lit'
import { isDraftNode } from '../treeDefs'
import { getTreePrefs } from '../treePrefs'
import { SkillEditor } from './SkillEditor'

/** The ring, clockwise from the top: a circle, or a hexagon on its flat side. Its length counts as 1. */
const RINGS = { round: 'M50 6A44 44 0 0 1 50 94A44 44 0 0 1 50 6Z', hexagon: 'M50 11.9H72L94 50L72 88.1H28L6 50L28 11.9Z' }
/** The hexagon inside its ring: the disc of a round node. */
const CELL = 'M31.5 18H68.5L87 50L68.5 82H31.5L13 50Z'

/**
 * A skill on the tree: a disc whose ring shows how much of what it stands for is done (tree/fill.ts):
 * its own list ("1/25"), or everything below it, each child an equal share ("2.4%"). A node with
 * neither shows how far its requirement is met while it is available, and how far toward the next
 * mastery tier once it is unlocked (docs/skill-tree-plan.md, "States").
 */
function SkillComponentImpl({ shape, isEditing, editor }: NodeComponentProps<SkillNodeProps>) {
	const skill = shape as unknown as SkillShape
	const status = useValue(
		'lifeboard:skill-status',
		() => treeStatus(editor, shape.props.treeId).get(shape.props.nodeId) ?? null,
		[editor, shape.props.treeId, shape.props.nodeId]
	)
	const fill = useValue('lifeboard:skill-fill', () => nodeFill(editor, shape.props.nodeId), [editor, shape.props.nodeId])
	const mastery = useValue(
		'lifeboard:skill-aggregate',
		() => (AGGREGATE_KINDS.includes(shape.props.kind) ? progressBelow(editor, shape.props.nodeId) : null),
		[editor, shape.props.kind, shape.props.nodeId]
	)
	// Dashed while the import that added it is unconfirmed: the vault holds the mark, not the shape.
	const draft = useValue('lifeboard:skill-draft', () => isDraftNode(shape.props.treeId, shape.props.nodeId), [shape.props.treeId, shape.props.nodeId])
	// You and a pillar light up once anything under them is unlocked; until then they are in reach.
	const state = mastery ? (mastery.lit ? 'unlocked' : 'available') : (status?.state ?? 'locked')
	// Gold once it and everything below it is unlocked, blue while only it is.
	const done = useValue('lifeboard:skill-branch-done', () => state === 'unlocked' && inFinishedBranch(editor, shape.props.nodeId), [editor, state, shape.props.nodeId])
	const { fraction, caption } = ringOf(fill, mastery, status)
	const tier = status?.mastery.tier ?? 0
	const { Icon } = getIconBridge()
	const standing = mastery ? null : (status?.standing ?? null)
	// In quarters, so a node is drawn again when it has faded enough to see and not every day.
	const faded = standing && state === 'unlocked' ? Math.round((1 - standing.fresh) * 4) : 0
	const aside = useValue('lifeboard:skill-aside', () => getLit()?.nodeIds.has(shape.props.nodeId) === false, [shape.props.nodeId])
	const picture = useAssetUrl(shape.props.picture ?? '')
	const look = useValue('lifeboard:skill-look', () => getTreePrefs().nodeShape, [])

	const body = (
		<div className={`lb-skillnode lb-skillnode--${state}${done ? ' lb-skillnode--done' : ''} lb-skillnode--${shape.props.kind}${tier && !standing ? ` lb-skillnode--tier${tier}` : ''}${standing?.level ? ` lb-skillnode--level${standing.level}` : ''}${faded ? ` lb-skillnode--faded${faded}` : ''}${aside ? ' lb-skillnode--aside' : ''}${look === 'hexagon' ? ' lb-skillnode--hexagon' : ''}${draftClass(shape as never) || (draft ? ' lb-draft' : '')}`}>
			<svg className="lb-skillnode__ring" viewBox="0 0 100 100" aria-hidden>
				<path className="lb-skillnode__track" d={RINGS[look]} />
				{look === 'hexagon' && <path className="lb-skillnode__cell" d={CELL} />}
				{/* Not drawn at nothing: its round cap would still leave a dot at the top. */}
				{fraction > 0 && <path className="lb-skillnode__fill" d={RINGS[look]} pathLength={1} strokeDasharray={`${fraction} 1`} />}
			</svg>
			<div className={`lb-skillnode__disc${picture ? ' lb-skillnode__disc--picture' : ''}`}>
				{picture && <img className="lb-skillnode__picture" src={picture} alt="" draggable={false} />}
				{!picture && shape.props.icon && (
					<span className="lb-skillnode__icon">
						<Icon name={shape.props.icon} size={26} />
					</span>
				)}
				<span className="lb-skillnode__label">
					<span className="lb-skillnode__name">{shape.props.name || 'Unnamed Skill'}</span>
					<span className="lb-skillnode__caption">{caption}</span>
				</span>
			</div>
		</div>
	)

	if (!isEditing) return body

	return (
		// As tall as the node: the disc and its ring are drawn to fill what they are in.
		<div onPointerDown={stopEventPropagation} onTouchStart={stopEventPropagation} style={{ height: '100%', pointerEvents: 'all' }}>
			{body}
			<NodeEditorPopover shape={shape} editor={editor} width={320}>
				<SkillEditor skill={skill} editor={editor} status={status} />
			</NodeEditorPopover>
		</div>
	)
}

/** For Mastery and a pillar: the trees below it, and whether anything there is unlocked yet (tree/branch.ts). */
function progressBelow(editor: NodeComponentProps<SkillNodeProps>['editor'], nodeId: string): { trees: string; lit: boolean } {
	const { trees, unlocked } = branchProgress(editor, nodeId)
	return { trees: `${trees} ${trees === 1 ? 'tree' : 'trees'}`, lit: unlocked > 0 }
}

/**
 * The ring and its caption. Something below the node: the fill as a share ("2.4%"), since its works
 * weigh differently by the list they are on. Only a list of its own: its works ("1/25"), whether or
 * not it is unlocked yet. Neither: its requirement, then its mastery.
 */
function ringOf(fill: NodeFill | null, aggregate: { trees: string } | null, status: NodeStatus | null): { fraction: number; caption: string } {
	const fraction = fill?.fraction ?? 0
	// A skill being practised says how that stands: its share of the tree says nothing about it.
	if (!aggregate && status?.standing && status.state !== 'locked') return status.standing
	if (aggregate) return { fraction, caption: `${aggregate.trees} · ${formatFill(fraction)}` }
	if (fill?.below) return { fraction, caption: formatFill(fraction) }
	if (fill?.works) return { fraction, caption: `${fill.works.done}/${fill.works.total}` }
	return ringFor(status)
}

function ringFor(status: NodeStatus | null): { fraction: number; caption: string } {
	if (!status) return { fraction: 0, caption: 'Locked' }
	if (status.state === 'locked') return { fraction: 0, caption: 'Locked' }
	if (status.state === 'available') {
		const unmet = status.conditions.find((c) => !c.met)
		return { fraction: conditionFraction(status), caption: unmet ? `${unmet.have}/${unmet.need}` : '' }
	}
	const { count, tier, nextAt, ships } = status.mastery
	if (nextAt === null) return { fraction: 1, caption: `${TIERS[2]} · ${count}` }
	const reached = tier === 0 ? 'Unlocked' : TIERS[tier - 1]
	// Enough evidence for the next tier, but every tier also asks for one more made thing.
	if (count >= nextAt && ships < tier + 1) return { fraction: 1, caption: `${reached} · needs a Ship` }
	const from = tier === 0 ? 0 : TIER_AT[tier - 1]!
	return {
		fraction: Math.min(1, (count - from) / (nextAt - from)),
		caption: `${reached} · ${count}/${nextAt}`,
	}
}

export const SkillComponent = memo(
	SkillComponentImpl,
	(prev, next) => prev.shape === next.shape && prev.isEditing === next.isEditing
)
