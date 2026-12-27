import { titleCase, type NodeComponentProps } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { memo } from 'react'
import type { EntryProps } from '../board'
import { lookOf } from '../sources'
import { hexagonsShown } from '../treePrefs'

const RING = 2 * Math.PI * 46

/**
 * An entry or a work in a tree view (docs/skill-tree-plan.md, "Rebuild"): a view of an item a source
 * puts in the tree (sources.ts), the syllabus's entries and works. An entry is a disc with its name
 * inside and a ring for how many of its works are done; a work is a smaller disc with its icon and its
 * title below.
 */
function EntryComponentImpl({ shape }: NodeComponentProps<EntryProps>) {
	const look = useValue('lifeboard:skill-entry', () => lookOf(shape.props.itemId), [shape.props.itemId])
	const hexagons = useValue('lifeboard:skill-entry-hexagons', hexagonsShown, [])
	if (!look) return <div className="lb-entry lb-entry--missing">{shape.props.itemId}</div>
	const { done, progress, icon: Icon } = look
	const title = titleCase(look.title)
	const draft = look.draft ? ' lb-draft' : ''

	// On its hexagon, which the ground draws (hex/paint.ts).
	if (hexagons) {
		return (
			<div className={`lb-hexnode lb-hexnode--item${done ? ' lb-hexnode--unlocked' : ''}`} title={title}>
				<Icon size={15} strokeWidth={2} aria-hidden />
				<span className="lb-hexnode__name">{title || 'Untitled'}</span>
				{progress && <span className="lb-hexnode__caption">{progress.done}/{progress.total}</span>}
			</div>
		)
	}

	if (shape.props.variant === 'work') {
		return (
			<div className={`lb-work${done ? ' lb-work--done' : ''}${draft}`} title={title}>
				<span className="lb-work__disc">
					<Icon size={22} strokeWidth={1.75} aria-hidden />
				</span>
				<span className="lb-work__title">{title || 'Untitled'}</span>
			</div>
		)
	}

	const fraction = progress ? (progress.total ? progress.done / progress.total : 0) : done ? 1 : 0
	return (
		<div className={`lb-entry${done ? ' lb-entry--done' : ''}${draft}`} title={title}>
			<svg className="lb-entry__ring" viewBox="0 0 100 100" aria-hidden>
				<circle className="lb-entry__track" cx="50" cy="50" r="46" />
				<circle className="lb-entry__fill" cx="50" cy="50" r="46" strokeDasharray={`${RING * fraction} ${RING}`} transform="rotate(-90 50 50)" />
			</svg>
			<div className="lb-entry__disc">
				<span className="lb-entry__title">{title || 'Untitled'}</span>
				{progress ? <span className="lb-entry__count">{progress.done}/{progress.total}</span> : <Icon className="lb-entry__icon" size={16} strokeWidth={1.75} aria-hidden />}
			</div>
		</div>
	)
}

export const EntryComponent = memo(EntryComponentImpl, (prev, next) => prev.shape === next.shape)
