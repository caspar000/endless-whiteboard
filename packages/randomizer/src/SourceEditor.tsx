import { useValue, type Editor } from '@lifeboard/canvas'
import { Select, COVER_ASPECTS, NodeEditorPopover, boardIdOf, updateNodeProps, useSourceOptions, type NodeShape } from '@lifeboard/node-kit'
import { useEffect, useRef, useState } from 'react'
import { TYPED_KIND, TYPED_SOURCE, formatList, itemsFrom, itemsOf, joinSources, mergeList, splitSources } from './model'
import type { RandomizerProps } from './props'
import { cardSources } from './sources'

/**
 * The card's editor (a double-click, or the source button in its header): what the card shuffles,
 * and, for the typed list, the list itself.
 *
 * Sources are chosen from a menu, as many as you like, because the card doesn't know what there are: a
 * typed list is its own, the rest are whatever the enabled extensions offer in the kit's registry.
 * Changing them is an ordinary edit, so ⌘Z puts the last choice back.
 */
export function SourceEditor({ shape, editor }: { shape: NodeShape<RandomizerProps>; editor: Editor }) {
	const keys = splitSources(shape.props.source)
	const typed = keys.includes(TYPED_SOURCE)
	// Only a card that opens on its typed list opens in it: choosing the list later leaves the menu open.
	const [startsTyped] = useState(typed)
	// What this board has (DARK-14): its rankings, backlogs, stamps and feeds, never another board's.
	const options = useSourceOptions(boardIdOf(editor), keys.filter((key) => key !== TYPED_SOURCE))
	const view = useValue(
		'lifeboard:randomizer-editing',
		() => {
			const sources = cardSources(shape.props.source)
			const read = sources.parts.map((part) => ({ key: part.key, entries: part.type === 'source' ? (part.source?.entries(part.choiceId) ?? []) : null, ranked: true }))
			return { ...sources, count: itemsFrom(shape.props.items, read, (items) => items).length }
		},
		[shape.props.source, shape.props.items]
	)
	const counted = `${view.count.toLocaleString('en')} ${view.count === 1 ? view.kind.one : view.kind.noun}`

	const choose = (next: readonly string[]) => {
		const live = editor.getShape(shape.id) as NodeShape<RandomizerProps> | undefined
		if (live) updateNodeProps(editor, live, { source: joinSources(next) })
	}

	return (
		<NodeEditorPopover shape={shape} editor={editor} width={380} side="right">
			<div className="lb-rand-editor">
				<div className="lb-rand-editor__row">
					<label className="lb-rand-editor__label" htmlFor={`${shape.id}-source`}>
						Shuffle from
					</label>
					<label className="lb-rand-editor__shape">
						<span>Window</span>
						<Select
							value={shape.props.aspect ?? ''}
							aria-label="The window's shape"
							onChange={(value) => {
								const live = editor.getShape(shape.id) as NodeShape<RandomizerProps> | undefined
								if (live) updateNodeProps(editor, live, { aspect: value })
							}}
						>
							{COVER_ASPECTS.map((a) => (
								<option key={a.id} value={a.id}>
									{a.id ? a.label : 'Square (auto)'}
								</option>
							))}
						</Select>
					</label>
				</div>
				<Select multiple id={`${shape.id}-source`} className="lb-rand-editor__source" value={keys} placeholder="Choose one or more…" autoFocus={!startsTyped} onChange={choose}>
					<option value={TYPED_SOURCE}>A list I type</option>
					{options}
				</Select>
				{!(typed && keys.length === 1) && (
					<p className="lb-rand-editor__hint">
						{view.type === 'missing'
							? 'What this card shuffled is gone. Choose another source.'
							: view.more
								? `${counted} from ${view.more + 1} lists. One that is in several comes up once. Stamps you put on them stay with this card.`
								: view.type === 'source'
									? `${counted} from ${view.name}. Stamps you put on them stay with this card.`
									: 'Choose as many as you like: shelves of a ranking, backlogs, feeds, a syllabus’s works, or a list you type, which holds anything.'}
					</p>
				)}
				{typed ? (
					<TypedList shape={shape} editor={editor} autoFocus={startsTyped} />
				) : (
					<div className="lb-rand-editor__foot">
						<span />
						<button type="button" className="lb-rand-editor__done" onClick={() => editor.setEditingShape(null)}>
							Done
						</button>
					</div>
				)}
			</div>
		</NodeEditorPopover>
	)
}

/**
 * The typed list, as text: one item per line, `Title — Creator — Year`.
 *
 * Written back when you press Done, and also when editing ends any other way (a click on the board,
 * Escape, another source chosen), because a list you typed and then clicked away from is a list you
 * meant to keep. Lines are matched to what was there by title and creator, so an item keeps its cover
 * and stamps through an edit (`mergeList`).
 */
function TypedList({ shape, editor, autoFocus }: { shape: NodeShape<RandomizerProps>; editor: Editor; autoFocus: boolean }) {
	const { items } = shape.props
	const kind = TYPED_KIND
	const [text, setText] = useState(() => formatList(items))
	const latest = useRef({ text, initial: text })
	latest.current.text = text

	const save = () => {
		const { text: now, initial } = latest.current
		if (now === initial) return
		latest.current.initial = now
		const live = editor.getShape(shape.id) as NodeShape<RandomizerProps> | undefined
		if (live) updateNodeProps(editor, live, { items: mergeList(live.props.items, now) })
	}

	// Leaving the editor any way at all keeps what was typed.
	useEffect(() => save, [])

	const lines = text.split('\n').filter((line) => line.trim()).length
	const stamped = itemsOf(items, TYPED_SOURCE).filter((item) => item.stamps.length > 0).length

	return (
		<>
			<p className="lb-rand-editor__hint">One per line: Title — {kind.creator} — Year. The {kind.creator.toLowerCase()} and year can be left out.</p>
			<textarea
				id={`${shape.id}-list`}
				aria-label="The list, one per line"
				className="lb-rand-editor__text"
				value={text}
				spellCheck={false}
				autoFocus={autoFocus}
				rows={12}
				placeholder={`Low Tide Radio — Marlow Vance — 1978`}
				onChange={(e) => setText(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === 'Escape') {
						e.preventDefault()
						editor.setEditingShape(null)
					}
				}}
			/>
			<div className="lb-rand-editor__foot">
				<span className="lb-rand-editor__count">
					{lines} {lines === 1 ? kind.one : kind.noun}
					{stamped > 0 ? ` · ${stamped} stamped` : ''}
				</span>
				<button type="button" className="lb-rand-editor__done" onClick={() => editor.setEditingShape(null)}>
					Done
				</button>
			</div>
			<p className="lb-rand-editor__hint">Drop an image on the card to make it the cover of the item on show.</p>
		</>
	)
}
