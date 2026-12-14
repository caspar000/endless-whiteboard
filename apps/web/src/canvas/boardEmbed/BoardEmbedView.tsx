import {
	boardIdOf,
	updateNodeProps,
	type BoardEmbedProps,
	type BoardEmbedShape,
	type NodeComponentProps,
} from '@lifeboard/node-kit'
import { stopEventPropagation, useValue, type Editor, type TLShapeId } from '@lifeboard/canvas'
import { ArrowUpRight, LayoutDashboard, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { isSharedWithMe, type BoardMeta } from '../../boards/boardIndex'
import { BoardThumbnail } from '../../app/BoardCard'
import { BoardBadge } from '../../app/boardLook/BoardBadge'
import { embeddableBoards, getEmbedHost, useEmbedHost } from './embedHost'
import { usePhone } from '../../app/usePhone'
import { pickingEmbed } from './entered'
import { isEmbeddedEditor, liveEmbeds } from './liveBudget'
import { LiveBoard } from './LiveBoard'

/**
 * An embed as it looks on the board (docs/metaboard-plan.md): a label above the box naming the board,
 * and the board inside it, live while the budget allows (`liveBudget.ts`) and its preview picture
 * otherwise. Double-click enters it, to work on its board in place.
 */
export function BoardEmbedView({ shape, isEditing, editor }: NodeComponentProps<BoardEmbedProps>) {
	const host = useEmbedHost()
	const currentId = boardIdOf(editor)
	const current = host.boards.find((b) => b.id === currentId)
	const { boardId } = shape.props
	const board = boardId ? host.boards.find((b) => b.id === boardId) : undefined
	const active = useValue(
		'lifeboard:embed-active',
		() => editor.getHoveredShapeId() === shape.id || editor.getSelectedShapeIds().includes(shape.id),
		[editor, shape.id]
	)
	const live = useSettled(useValue('lifeboard:embed-live', () => liveEmbeds(editor).get().has(shape.id), [editor, shape.id]))

	/*
	 * Editing an embed is working inside its board (phase 3), or picking a board for it: when it has
	 * none, or after "Change board". A board that can't be shown, an embed inside an embedded board, and
	 * a phone (docs/mobile-plan.md) have nothing to enter.
	 */
	const phone = usePhone()
	const picking = useValue('lifeboard:embed-picking', () => pickingEmbed.get() === shape.id, [shape.id])
	const enterable = !!board && boardId !== currentId && !phone && !isEmbeddedEditor(editor)
	const entered = isEditing && enterable && !picking
	useEffect(() => {
		if (isEditing && boardId && !enterable && !picking) editor.setEditingShape(null)
		if (!isEditing && picking) pickingEmbed.set(null)
	}, [isEditing, boardId, enterable, picking, editor])

	// Drawn with the dock's tool, an embed is born selected and empty: go straight to picking its board.
	useEffect(() => {
		if (shape.props.boardId === '' && editor.getOnlySelectedShape()?.id === shape.id && !editor.getEditingShapeId()) {
			editor.setEditingShape(shape.id)
		}
		// Only as it first appears.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	let body
	if (isEditing && (!boardId || picking)) {
		body = <BoardPicker editor={editor} shape={shape} boards={embeddableBoards(host.boards, current)} shared={!!current && isSharedWithMe(current)} />
	} else if (!boardId) {
		body = (
			<Placeholder icon={<LayoutDashboard size={22} strokeWidth={1.5} />} title="No board yet">
				<button
					type="button"
					className="lb-embed__action"
					onPointerDown={stopEventPropagation}
					onClick={() => {
						editor.select(shape.id)
						editor.setEditingShape(shape.id)
					}}
				>
					Choose a board
				</button>
			</Placeholder>
		)
	} else if (boardId === currentId) {
		body = <Placeholder icon={<LayoutDashboard size={22} strokeWidth={1.5} />} title="This board" />
	} else if (board) {
		body = (
			<>
				<BoardThumbnail board={board} />
				{(live || entered) && <LiveBoard outer={editor} shapeId={shape.id} board={board} entered={entered} />}
			</>
		)
	} else if (current && isSharedWithMe(current)) {
		body = <Placeholder icon={<Lock size={20} strokeWidth={1.75} />} title="Private board" />
	} else if (host.loading || !current) {
		body = null
	} else {
		body = (
			<Placeholder title="Board deleted">
				<button
					type="button"
					className="lb-embed__action"
					onPointerDown={stopEventPropagation}
					onClick={() => editor.deleteShape(shape.id as TLShapeId)}
				>
					Remove
				</button>
			</Placeholder>
		)
	}

	return (
		<div className="lb-embed" data-editing={isEditing ? '' : undefined} data-entered={entered ? '' : undefined}>
			{board && boardId !== currentId && (
				<div className="lb-embed__label">
					<BoardBadge board={board} className="lb-embed__badge" />
					{entered ? (
						<span className="lb-embed__name">
							Editing {board.name}
							<span className="lb-embed__hint"> · Esc to leave</span>
						</span>
					) : phone ? (
						// Nothing to enter on a phone: its name opens the board.
						<button
							type="button"
							className="lb-embed__name lb-embed__name--link"
							onPointerDown={stopEventPropagation}
							onClick={() => host.open(board.id)}
						>
							{board.name}
						</button>
					) : (
						<span className="lb-embed__name">{board.name}</span>
					)}
					{active && !entered && !isEditing && (
						<span className="lb-embed__actions">
							{!phone && (
								<button
									type="button"
									className="lb-embed__open"
									title="Open board"
									onPointerDown={stopEventPropagation}
									onClick={() => host.open(board.id)}
								>
									Open
									<ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
								</button>
							)}
							<button
								type="button"
								className="lb-embed__open"
								title="Show another board here"
								onPointerDown={stopEventPropagation}
								onClick={() => {
									pickingEmbed.set(shape.id)
									editor.select(shape.id)
									editor.setEditingShape(shape.id)
								}}
							>
								Change
							</button>
						</span>
					)}
				</div>
			)}
			<div className="lb-embed__window">{body}</div>
		</div>
	)
}

/**
 * `wanted`, once it has held for a moment: an embed zoomed past on the way somewhere doesn't load its
 * board, and one that dips under the budget for a moment doesn't drop it.
 */
function useSettled(wanted: boolean): boolean {
	const [settled, setSettled] = useState(wanted)
	useEffect(() => {
		if (wanted === settled) return
		const timer = setTimeout(() => setSettled(wanted), wanted ? 150 : 1500)
		return () => clearTimeout(timer)
	}, [wanted, settled])
	return settled
}

function Placeholder({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
	return (
		<div className="lb-embed__placeholder">
			{icon}
			<span className="lb-embed__placeholder-title">{title}</span>
			{children}
		</div>
	)
}

/** An embed while edited: the boards it can show, searched by name, the one it shows first. */
function BoardPicker({
	editor,
	shape,
	boards,
	shared,
}: {
	editor: Editor
	shape: BoardEmbedShape
	boards: BoardMeta[]
	shared: boolean
}) {
	const [query, setQuery] = useState('')
	const [index, setIndex] = useState(0)
	const input = useRef<HTMLInputElement>(null)
	// Typing goes to the search, not the board's tool keys. Again a moment later: the palette that
	// inserted the embed hands focus back to the board as it closes, after this first runs.
	useEffect(() => {
		const focus = () => input.current?.focus()
		const frame = requestAnimationFrame(focus)
		const timer = setTimeout(focus, 80)
		return () => {
			cancelAnimationFrame(frame)
			clearTimeout(timer)
		}
	}, [])
	const matches = useMemo(() => {
		const q = query.trim().toLowerCase()
		const shown = shape.props.boardId
		const sorted = [...boards].sort((a, b) => Number(b.id === shown) - Number(a.id === shown) || b.updatedAt - a.updatedAt)
		return q ? sorted.filter((b) => b.name.toLowerCase().includes(q)) : sorted
	}, [boards, query, shape.props.boardId])

	const pick = (board: BoardMeta | undefined) => {
		if (!board) return
		editor.markHistoryStoppingPoint('embed board')
		updateNodeProps(editor, shape, { boardId: board.id })
		editor.setEditingShape(null)
	}

	const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault()
			const step = e.key === 'ArrowDown' ? 1 : -1
			setIndex((i) => Math.max(0, Math.min(matches.length - 1, i + step)))
		} else if (e.key === 'Enter') {
			e.preventDefault()
			pick(matches[index])
		}
	}

	if (shared) {
		return <Placeholder icon={<Lock size={20} strokeWidth={1.75} />} title="Only this board's owner can embed boards in it" />
	}
	return (
		<div className="lb-embed__picker" onPointerDown={stopEventPropagation}>
			<input
				ref={input}
				className="lb-embed__search"
				placeholder="Find a board to embed"
				value={query}
				onChange={(e) => {
					setQuery(e.target.value)
					setIndex(0)
				}}
				onKeyDown={onKeyDown}
			/>
			<ul className="lb-embed__list" role="listbox" aria-label="Boards">
				{matches.length === 0 && <li className="lb-embed__empty">{boards.length ? 'No board by that name' : 'No other boards here yet'}</li>}
				{matches.map((board, i) => (
					<li key={board.id} role="option" aria-selected={i === index}>
						<button
							type="button"
							className="lb-embed__option"
							data-active={i === index ? '' : undefined}
							onMouseEnter={() => setIndex(i)}
							onClick={() => pick(board)}
						>
							<BoardBadge board={board} className="lb-embed__badge" />
							<span className="lb-embed__name">{board.name}</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	)
}

/** The board's name, for tables, pickers and ⌘K's `@`. */
export function boardEmbedLabel(boardId: string): string | undefined {
	return getEmbedHost().boards.find((b) => b.id === boardId)?.name
}
