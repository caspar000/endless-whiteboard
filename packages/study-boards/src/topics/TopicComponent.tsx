import { openAppLink, titleCase, type NodeComponentProps } from '@lifeboard/node-kit'
import { openNode, standingOf, treeGraph, getTreeDefs } from '@lifeboard/skill-tree'
import { stopEventPropagation, useValue } from '@lifeboard/canvas'
import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TopicProps } from './definition'
import { addUnder, childrenOf, setFolded, writeTopic } from './map'
import '../study.css'

/** One topic: its words, the skill and the page it stands for, and beside it what puts its branch away. */
export function TopicComponent({ shape, editor, isEditing }: NodeComponentProps<TopicProps>) {
	const { text, from, link, nodeId, level, side, folded, made } = shape.props
	const children = useValue('lifeboard:topic-children', () => childrenOf(editor, shape.id).length, [editor, shape.id])
	const alone = useValue('lifeboard:topic-chosen', () => editor.getOnlySelectedShape()?.id === shape.id && !editor.getInstanceState().isReadonly, [editor, shape.id])
	return (
		<div className={`lb-topic lb-topic--${Math.min(level, 2)}${made ? ' lb-topic--made' : ''}`} data-side={side || undefined} title={made ? 'Added by the agent, from no source' : undefined}>
			<div className="lb-topic__box">
				{nodeId && <SkillButton nodeId={nodeId} />}
				<div className="lb-topic__words">
					{isEditing ? (
						<Words
							text={text}
							onDone={(next, then) => {
								writeTopic(editor, shape.id, next)
								if (then === 'under' && editor.getShape(shape.id)) addUnder(editor, shape.id)
								else editor.setEditingShape(null)
							}}
						/>
					) : (
						<span>{text || 'Double-click to write'}</span>
					)}
					{from &&
						(link ? (
							<button type="button" className="lb-topic__from" title={`Open ${from}`} onPointerDown={stopEventPropagation} onClick={() => openAppLink(link)}>
								{from}
							</button>
						) : (
							<small className="lb-topic__from">{from}</small>
						))}
				</div>
			</div>
			{!isEditing && (alone || (children > 0 && level > 0)) && (
				<div className="lb-topic__beside" onPointerDown={stopEventPropagation}>
					{children > 0 && level > 0 && (
						<button type="button" aria-expanded={!folded} aria-label={`${folded ? 'Unfold' : 'Fold'} ${text}`} title={folded ? `Unfold (${children})` : 'Fold'} onClick={() => setFolded(editor, shape.id, !folded)}>
							{folded ? <b>{children}</b> : <Minus size={13} aria-hidden="true" />}
						</button>
					)}
					{alone && (
						<button type="button" className="lb-topic__add" aria-label={`Add a topic to ${text || 'this one'}`} title="Add a topic" onClick={() => addUnder(editor, shape.id)}>
							<Plus size={13} aria-hidden="true" />
						</button>
					)}
				</div>
			)}
		</div>
	)
}

/** How the skill stands, on a small ring. Opens its window. */
function SkillButton({ nodeId }: { nodeId: string }) {
	const { name, standing } = useValue('lifeboard:topic-skill', () => ({ name: titleCase(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.name ?? ''), standing: standingOf(nodeId) }), [nodeId])
	if (!name) return null
	const said = [name, standing?.caption].filter(Boolean).join(', ')
	return (
		<button type="button" className="lb-topic__skill" aria-label={`Open the skill ${said}`} title={said} onPointerDown={stopEventPropagation} onClick={() => openNode(nodeId)}>
			<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
				<circle cx="9" cy="9" r="7" />
				{standing && standing.fraction > 0 && <circle className="lb-topic__ring" cx="9" cy="9" r="7" pathLength={1} strokeDasharray={`${standing.fraction} 1`} transform="rotate(-90 9 9)" />}
				{standing?.met && <circle className="lb-topic__core" cx="9" cy="9" r="3.5" />}
			</svg>
		</button>
	)
}

function Words({ text, onDone }: { text: string; onDone: (text: string, then?: 'under') => void }) {
	const [value, setValue] = useState(text)
	const box = useRef<HTMLTextAreaElement>(null)
	const latest = useRef(value)
	latest.current = value
	const done = useRef(false)
	const finish = (then?: 'under') => {
		if (done.current) return
		done.current = true
		onDone(latest.current.trim(), then)
	}
	const finishLater = useRef(finish)
	finishLater.current = finish
	useEffect(() => {
		box.current?.focus({ preventScroll: true })
		box.current?.select()
	}, [])
	return (
		<textarea
			ref={box}
			aria-label="Topic"
			rows={1}
			value={value}
			onPointerDown={stopEventPropagation}
			onChange={(e) => setValue(e.target.value)}
			onBlur={() => finishLater.current()}
			onKeyDown={(e) => {
				e.stopPropagation()
				if (e.key === 'Escape') {
					latest.current = text
					finish()
				} else if (e.key === 'Enter' && !e.shiftKey) {
					e.preventDefault()
					finish()
				} else if (e.key === 'Tab' && !e.shiftKey) {
					e.preventDefault()
					finish(value.trim() ? 'under' : undefined)
				}
			}}
		/>
	)
}
