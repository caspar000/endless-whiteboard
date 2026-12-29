import { getIconBridge, NodeEditorPopover, titleCase, useAssetUrl, type NodeComponentProps } from '@lifeboard/node-kit'
import { stopEventPropagation, useValue } from '@lifeboard/canvas'
import { memo, type CSSProperties } from 'react'
import { draftClass, type SkillNodeProps, type SkillShape } from '../board'
import { HexSkill } from '../hex/HexSkill'
import { treeStatus } from '../tree/status'
import { GEM, GEM_MARKS, RANK_COLOURS } from '../ranks'
import { hexagonsShown } from '../treePrefs'
import { skillLook } from './look'
import { SkillEditor } from './SkillEditor'

/** The ring, clockwise from the top. Its length counts as 1. */
const RING = 'M50 6A44 44 0 0 1 50 94A44 44 0 0 1 50 6Z'

/**
 * A skill on the tree: a disc whose ring shows how much of what it stands for is done (tree/fill.ts):
 * its own list ("1/25"), or everything below it, each child an equal share ("2.4%"). A node with
 * neither shows how far its requirement is met while it is available, and how far toward the next
 * mastery tier once it is unlocked (docs/skill-tree-plan.md, "States"). In the hexagon view it is only its
 * label: the hexagon itself is drawn with the ground under it (hex/HexGround.tsx).
 */
function SkillComponentImpl({ shape, isEditing, editor }: NodeComponentProps<SkillNodeProps>) {
	const skill = shape as unknown as SkillShape
	const { nodeId, treeId, kind } = shape.props
	const look = useValue('lifeboard:skill-look', () => skillLook(editor, { nodeId, treeId, kind }), [editor, nodeId, treeId, kind])
	const { state, done, fraction, caption, tier, rank, faded, aside, draft } = look
	const { Icon } = getIconBridge()
	const picture = useAssetUrl(shape.props.picture ?? '')
	const hexagons = useValue('lifeboard:skill-hexagons', hexagonsShown, [])

	const status = useValue('lifeboard:skill-status', () => (isEditing ? (treeStatus(editor, treeId).get(nodeId) ?? null) : null), [editor, treeId, nodeId, isEditing])
	const drafted = draftClass(shape as never) || (draft ? ' lb-draft' : '')
	const body = hexagons ? (
		<HexSkill shape={skill} look={look} picture={picture} />
	) : (
		<div className={`lb-skillnode lb-skillnode--${state}${done ? ` lb-skillnode--done lb-skillnode--${done}` : ''} lb-skillnode--${kind}${tier ? ` lb-skillnode--tier${tier}` : ''}${rank === null ? '' : ' lb-skillnode--ranked'}${faded ? ` lb-skillnode--faded${faded}` : ''}${aside ? ' lb-skillnode--aside' : ''}${drafted}`} style={rank === null ? undefined : ({ '--lb-skill-ink': RANK_COLOURS[rank] } as CSSProperties)}>
			<svg className="lb-skillnode__ring" viewBox="0 0 100 100" aria-hidden>
				<path className="lb-skillnode__track" d={RING} />
				{/* Not drawn at nothing: its round cap would still leave a dot at the top. */}
				{done === 'ink' && <circle className="lb-skillnode__finished" cx="50" cy="50" r="49" />}
				{fraction > 0 && <path className="lb-skillnode__fill" d={RING} pathLength={1} strokeDasharray={`${fraction} 1`} />}
			</svg>
			<div className={`lb-skillnode__disc${picture ? ' lb-skillnode__disc--picture' : ''}`}>
				{picture && <img className="lb-skillnode__picture" src={picture} alt="" draggable={false} />}
				{!picture && shape.props.icon && (
					<span className="lb-skillnode__icon">
						<Icon name={shape.props.icon} size={26} />
					</span>
				)}
				<span className="lb-skillnode__label">
					<span className="lb-skillnode__name">{titleCase(shape.props.name) || 'Unnamed Skill'}</span>
					<span className="lb-skillnode__caption">{caption}</span>
				</span>
			</div>
			{rank !== null && <Badge rank={rank} />}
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

/** The rank of a practised skill, at the foot of its ring. */
const Badge = ({ rank }: { rank: number }) => (
	<svg className="lb-skillnode__badge" viewBox="0 0 32 32" aria-hidden>
		<path className="lb-skillnode__gem" d={GEM} />
		<path className="lb-skillnode__mark" d={GEM_MARKS[rank]} />
	</svg>
)

export const SkillComponent = memo(
	SkillComponentImpl,
	(prev, next) => prev.shape === next.shape && prev.isEditing === next.isEditing
)
