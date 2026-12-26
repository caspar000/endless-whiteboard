import { useValue, type Editor } from '@lifeboard/canvas'
import { generatedCover, matchesSearch, setDraggedItem, sourceKey, useItemCover, type NodeComponentProps, type SourceEntry } from '@lifeboard/node-kit'
import { Pencil, Plus, SlidersHorizontal, X } from 'lucide-react'
import { memo, useEffect, useId, useMemo, useState, type FormEvent, type SyntheticEvent } from 'react'
import { describe } from './filter'
import type { ListFilter, ListInfo } from './format'
import { filterOf, indexOf, noteOf, serverLists } from './library'
import { ListFilters } from './ListFilters'
import { KINDS, fileOf, type KindId, type SavedList } from './model'
import { idOf, withItems } from './own'
import { parseFile, parseText, type Parsed } from './parse'
import { LIST_TYPE, type ListProps } from './props'
import { LISTS_SOURCE_ID, entriesOf, watchList } from './source'
import { changeItems, copyList, filterList, makeList, renameList, savedLists, setKind, takeServerList } from './store'

/** Clicks on the card's controls are the card's, not the canvas's: no select, no drag. */
const swallow = (e: SyntheticEvent) => e.stopPropagation()

/** How many items show, and how many more at a time. */
const SHOWN = 18

/** While a field on the card has the focus, the board's own keys stand aside. */
function useTyping(editor: Editor, id: string) {
	const [typing, setTyping] = useState(false)
	useEffect(() => {
		if (!typing) return
		editor.addOpenMenu(id)
		return () => {
			editor.deleteOpenMenu(id)
		}
	}, [editor, id, typing])
	return {
		onPointerDown: swallow,
		onKeyDown: swallow,
		onFocus: (e: SyntheticEvent) => setTyping(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement),
		onBlur: () => setTyping(false),
	}
}

function Cover({ entry, shape }: { entry: SourceEntry; shape: 'square' | 'poster' }) {
	const url = useItemCover(entry, shape)
	const [failed, setFailed] = useState('')
	return <img className="lb-backlog__art" src={failed === url ? generatedCover(entry, shape) : url} alt="" draggable={false} loading="lazy" onError={() => setFailed(url)} />
}

const kindIdOf = (list: SavedList): KindId => (Object.keys(KINDS) as KindId[]).find((id) => KINDS[id].noun === list.kind.noun) ?? 'items'

function KindSelect({ value, onChange }: { value: KindId; onChange: (kind: KindId) => void }) {
	return (
		<label>
			They are
			<select className="lb-source-select" value={value} onChange={(e) => onChange(e.target.value as KindId)}>
				{(Object.keys(KINDS) as KindId[]).map((id) => (
					<option key={id} value={id}>
						{KINDS[id].noun}
					</option>
				))}
			</select>
		</label>
	)
}

/** Items to put in a list, pasted or from a file. `onItems` answers what went wrong, or ''. */
function ItemsForm({ button, onItems }: { button: string; onItems: (parsed: Parsed, fileName: string) => Promise<string> }) {
	const [text, setText] = useState('')
	const [said, setSaid] = useState('')
	const take = async (parsed: Parsed, fileName = '') => {
		if (!parsed.items.length) return setSaid(fileName ? `Nothing in ${fileName} looks like a title.` : 'Type or paste a title first.')
		const problem = await onItems(parsed, fileName).catch(() => 'That couldn’t be saved. Try again.')
		setSaid(problem)
		if (!problem) setText('')
	}
	return (
		<>
			<textarea
				className="lb-lists__text"
				rows={4}
				aria-label="Items, one on each line"
				placeholder={'One on each line: Title — creator — year\nor rows copied from a spreadsheet, headings and all'}
				value={text}
				onChange={(e) => setText(e.target.value)}
			/>
			<div className="lb-lists__row">
				<button type="button" className="lb-backlog__btn lb-backlog__btn--primary" onClick={() => void take(parseText(text))}>
					{button}
				</button>
				<label className="lb-lists__file">
					Open a CSV file
					<input
						type="file"
						accept=".csv,.tsv,text/csv,text/tab-separated-values"
						onChange={(e) => {
							const file = e.target.files?.[0]
							e.target.value = ''
							if (file) void file.text().then((read) => take(parseFile(read), file.name))
						}}
					/>
				</label>
			</div>
			{said && (
				<span className="lb-backlog__err" role="status">
					{said}
				</span>
			)}
		</>
	)
}

/** A card with no list yet: the lists there are, the ones the server keeps, and a form to make one. */
function Chooser({ gone, onChoose }: { gone: boolean; onChoose: (listId: string) => void }) {
	const mine = useValue('lifeboard:list-choices', () => Object.values(savedLists.get()).sort((a, b) => a.name.localeCompare(b.name)), [])
	const [offered, setOffered] = useState<readonly ListInfo[]>([])
	const [name, setName] = useState('')
	const [kind, chooseKind] = useState<KindId | null>(null)
	const id = useId()
	useEffect(() => {
		let left = false
		void serverLists().then((lists) => !left && setOffered(lists))
		return () => {
			left = true
		}
	}, [])
	return (
		<div className="lb-lists__choose">
			{gone && <strong>This list was deleted. Choose another.</strong>}
			{offered.length > 0 && (
				<section>
					<h4>Ready-made</h4>
					{offered.map((list) => (
						<button key={list.id} type="button" className="lb-lists__offer" onClick={() => onChoose(takeServerList(list).listId)}>
							<strong>{list.name}</strong>
							<span>{list.about}</span>
						</button>
					))}
				</section>
			)}
			{mine.length > 0 && (
				<section>
					<h4>
						<label htmlFor={id}>One you have</label>
					</h4>
					<select id={id} className="lb-source-select" value="" onChange={(e) => onChoose(e.target.value)}>
						<option value="" disabled>
							Choose a list…
						</option>
						{mine.map((list) => (
							<option key={list.listId} value={list.listId}>
								{list.name}
							</option>
						))}
					</select>
				</section>
			)}
			<section>
				<h4>Make your own</h4>
				<div className="lb-lists__pair">
					<label>
						Name
						<input type="text" maxLength={60} placeholder="Films to see" value={name} onChange={(e) => setName(e.target.value)} />
					</label>
					<KindSelect value={kind ?? 'items'} onChange={chooseKind} />
				</div>
				<ItemsForm
					button="Make the list"
					onItems={async (parsed, fileName) => {
						const list = await makeList(name || fileName.replace(/\.[^.]+$/, ''), kind ?? parsed.kind ?? 'items', parsed.items)
						onChoose(list.listId)
						return ''
					}}
				/>
			</section>
		</div>
	)
}

/** The filters, and a way to keep what they show as a list of its own. */
function FilterPanel({ list, onSaved }: { list: SavedList; onSaved: (listId: string) => void }) {
	const { index, filter } = useValue('lifeboard:list-filter', () => ({ index: indexOf(list.from), filter: filterOf(list) }), [list])
	// The filter the list had when this was opened, which it goes back to when this one is saved apart.
	const [before] = useState<ListFilter | undefined>(list.filter)
	const [name, setName] = useState('')
	if (!index) return null
	const saveApart = (e: FormEvent) => {
		e.preventDefault()
		const copy = copyList(list, name)
		filterList(list.listId, before)
		onSaved(copy.listId)
	}
	return (
		<div className="lb-backlog__panel">
			<ListFilters index={index} filter={filter} onChange={(next) => filterList(list.listId, next)} />
			<form className="lb-lists__save" onSubmit={saveApart}>
				<label>
					Keep this as a list of its own
					<input type="text" maxLength={60} placeholder={`${list.name}, filtered`} value={name} onChange={(e) => setName(e.target.value)} />
				</label>
				<button type="submit" className="lb-backlog__btn lb-backlog__btn--primary" disabled={!name.trim()}>
					Save
				</button>
			</form>
		</div>
	)
}

function Shown({ list, onChoose }: { list: SavedList; onChoose: (listId: string) => void }) {
	const { listId } = list
	const own = fileOf(list.from) !== null
	const { entries, note, under, ready } = useValue(
		'lifeboard:list-shown',
		() => {
			const index = indexOf(list.from)
			return { entries: entriesOf(listId), note: noteOf(list), under: index ? describe(filterOf(list), index) : '', ready: !!index }
		},
		[list]
	)
	const [open, setOpen] = useState<'filters' | 'add' | null>(null)
	const [renaming, setRenaming] = useState(false)
	const [query, setQuery] = useState('')
	const [shown, setShown] = useState(SHOWN)
	const found = useMemo(() => (query.trim() ? entries.filter((entry) => matchesSearch(entry, query)) : entries), [entries, query])
	const toggle = (panel: 'filters' | 'add') => setOpen(open === panel ? null : panel)
	// Posters and book covers whole. A game's picture is a screenshot as often as a box.
	const shape = own && list.kind.shape !== 'square' ? 'poster' : 'square'
	return (
		<>
			<header className="lb-backlog__head">
				{renaming ? (
					<input
						className="lb-backlog__name-input"
						defaultValue={list.name}
						maxLength={60}
						aria-label="List name"
						autoFocus
						onFocus={(e) => e.currentTarget.select()}
						onKeyDown={(e) => {
							if (e.key === 'Escape') e.currentTarget.value = list.name
							if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
						}}
						onBlur={(e) => {
							renameList(listId, e.currentTarget.value)
							setRenaming(false)
						}}
					/>
				) : (
					<button type="button" className="lb-backlog__name" title="Rename" onClick={() => setRenaming(true)}>
						<span>{list.name}</span>
						<Pencil size={12} aria-hidden className="lb-backlog__pen" />
					</button>
				)}
				<span className="lb-backlog__grow" />
				<span className="lb-backlog__count">
					{entries.length.toLocaleString('en')} {entries.length === 1 ? list.kind.one : list.kind.noun}
				</span>
				{ready && (
					<button type="button" className="lb-backlog__icon" aria-label="Filters" title="Filters" aria-expanded={open === 'filters'} onClick={() => toggle('filters')}>
						<SlidersHorizontal size={16} aria-hidden />
					</button>
				)}
				{own && (
					<button type="button" className="lb-backlog__icon" aria-label="Add to the list" title="Add to the list" aria-expanded={open === 'add'} onClick={() => toggle('add')}>
						<Plus size={16} aria-hidden />
					</button>
				)}
			</header>
			{under && <span className="lb-backlog__panel-foot">{under}</span>}
			{open === 'filters' && <FilterPanel key={listId} list={list} onSaved={(copy) => (setOpen(null), onChoose(copy))} />}
			{open === 'add' && (
				<div className="lb-backlog__panel">
					<KindSelect value={kindIdOf(list)} onChange={(kind) => setKind(listId, kind)} />
					<ItemsForm button="Add" onItems={async ({ items }) => ((await changeItems(listId, (had) => withItems(had, items))) ? '' : 'This list can’t be read right now, so nothing was added.')} />
				</div>
			)}
			{(entries.length > SHOWN || query) && (
				<input
					type="search"
					className="lb-backlog__search"
					aria-label={`Search ${list.name}`}
					placeholder="Search"
					value={query}
					onChange={(e) => {
						setQuery(e.target.value)
						setShown(SHOWN)
					}}
				/>
			)}
			{found.length > 0 ? (
				<div className="lb-backlog__works" role="list" aria-label={`${list.name} items`}>
					{found.slice(0, shown).map((entry) => (
						<span
							key={entry.id}
							className="lb-backlog__work lb-lists__work"
							role="listitem"
							title={[entry.title, entry.creator, entry.year, entry.detail].filter(Boolean).join(' — ')}
							draggable
							onDragStart={(e) => {
								e.stopPropagation()
								setDraggedItem(e.dataTransfer, { entry, from: sourceKey(LISTS_SOURCE_ID, listId), via: list.name })
								e.dataTransfer.effectAllowed = 'copy'
							}}
						>
							<Cover entry={entry} shape={shape} />
							<span className="lb-backlog__work-title">{entry.title}</span>
							{own && (
								<button
									type="button"
									className="lb-backlog__remove"
									aria-label={`Remove ${entry.title}`}
									title="Remove"
									onClick={() => void changeItems(listId, (had) => had.filter((item) => String(idOf(item)) !== entry.id))}
								>
									<X size={12} aria-hidden />
								</button>
							)}
						</span>
					))}
				</div>
			) : (
				<div className="lb-backlog__empty">
					<strong>{note?.title ?? 'Nothing matches'}</strong>
					<span>{note?.hint ?? 'No title or creator has those words.'}</span>
				</div>
			)}
			{found.length > shown && (
				<button type="button" className="lb-backlog__panel-foot" onClick={() => setShown(shown + SHOWN)}>
					+{(found.length - shown).toLocaleString('en')} more
				</button>
			)}
		</>
	)
}

function ListCardImpl({ shape, editor }: NodeComponentProps<ListProps>) {
	const { listId } = shape.props
	const list = useValue('lifeboard:list', () => savedLists.one(listId), [listId])
	useEffect(() => (listId ? watchList(listId) : undefined), [listId])
	const typing = useTyping(editor, `list-${shape.id}`)
	const choose = (next: string) => editor.updateShape({ id: shape.id, type: LIST_TYPE, props: { listId: next } } as never)
	return (
		<div className={`lb-backlog lb-lists${list && fileOf(list.from) && list.kind.shape !== 'square' ? ' lb-lists--tall' : ''}`} aria-label={list?.name ?? 'List'}>
			{/* Its controls are the card's; the border around them, and the space between, still move it. */}
			<div className="lb-lists__body" {...typing} onPointerDown={(e) => (e.target as Element).closest('button, input, select, textarea, label, [draggable]') && swallow(e)}>
				{list ? <Shown key={listId} list={list} onChoose={choose} /> : <Chooser gone={!!listId} onChoose={choose} />}
			</div>
		</div>
	)
}

/** `h` is left out: auto-height writes it after every layout, and the card draws nothing from it. */
export const ListCard = memo(ListCardImpl, (prev, next) => prev.shape.id === next.shape.id && prev.shape.props.listId === next.shape.props.listId)
