import { useValue, type Editor } from '@lifeboard/canvas'
import {
	SourceSelect,
	boardIdOf,
	draggingItem,
	getDraggedItem,
	hasDraggedItem,
	matchesSearch,
	resolveItemSource,
	setDraggedItem,
	type NodeComponentProps,
	type SourceKind,
} from '@lifeboard/node-kit'
import { ArrowDown, ChevronRight, Pencil, Plus, SlidersHorizontal, X } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type SyntheticEvent } from 'react'
import { Art } from './Art'
import { ListFilters } from './lists/ListFilters'
import { describe } from './lists/filter'
import type { ListFilter, ListInfo } from './lists/format'
import { filterOf, indexOf, noteOf, offeredLists } from './lists/library'
import type { Found } from './lookup'
import { MediaSearch } from './MediaSearch'
import { addCollection, addItem, addList, addTyped, collectionKey, filterList, parseTyped, removeEntry, renameBacklog, setMedia, whereIs, type BacklogCollection, type BacklogEntry, type BacklogItem, type BacklogList, type BacklogMedia } from './model'
import type { BacklogProps } from './props'
import { BACKLOG_SOURCE_ID, entriesOfBacklog, entriesOfHolding, watchBacklog } from './source'
import { backlogOrNew, shapeDropHint, updateBacklog } from './store'

/** Clicks on the card's controls are the card's, not the canvas's: no select, no drag. */
const swallow = (e: SyntheticEvent) => e.stopPropagation()

/** Four rows of three, the last a "Show all" when there are more. */
const SHOWN = 12
/** How many of a collection's items its open panel shows, and how many more at a time. */
const PANEL_SHOWN = 12

/** Tells the board a field is open, so its own keys stand aside while you type. */
function useOpenMenu(editor: Editor, id: string, open: boolean) {
	useEffect(() => {
		if (!open) return
		editor.addOpenMenu(id)
		return () => {
			editor.deleteOpenMenu(id)
		}
	}, [editor, id, open])
}

const viaText = (via: string) => (via ? `from ${via}` : 'typed')

const MEDIA_CHOICES: { media: BacklogMedia | null; label: string }[] = [
	{ media: null, label: 'Anything' },
	{ media: 'music', label: 'Music' },
	{ media: 'film', label: 'Film' },
]

/** One item: its cover, title, creator and where it came from. Dragged out, it goes on to a ranking or another backlog. */
function ItemTile({ item, shape, onRemove }: { item: BacklogItem; shape: SourceKind['shape']; onRemove: () => void }) {
	const at = item.id.indexOf('|')
	// Typed and found ones came from no card: their id is their own.
	const from = at > 0 && !/^(typed|found)\|/.test(item.id) ? item.id.slice(0, at) : ''
	return (
		<div
			className="lb-backlog__tile"
			role="listitem"
			draggable
			onPointerDown={swallow}
			onDragStart={(e) => {
				e.stopPropagation()
				setDraggedItem(e.dataTransfer, { entry: { ...item, id: from ? item.id.slice(at + 1) : item.id }, from, via: item.via })
				e.dataTransfer.effectAllowed = 'copy'
			}}
		>
			<div className="lb-backlog__thumb">
				<Art item={item} shape={shape} />
				<button type="button" className="lb-backlog__remove" aria-label={`Remove ${item.title}`} title="Remove" onPointerDown={swallow} onClick={onRemove}>
					<X size={12} aria-hidden />
				</button>
			</div>
			<span className="lb-backlog__cap">
				<span className="lb-backlog__title" title={item.title}>
					{item.title}
				</span>
				{item.creator && <span className="lb-backlog__creator">{item.creator}</span>}
				<span className="lb-backlog__via">{viaText(item.via)}</span>
			</span>
		</div>
	)
}

/** A collection or a list, as its tile and its open panel say it. Read reactively. */
function infoOf(holding: BacklogCollection | BacklogList) {
	const entries = entriesOfHolding(holding)
	if (holding.kind === 'list') {
		const index = indexOf(holding.id)
		return {
			name: holding.name,
			kind: holding.of,
			// A list with nothing in it says why: it is being fetched, or its filters leave nothing.
			empty: noteOf(holding).title,
			under: (index && describe(filterOf(holding), index)) || 'the whole list',
			entries,
		}
	}
	const { name, kind, type } = resolveItemSource(collectionKey(holding))
	return { name, kind, empty: type === 'source' ? 'Empty' : 'Gone', under: viaText(holding.via), entries }
}

const nameOf = (entry: BacklogEntry): string => (entry.kind === 'item' ? entry.title : entry.kind === 'list' ? entry.name : resolveItemSource(collectionKey(entry)).name)

/**
 * A whole source, kept as one square tile the size of an album's (the acceptance's "like in 2A"): its
 * first covers fanned in a stack, its name and how many it holds. Click to open it out below. A large
 * list is one too, with its filter in place of where it came from.
 */
function HoldingTile({ holding, open, onToggle, onRemove }: { holding: BacklogCollection | BacklogList; open: boolean; onToggle: () => void; onRemove: () => void }) {
	const info = useValue('lifeboard:backlog-holding', () => infoOf(holding), [holding])
	const count = `${info.entries.length.toLocaleString('en')} ${info.entries.length === 1 ? info.kind.one : info.kind.noun}`
	return (
		<div className="lb-backlog__tile lb-backlog__tile--stack" role="listitem">
			<button
				type="button"
				className="lb-backlog__thumb lb-backlog__stack"
				aria-expanded={open}
				aria-label={`${info.name}, a collection of ${count}. ${open ? 'Close' : 'Open'}`}
				onPointerDown={swallow}
				onClick={onToggle}
			>
				{info.entries.slice(0, 3).map((entry, i) => (
					<span key={entry.id} className={`lb-backlog__fan lb-backlog__fan--${i}`} aria-hidden="true">
						<Art item={entry} />
					</span>
				))}
				{info.entries.length === 0 && <span className="lb-backlog__stack-empty">{info.empty}</span>}
			</button>
			<button type="button" className="lb-backlog__remove" aria-label={`Remove ${info.name}`} title="Remove" onPointerDown={swallow} onClick={onRemove}>
				<X size={12} aria-hidden />
			</button>
			<span className="lb-backlog__cap">
				<span className="lb-backlog__title lb-backlog__title--stack" title={info.name}>
					<span>{info.name}</span>
					<ChevronRight size={14} aria-hidden className={open ? 'lb-backlog__chev lb-backlog__chev--open' : 'lb-backlog__chev'} />
				</span>
				<span className="lb-backlog__creator">{count}</span>
				<span className="lb-backlog__via" title={info.under}>
					{info.under}
				</span>
			</span>
		</div>
	)
}

/** A collection or a list opened out: its items a dozen at a time, a search through them, and a list's filters. */
function HoldingPanel({ holding, editor, id, onFilter }: { holding: BacklogCollection | BacklogList; editor: Editor; id: string; onFilter: (filter: ListFilter) => void }) {
	const info = useValue('lifeboard:backlog-panel', () => infoOf(holding), [holding])
	const list = useValue('lifeboard:backlog-panel-list', () => (holding.kind === 'list' ? { index: indexOf(holding.id), filter: filterOf(holding), note: noteOf(holding) } : null), [holding])
	const [query, setQuery] = useState('')
	const [shown, setShown] = useState(PANEL_SHOWN)
	const [filtering, setFiltering] = useState(false)
	const [typing, setTyping] = useState(false)
	useOpenMenu(editor, id, typing)
	const found = useMemo(() => (query.trim() ? info.entries.filter((entry) => matchesSearch(entry, query)) : info.entries), [info.entries, query])
	return (
		<div
			className="lb-backlog__panel"
			role="region"
			aria-label={`${info.name}: what it holds`}
			onPointerDown={swallow}
			// Typing here is not the board's: its keys stay out of it.
			onKeyDown={swallow}
			onFocus={(e) => setTyping(e.target instanceof HTMLInputElement)}
			onBlur={() => setTyping(false)}
		>
			<div className="lb-backlog__panel-head">
				<span>{info.name}</span>
				<span>{found.length.toLocaleString('en')}</span>
				{list?.index && (
					<button type="button" className="lb-backlog__btn" aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>
						<SlidersHorizontal size={12} aria-hidden /> Filters
					</button>
				)}
			</div>
			{list?.index && filtering && <ListFilters index={list.index} filter={list.filter} onChange={onFilter} />}
			{(info.entries.length > PANEL_SHOWN || query) && (
				<input
					type="search"
					className="lb-backlog__search"
					aria-label={`Search ${info.name}`}
					placeholder="Search"
					value={query}
					onChange={(e) => {
						setQuery(e.target.value)
						setShown(PANEL_SHOWN)
					}}
				/>
			)}
			<div className="lb-backlog__works">
				{found.slice(0, shown).map((entry) => (
					<span key={entry.id} className="lb-backlog__work" title={[entry.title, entry.creator, entry.detail].filter(Boolean).join(' — ')}>
						<Art item={entry} />
						<span className="lb-backlog__work-title">{entry.title}</span>
					</span>
				))}
			</div>
			{found.length === 0 && <span className="lb-backlog__panel-foot">{query && info.entries.length ? 'Nothing matches' : list ? `${list.note.title}. ${list.note.hint}` : info.empty}</span>}
			{found.length > shown && (
				<button type="button" className="lb-backlog__panel-foot" onClick={() => setShown(shown + PANEL_SHOWN)}>
					+{(found.length - shown).toLocaleString('en')} more · {info.under}
				</button>
			)}
		</div>
	)
}

/** The large lists the server has, to add whole. Nothing at all without a server that has some. */
function ListSelect({ id, onChoose }: { id: string; onChoose: (list: ListInfo) => void }) {
	const [offered, setOffered] = useState<readonly ListInfo[]>([])
	useEffect(() => {
		let gone = false
		void offeredLists().then((lists) => !gone && setOffered(lists))
		return () => {
			gone = true
		}
	}, [])
	if (!offered.length) return null
	return (
		<>
			<label htmlFor={id}>Or a large list</label>
			<select
				id={id}
				className="lb-source-select"
				value=""
				onChange={(e) => {
					const list = offered.find((l) => l.id === e.target.value)
					if (list) onChoose(list)
				}}
			>
				<option value="" disabled>
					Thousands of things at once, to filter…
				</option>
				{offered.map((list) => (
					<option key={list.id} value={list.id}>
						{list.name}: {list.about}
					</option>
				))}
			</select>
		</>
	)
}

function BacklogCardImpl({ shape, editor }: NodeComponentProps<BacklogProps>) {
	const { backlogId } = shape.props
	// The board this card is on (DARK-14): a backlog made here belongs to it.
	const boardId = boardIdOf(editor)
	const backlog = useValue('lifeboard:backlog', () => backlogOrNew(backlogId, boardId), [backlogId, boardId])
	const total = useValue(
		'lifeboard:backlog-total',
		// Each thing once, however many collections hold it; a collection counts what its source key
		// holds, so a list from before boards reads its board's (DARK-14).
		() => entriesOfBacklog(backlogId).length,
		[backlogId]
	)
	const shapeHint = useValue('lifeboard:backlog-shape-hint', () => {
		const hint = shapeDropHint.get()
		return hint?.shapeId === shape.id ? hint.label : null
	}, [shape.id])

	const [renaming, setRenaming] = useState(false)
	const [adding, setAdding] = useState(false)
	const [addError, setAddError] = useState('')
	const [showAll, setShowAll] = useState(false)
	const [openId, setOpenId] = useState<string | null>(null)
	const [dropping, setDropping] = useState<{ title: string; creator: string; via: string } | null>(null)
	const [announce, setAnnounce] = useState('')
	// Said on the card for a few seconds: something added that the backlog already held.
	const [notice, setNotice] = useState('')
	useEffect(() => {
		if (!notice) return
		const timer = setTimeout(() => setNotice(''), 4000)
		return () => clearTimeout(timer)
	}, [notice])
	const addRef = useRef<HTMLInputElement>(null)

	// Its collections keep themselves fresh while the card is shown, as their own cards would.
	useEffect(() => watchBacklog(backlogId), [backlogId])

	useOpenMenu(editor, `backlog-rename-${shape.id}`, renaming)
	useOpenMenu(editor, `backlog-add-${shape.id}`, adding)

	const change = (fn: Parameters<typeof updateBacklog>[1], said: string) => {
		updateBacklog(backlogId, fn, boardId)
		setAnnounce(said)
	}

	/**
	 * Where this backlog already has a thing, said, or '' when it is new here. In a collection it is
	 * left there: adding it again would show it twice. As an item, adding it moves it to the top.
	 */
	const already = (thing: { title: string; creator: string }): { said: string; add: boolean } | null => {
		const at = whereIs(backlog, entriesOfHolding, thing)
		if (!at) return null
		const what = `${thing.title}${thing.creator ? ` by ${thing.creator}` : ''}`
		if (at.kind === 'item') return { said: `${what} was already in ${backlog.name}: moved to the top.`, add: true }
		return { said: `${what} is already in ${backlog.name}, in ${nameOf(at)}.`, add: false }
	}

	const addLine = (line: string) => {
		const parsed = parseTyped(line)
		const had = parsed && already(parsed)
		if (had) {
			if (had.add) change((b) => addTyped(b, line), had.said)
			else setAnnounce(had.said)
			setNotice(had.said)
		} else change((b) => addTyped(b, line), `${line.split(/\s+[—–-]\s+/)[0]} added to ${backlog.name}.`)
	}

	const commitAdd = () => {
		const line = addRef.current?.value ?? ''
		if (!line.trim()) {
			setAddError('Type a title first, and “— creator” if you know it.')
			addRef.current?.focus()
			return
		}
		addLine(line)
		if (addRef.current) addRef.current.value = ''
		setAddError('')
		addRef.current?.focus()
	}

	/** A result of a search online, with its cover and year; one already here is said, as a dropped one is. */
	const addFound = (found: Found) => {
		const had = already(found)
		if (had) setNotice(had.said)
		if (had && !had.add) setAnnounce(had.said)
		else change((b) => addItem(b, { ...found, id: `found|${found.id}` }, '', found.via), had?.said ?? `${found.title} added to ${backlog.name}.`)
	}

	/* ------------------------------------------------------- a cover dragged here from another card */

	const onDragOver = (e: DragEvent) => {
		if (!hasDraggedItem(e.dataTransfer)) return
		e.preventDefault()
		e.stopPropagation()
		e.dataTransfer.dropEffect = 'copy'
		if (!dropping) {
			const peek = draggingItem()
			setDropping({ title: peek?.entry.title ?? 'This item', creator: peek?.entry.creator ?? '', via: peek?.via ?? '' })
		}
	}
	const onDrop = (e: DragEvent) => {
		setDropping(null)
		const dragged = hasDraggedItem(e.dataTransfer) ? getDraggedItem(e.dataTransfer) : null
		if (!dragged) return
		e.preventDefault()
		e.stopPropagation()
		const had = already(dragged.entry)
		if (had) setNotice(had.said)
		if (had && !had.add) setAnnounce(had.said)
		else change((b) => addItem(b, dragged.entry, dragged.from, dragged.via), had?.said ?? `${dragged.entry.title} added to ${backlog.name}.`)
	}

	/* ----------------------------------------------------------------------------- drawing */

	// Four rows of three at most, unless shown whole; the last cell then says how many more.
	const crowded = !showAll && backlog.entries.length > SHOWN
	const shown = crowded ? backlog.entries.slice(0, SHOWN - 1) : backlog.entries
	const more = backlog.entries.length - shown.length
	const open = backlog.entries.find((e): e is BacklogCollection | BacklogList => e.kind !== 'item' && e.id === openId) ?? null
	// The open collection's panel goes in after the row its tile is in.
	const openAt = open ? shown.indexOf(open) : -1
	const panelAfter = openAt < 0 ? -1 : Math.min(shown.length - 1, openAt - (openAt % 3) + 2)

	const tile = (entry: BacklogEntry, i: number) => {
		const remove = () => change((b) => removeEntry(b, entry.id), `${nameOf(entry)} removed from ${backlog.name}.`)
		const cell =
			entry.kind === 'item' ? (
				<ItemTile key={entry.id} item={entry} shape={backlog.media === 'film' ? 'poster' : 'square'} onRemove={remove} />
			) : (
				<HoldingTile key={entry.id} holding={entry} open={openId === entry.id} onToggle={() => setOpenId(openId === entry.id ? null : entry.id)} onRemove={remove} />
			)
		if (i !== panelAfter || !open) return [cell]
		const filter = (next: ListFilter) => updateBacklog(backlogId, (b) => filterList(b, open.id, next), boardId)
		return [cell, <HoldingPanel key={`panel-${open.id}`} holding={open} editor={editor} id={`backlog-panel-${shape.id}`} onFilter={filter} />]
	}

	return (
		<div
			className={`lb-backlog${backlog.media ? ` lb-backlog--${backlog.media}` : ''}${dropping || shapeHint ? ' lb-backlog--dropping' : ''}`}
			aria-label={backlog.name}
			onDragOver={onDragOver}
			onDragLeave={(e) => {
				if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropping(null)
			}}
			onDrop={onDrop}
		>
			<header className="lb-backlog__head">
				{renaming ? (
					<input
						className="lb-backlog__name-input"
						defaultValue={backlog.name}
						maxLength={32}
						aria-label="Card name"
						autoFocus
						onFocus={(e) => e.currentTarget.select()}
						onPointerDown={swallow}
						onKeyDown={(e) => {
							e.stopPropagation()
							if (e.key === 'Enter') e.currentTarget.blur()
							if (e.key === 'Escape') {
								e.currentTarget.value = backlog.name
								e.currentTarget.blur()
							}
						}}
						onBlur={(e) => {
							setRenaming(false)
							const name = e.currentTarget.value.trim()
							if (name && name !== backlog.name) change((b) => renameBacklog(b, name), `Renamed to ${name}.`)
						}}
					/>
				) : (
					<button type="button" className="lb-backlog__name" title="Rename" onPointerDown={swallow} onClick={() => setRenaming(true)}>
						<span>{backlog.name}</span>
						<Pencil size={12} aria-hidden className="lb-backlog__pen" />
					</button>
				)}
				<span className="lb-backlog__grow" />
				<span className="lb-backlog__count" title={`Items in ${backlog.name}`}>
					{total.toLocaleString('en')}
				</span>
				<button
					type="button"
					className="lb-backlog__icon"
					aria-label="Add to the backlog"
					aria-expanded={adding}
					title="Add an item or a collection"
					onPointerDown={swallow}
					onClick={() => {
						setAdding(!adding)
						setAddError('')
					}}
				>
					<Plus size={16} aria-hidden />
				</button>
			</header>

			{adding && (
				<div className="lb-backlog__add" onPointerDown={swallow}>
					<div className="lb-backlog__media" role="radiogroup" aria-label="What it holds">
						{MEDIA_CHOICES.map((c) => (
							<button
								key={c.label}
								type="button"
								role="radio"
								aria-checked={(backlog.media ?? null) === c.media}
								className="lb-backlog__media-btn"
								onClick={() => change((b) => setMedia(b, c.media), c.media ? `${backlog.name} holds ${c.label.toLowerCase()}: + searches for it online.` : `${backlog.name} holds anything.`)}
							>
								{c.label}
							</button>
						))}
					</div>
					{backlog.media ? (
						<MediaSearch id={`${shape.id}-add`} media={backlog.media} onFound={addFound} onTyped={addLine} onClose={() => setAdding(false)} />
					) : (
						<>
						<label htmlFor={`${shape.id}-add`}>Add an item</label>
						<div className="lb-backlog__add-row">
							<input
								id={`${shape.id}-add`}
								ref={addRef}
								type="text"
								autoComplete="off"
								autoFocus
								placeholder="Title — creator"
								aria-invalid={addError ? true : undefined}
								onKeyDown={(e) => {
									e.stopPropagation()
									if (e.key === 'Enter') {
										e.preventDefault()
										commitAdd()
									}
									if (e.key === 'Escape') setAdding(false)
								}}
							/>
							<button type="button" className="lb-backlog__btn lb-backlog__btn--primary" onClick={commitAdd}>
								Add
							</button>
							<button type="button" className="lb-backlog__btn" onClick={() => setAdding(false)}>
								Cancel
							</button>
						</div>
						{addError ? <span className="lb-backlog__err">{addError}</span> : <span className="lb-backlog__hint">A typed item gets a cover drawn from its title.</span>}
						</>
					)}
					<label htmlFor={`${shape.id}-collection`}>Or a whole collection</label>
					<SourceSelect
						id={`${shape.id}-collection`}
						value=""
						exclude={[BACKLOG_SOURCE_ID]}
						boardId={boardId}
						placeholder="A syllabus track, a feed, everything you liked…"
						onChange={(key) => {
							const resolved = resolveItemSource(key)
							change((b) => addCollection(b, key, resolved.source?.label ?? ''), `${resolved.name} added to ${backlog.name}.`)
						}}
					/>
					<ListSelect
						id={`${shape.id}-list`}
						onChoose={(list) => {
							change((b) => addList(b, list), `${list.name} added to ${backlog.name}.`)
							setAdding(false)
							setOpenId(list.id)
						}}
					/>
				</div>
			)}

			{backlog.entries.length === 0 ? (
				<div className="lb-backlog__empty">
					<strong>Nothing here yet</strong>
					<span>Drag a cover here from a ranking, a randomizer’s last picks or another backlog, drop a syllabus track’s card on it, or add with +.</span>
				</div>
			) : (
				<div className="lb-backlog__grid" role="list" aria-label={`${backlog.name} items`}>
					{shown.flatMap(tile)}
					{more > 0 && (
						<button type="button" className="lb-backlog__tile lb-backlog__more" onPointerDown={swallow} onClick={() => setShowAll(true)}>
							<span className="lb-backlog__thumb lb-backlog__more-thumb">
								<b>+{more}</b>
								<small>more</small>
							</span>
							<span className="lb-backlog__cap">
								<span className="lb-backlog__title">Show all</span>
								<span className="lb-backlog__creator">{backlog.entries.length} in all</span>
							</span>
						</button>
					)}
					{showAll && backlog.entries.length > SHOWN && (
						<button type="button" className="lb-backlog__tile lb-backlog__more" onPointerDown={swallow} onClick={() => setShowAll(false)}>
							<span className="lb-backlog__thumb lb-backlog__more-thumb">
								<small>Show less</small>
							</span>
						</button>
					)}
				</div>
			)}

			{(dropping || shapeHint) && (
				<div className="lb-backlog__drop" aria-hidden="true">
					<span className="lb-backlog__drop-icon">
						<ArrowDown size={18} />
					</span>
					<span className="lb-backlog__drop-text">
						<b>Drop to add to {backlog.name}</b>
						{dropping ? (
							<>
								<span>
									{dropping.title}
									{dropping.creator ? ` · ${dropping.creator}` : ''}
								</span>
								{dropping.via && <small>from {dropping.via}</small>}
							</>
						) : (
							<span>{shapeHint}, as one collection</span>
						)}
					</span>
				</div>
			)}
			{notice && <p className="lb-backlog__notice">{notice}</p>}
			<p className="lb-backlog__sr" aria-live="polite">
				{announce}
			</p>
		</div>
	)
}

/** `h` is left out: auto-height writes it after every layout, and the card draws nothing from it. */
export const BacklogCard = memo(BacklogCardImpl, (prev, next) => prev.shape.id === next.shape.id && prev.shape.props.backlogId === next.shape.props.backlogId)
