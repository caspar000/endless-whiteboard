import { useValue, type Editor } from '@lifeboard/canvas'
import { Select, getBoardBridge, useAssetUrl, type BoardPanelProps, type BoardSummary, type ExtensionPageProps } from '@lifeboard/node-kit'
import { grownFrom, isSkill, lightNodes, useOnBoard, type OnBoard } from '@lifeboard/skill-tree'
import { ChevronLeft, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addAddress, addBook, addFile, addPaper } from './add'
import { booksOn, sourceOfFile } from './boardBooks'
import { openLink, readLink } from './links'
import { openPlace, openSource, pathToSource } from './open'
import { IconButton, KIND_ICONS, KIND_NAMES, PlaceLine } from './parts'
import { missingBooks, nodeName, placesIn, teaching, unreadCitations } from './places'
import { deleteSource, editSource, librarySources, putOnBoard, SOURCE_KINDS, sourcesByTitle, type Source, type SourceKind } from './store'
import './library.css'

/** The Library's page: every source, and beside them the one chosen, with the skills it teaches. */
export default function LibraryPage(props: ExtensionPageProps) {
	return <Library {...props} />
}

/** The same beside a board, with that board's sources: those put on it, its books, and those that teach a skill on its tree. */
export function LibraryPanel({ board, path, onNavigate }: BoardPanelProps) {
	const on = useOnBoard(board)
	return <Library path={path} onNavigate={onNavigate} board={useMemo(() => ({ ...on, editor: board.editor }), [on, board.editor])} />
}

type Beside = OnBoard & { editor: Editor }

function Library({ path, onNavigate, board, boards = [], onOpenBoard }: Pick<ExtensionPageProps, 'path' | 'onNavigate'> & Partial<ExtensionPageProps> & { board?: Beside }) {
	const chosen = path.startsWith('source/') ? decodeURIComponent(path.slice(7)) : ''
	const source = useValue('lifeboard:library-chosen', () => librarySources.one(chosen), [chosen])
	const [over, setOver] = useState(false)
	// A link to a place in a source, followed from outside the app: it opens there, over the source's page.
	useEffect(() => {
		const link = readLink(`library/${path}`)
		if (!link) return
		openLink(`#/library/${path}`)
		onNavigate(pathToSource(link.sourceId))
	}, [path, onNavigate])
	const [problem, setProblem] = useState('')
	const say = (error: unknown) => setProblem(error instanceof Error ? error.message : String(error))
	const go = (id: string) => onNavigate(pathToSource(id))
	const added = (id: string) => {
		if (board) putOnBoard(id, board.id)
		go(id)
	}
	const addFiles = async (files: readonly File[]) => {
		setProblem('')
		for (const file of files) {
			try {
				added(await addFile(file))
			} catch (error) {
				say(error)
			}
		}
	}
	return (
		<div
			className={`lb-lib${source ? ' lb-lib--chosen' : ''}${over ? ' lb-lib--over' : ''}`}
			onDragOver={(e) => {
				if (!e.dataTransfer.types.includes('Files')) return
				e.preventDefault()
				setOver(true)
			}}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
			}}
			onDrop={(e) => {
				if (!e.dataTransfer.files.length) return
				e.preventDefault()
				setOver(false)
				void addFiles([...e.dataTransfer.files])
			}}
		>
			<div className="lb-lib-list">
				{!board && <h1 className="lb-sr-only">Library</h1>}
				<Add onFiles={addFiles} onAdded={added} onProblem={setProblem} />
				{problem && (
					<p className="lb-lib-problem" role="alert">
						{problem}
					</p>
				)}
				<Sources chosen={chosen} onChoose={go} {...(board ? { board } : {})} />
				<BoardBooks boards={boards} onAdded={go} {...(board ? { board } : {})} />
				{board && <FromLibrary board={board} />}
				<Missing onAdded={added} roots={board?.roots ?? ''} />
			</div>
			<div className="lb-lib-detail">{source ? <Detail key={source.id} source={source} onBack={() => onNavigate('')} boards={boards} {...(board ? { board } : {})} {...(onOpenBoard ? { onOpenBoard } : {})} /> : <p className="lb-lib-empty">Choose a source to see the skills it teaches.</p>}</div>
		</div>
	)
}

function Add({ onFiles, onAdded, onProblem }: { onFiles: (files: readonly File[]) => void; onAdded: (id: string) => void; onProblem: (problem: string) => void }) {
	const input = useRef<HTMLInputElement>(null)
	const [form, setForm] = useState<'' | 'link' | 'paper'>('')
	const [text, setText] = useState('')
	const [busy, setBusy] = useState(false)
	const submit = async () => {
		if (!text.trim() || busy) return
		setBusy(true)
		onProblem('')
		try {
			onAdded(form === 'paper' ? addPaper(text.trim()) : await addAddress(text))
			setText('')
			setForm('')
		} catch (error) {
			onProblem(error instanceof Error ? error.message : String(error))
		} finally {
			setBusy(false)
		}
	}
	return (
		<div className="lb-lib-add">
			<div className="lb-lib-actions">
				<button type="button" className="lb-btn lb-btn--primary" onClick={() => input.current?.click()}>
					<Plus size={15} aria-hidden="true" /> Add a file
				</button>
				<button type="button" className="lb-btn" aria-pressed={form === 'link'} onClick={() => setForm(form === 'link' ? '' : 'link')}>
					Video or article
				</button>
				<button type="button" className="lb-btn" aria-pressed={form === 'paper'} onClick={() => setForm(form === 'paper' ? '' : 'paper')}>
					Paper book
				</button>
			</div>
			<input
				ref={input}
				type="file"
				hidden
				multiple
				accept=".pdf,.epub,.mobi,.azw3,.fb2,.cbz,.cbr,video/*"
				aria-label="Book or video files"
				onChange={(e) => {
					const files = [...(e.target.files ?? [])]
					e.target.value = ''
					onFiles(files)
				}}
			/>
			{form && (
				<form
					onSubmit={(e) => {
						e.preventDefault()
						void submit()
					}}
				>
					<input autoFocus aria-label={form === 'link' ? 'Link to a video or an article' : 'Title of the book'} placeholder={form === 'link' ? 'https://' : 'Its title'} value={text} onChange={(e) => setText(e.target.value)} />
					<button type="submit" className="lb-btn" disabled={busy}>
						{busy ? 'Adding…' : 'Add'}
					</button>
				</form>
			)}
		</div>
	)
}

const GROUPS: Record<SourceKind, string> = { book: 'Books', paper: 'On paper', video: 'Videos', article: 'Articles' }

/** A board's sources: put there, lying there as a book, or teaching one of its skills. */
const sourcesOn = ({ id, roots, editor }: Beside): Source[] => {
	const teaches = teaching(roots)
	const files = new Set(booksOn(editor).map((b) => b.fileSrc))
	return sourcesByTitle().filter((s) => s.boards.includes(id) || teaches.has(s.id) || (s.fileSrc && files.has(s.fileSrc)))
}

/** The books on this board, or on every open one, that the Library doesn't have. */
function BoardBooks({ board, boards, onAdded }: { board?: Beside; boards: readonly BoardSummary[]; onAdded: (id: string) => void }) {
	const books = useValue(
		'lifeboard:library-board-books',
		() => {
			const open = board ? [board] : boards.flatMap(({ id }) => ({ id, editor: getBoardBridge()?.editorFor(id) }))
			const found = new Map<string, { book: ReturnType<typeof booksOn>[number]; on: string[] }>()
			for (const { id, editor } of open) {
				for (const book of editor ? booksOn(editor) : []) {
					if (sourceOfFile(book.fileSrc)) continue
					const before = found.get(book.fileSrc)
					if (before) before.on.push(id)
					else found.set(book.fileSrc, { book, on: [id] })
				}
			}
			return [...found.values()]
		},
		[board, boards]
	)
	if (!books.length) return null
	const add = ({ book, on }: (typeof books)[number]) => {
		const id = addBook(book)
		for (const boardId of on) putOnBoard(id, boardId)
		return id
	}
	return (
		<section>
			<h2>{board ? 'Books on this board' : 'Books on your open boards'}</h2>
			{books.map((found) => {
				const title = found.book.title || found.book.fileName
				return (
					<div key={found.book.fileSrc} className="lb-lib-missing lb-lib-missing--book">
						<span>
							<b title={title}>{title}</b>
							{found.book.author && <small>{found.book.author}</small>}
						</span>
						<button type="button" className="lb-btn" aria-label={`Add ${title} to the Library`} onClick={() => onAdded(add(found))}>
							<Plus size={14} aria-hidden="true" /> Add
						</button>
					</div>
				)
			})}
			{books.length > 1 && (
				<button type="button" className="lb-lib-link" onClick={() => books.forEach(add)}>
					Add all {books.length}
				</button>
			)}
		</section>
	)
}

/** A source you have already, for this board too. */
function FromLibrary({ board }: { board: Beside }) {
	const others = useValue(
		'lifeboard:library-others',
		() => {
			const here = new Set(sourcesOn(board).map((s) => s.id))
			return sourcesByTitle().filter((s) => !here.has(s.id))
		},
		[board]
	)
	if (!others.length) return null
	return (
		<Select aria-label="Put a source from your Library on this board" value="" onChange={(value) => putOnBoard(value, board.id)}>
			<option value="" disabled>
				Add one from your Library
			</option>
			{others.map((s) => (
				<option key={s.id} value={s.id}>
					{s.title}
				</option>
			))}
		</Select>
	)
}

function Sources({ chosen, onChoose, board }: { chosen: string; onChoose: (id: string) => void; board?: Beside }) {
	const [query, setQuery] = useState('')
	const sources = useValue(
		'lifeboard:library-list',
		() => {
			const want = query.trim().toLowerCase()
			return (board ? sourcesOn(board) : sourcesByTitle()).filter((s) => !want || `${s.title} ${s.author}`.toLowerCase().includes(want))
		},
		[query, board]
	)
	const none = useValue('lifeboard:library-none', () => (board ? sourcesOn(board) : librarySources.all()).length === 0, [board])
	if (none) return <p className="lb-lib-empty">{board ? 'No sources for this board yet. Those that teach a skill on its tree come here by themselves, and so do the ones you add here.' : 'Add the books, videos and articles you learn from. Books open at the pages a skill is taught on.'}</p>
	return (
		<>
			<input type="search" aria-label="Find a source" placeholder="Find a source" value={query} onChange={(e) => setQuery(e.target.value)} />
			{SOURCE_KINDS.map((kind) => {
				const of = sources.filter((s) => s.kind === kind)
				if (!of.length) return null
				const Icon = KIND_ICONS[kind]
				return (
					<section key={kind}>
						<h2>{GROUPS[kind]}</h2>
						{of.map((s) => (
							<button key={s.id} type="button" className="lb-lib-source" aria-current={s.id === chosen ? 'true' : undefined} onClick={() => onChoose(s.id)}>
								<Icon size={16} aria-hidden="true" />
								<span>
									<b>{s.title}</b>
									{s.author && <small>{s.author}</small>}
								</span>
							</button>
						))}
					</section>
				)
			})}
			{!sources.length && <p className="lb-lib-empty">Nothing by that name.</p>}
		</>
	)
}

/** Books your syllabi cite that the Library doesn't have, and citations it can't make out. */
function Missing({ onAdded, roots }: { onAdded: (id: string) => void; roots: string }) {
	const { books, unread, sources } = useValue('lifeboard:library-missing', () => ({ books: missingBooks(roots), unread: roots ? [] : unreadCitations(), sources: sourcesByTitle().filter((s) => s.kind === 'book' || s.kind === 'paper') }), [roots])
	const [all, setAll] = useState(false)
	return (
		<>
			{books.length > 0 && (
				<section>
					<h2>{roots ? 'Cited for these skills' : 'Cited in your syllabi'}</h2>
					{(all ? books : books.slice(0, 8)).map(({ name, count }) => (
						<div key={name} className="lb-lib-missing">
							<span>
								<b>{name}</b>
								<small>
									{count} {count === 1 ? 'place' : 'places'}
								</small>
							</span>
							<Select
								aria-label={`What ${name} is`}
								value=""
								onChange={(id) => {
									if (id === 'paper') return onAdded(addPaper(name))
									const source = librarySources.one(id)
									if (source) editSource(id, { names: [...source.names, name] })
									onAdded(id)
								}}
							>
								<option value="" disabled>
									Which book?
								</option>
								<option value="paper">Add it as a paper book</option>
								{sources.map((s) => (
									<option key={s.id} value={s.id}>
										{s.title}
									</option>
								))}
							</Select>
						</div>
					))}
					{books.length > 8 && (
						<button type="button" className="lb-lib-link" onClick={() => setAll(!all)}>
							{all ? 'Show fewer' : `All ${books.length}`}
						</button>
					)}
				</section>
			)}
			{unread.length > 0 && (
				<details>
					<summary>
						{unread.length} {unread.length === 1 ? 'citation' : 'citations'} the Library can’t read
					</summary>
					<p className="lb-lib-dim">Write them as “The break (Card College 1, ch. 1, p. 28)” in the syllabus, or link the skill to its page yourself.</p>
					<ul>
						{unread.slice(0, 100).map((u) => (
							<li key={u.itemId}>{u.title}</li>
						))}
					</ul>
				</details>
			)}
		</>
	)
}

/* ------------------------------------------------------------------------------------------ a source */

function Detail({ source, onBack, board, boards, onOpenBoard }: { source: Source; onBack: () => void; board?: OnBoard; boards: readonly BoardSummary[]; onOpenBoard?: (id: string) => void }) {
	const roots = board?.roots ?? ''
	const places = useValue('lifeboard:library-teaches', () => placesIn(source.id).filter((p) => !roots || grownFrom(roots).has(p.nodeId)), [source.id, roots])
	const skills = new Set(places.map((p) => p.nodeId)).size
	const cover = useAssetUrl(source.coverSrc)
	const [deleting, setDeleting] = useState(false)
	const [shown, setShown] = useState(50)
	const [said, setSaid] = useState('')
	const book = source.kind === 'book' || source.kind === 'paper'
	const showOnTree = async () => {
		const nodes = new Set(places.map((p) => p.nodeId))
		lightNodes(source.title, nodes)
		const boards = getBoardBridge()
		const open = (await boards?.list())?.find((b) =>
			boards!
				.editorFor(b.id)
				?.getCurrentPageShapes()
				.some((s) => isSkill(s) && nodes.has(s.props.nodeId))
		)
		if (open) void boards!.open(open.id)
		else setSaid('Open a board that shows the tree. Its skills from this source stand out until you put them back.')
	}
	return (
		<div className="lb-lib-source-page">
			<button type="button" className="lb-lib-back" onClick={onBack}>
				<ChevronLeft size={16} aria-hidden="true" /> All sources
			</button>
			<header>
				{cover && <img src={cover} alt="" />}
				<div>
					<span className="lb-lib-dim">{KIND_NAMES[source.kind]}</span>
					<Field label="Title" value={source.title} onChange={(title) => title && editSource(source.id, { title })} large />
					<Field label="Author" value={source.author} onChange={(author) => editSource(source.id, { author })} />
					<div className="lb-lib-actions">
						{source.kind !== 'paper' && (
							<button type="button" className="lb-btn lb-btn--primary" onClick={() => openSource(source)}>
								Open
							</button>
						)}
						{source.kind === 'paper' && <FileButton source={source} />}
						{places.length > 0 && (
							<button type="button" className="lb-btn" onClick={() => void showOnTree()}>
								Show its skills on the tree
							</button>
						)}
					</div>
					{said && <p role="status">{said}</p>}
				</div>
			</header>

			{book && (
				<section>
					<h2>How it is cited</h2>
					<Field label="Other names for it in your syllabi, with commas between" value={source.names.join(', ')} onChange={(text) => editSource(source.id, { names: text.split(',').map((n) => n.trim()).filter(Boolean) })} />
					{source.kind === 'book' && source.format === 'pdf' && <Pages source={source} />}
				</section>
			)}

			<section>
				<h2>
					{skills === 1 ? 'Teaches 1 skill' : `Teaches ${skills} skills`}
					{board && ' on this board'}
				</h2>
				{places.slice(0, shown).map((place) => (
					<PlaceLine key={place.id} place={place} title={nodeName(place.nodeId)} onOpen={() => openPlace(place)} />
				))}
				{places.length > shown && (
					<button type="button" className="lb-lib-link" onClick={() => setShown(shown + 200)}>
						Show more
					</button>
				)}
				{!places.length && <p className="lb-lib-empty">{source.kind === 'paper' ? 'Link a skill to it from the skill’s own window.' : 'Open it, go to where a skill is taught, and link that place to the skill. You can also do it from the skill’s own window.'}</p>}
			</section>

			{board
				? source.boards.includes(board.id) && (
						<section>
							<h2>On this board</h2>
							<p className="lb-lib-dim">{places.length ? 'You put it here. It stays in this list without, for the skills it teaches.' : 'You put it here.'}</p>
							<div className="lb-lib-actions">
								<button type="button" className="lb-btn" onClick={() => putOnBoard(source.id, board.id, false)}>
									Take it off this board
								</button>
							</div>
						</section>
					)
				: boards.some((b) => source.boards.includes(b.id)) && (
						<section>
							<h2>On your boards</h2>
							{boards
								.filter((b) => source.boards.includes(b.id))
								.map((b) => (
									<div key={b.id} className="lb-lib-row">
										<button type="button" className="lb-lib-link" onClick={() => onOpenBoard?.(b.id)}>
											{b.name}
										</button>
										<IconButton label={`Take it off ${b.name}`} onClick={() => putOnBoard(source.id, b.id, false)}>
											<X size={14} aria-hidden="true" />
										</IconButton>
									</div>
								))}
						</section>
					)}

			<section>
				<label className="lb-lib-switch">
					<input type="checkbox" className="lb-switch" role="switch" checked={source.read} onChange={(e) => editSource(source.id, { read: e.target.checked })} />
					The agent may read it
				</label>
				<div className="lb-lib-actions">
					{deleting ? (
						<>
							<span>Delete it and its links? Your skills and their notes stay.</span>
							<button
								type="button"
								className="lb-btn lb-btn--danger"
								onClick={() => {
									deleteSource(source.id)
									onBack()
								}}
							>
								Delete
							</button>
							<button type="button" className="lb-btn lb-btn--ghost" onClick={() => setDeleting(false)}>
								Keep it
							</button>
						</>
					) : (
						<button type="button" className="lb-btn lb-btn--ghost" onClick={() => setDeleting(true)}>
							Delete from the Library
						</button>
					)}
				</div>
			</section>
		</div>
	)
}

function FileButton({ source }: { source: Source }) {
	const input = useRef<HTMLInputElement>(null)
	const [problem, setProblem] = useState('')
	return (
		<>
			<button type="button" className="lb-btn" onClick={() => input.current?.click()}>
				Add its file
			</button>
			<input
				ref={input}
				type="file"
				hidden
				aria-label="Its file"
				onChange={(e) => {
					const file = e.target.files?.[0]
					if (file) addFile(file, source.id).catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
				}}
			/>
			{problem && (
				<p className="lb-lib-problem" role="alert">
					{problem}
				</p>
			)}
		</>
	)
}

/** A page's printed number is seldom its place in the file: one pair of the two sets them all. */
function Pages({ source }: { source: Source }) {
	const [printed, setPrinted] = useState(String(Math.max(1, 1 - source.offset)))
	const [file, setFile] = useState(String(Math.max(1, 1 - source.offset) + source.offset))
	const keep = (p: string, f: string) => {
		if (/^\d+$/.test(p) && /^\d+$/.test(f)) editSource(source.id, { offset: Number(f) - Number(p) })
	}
	return (
		<div className="lb-lib-pages">
			<span>The page with</span>
			<input aria-label="Number printed on the page" inputMode="numeric" value={printed} onChange={(e) => (setPrinted(e.target.value), keep(e.target.value, file))} />
			<span>printed on it is page</span>
			<input aria-label="Page of the file" inputMode="numeric" value={file} onChange={(e) => (setFile(e.target.value), keep(printed, e.target.value))} />
			<span>of the file{source.pageCount ? `, which has ${source.pageCount}` : ''}.</span>
		</div>
	)
}

/** Text kept when you leave it. */
function Field({ label, value, onChange, large }: { label: string; value: string; onChange: (value: string) => void; large?: boolean }) {
	const [text, setText] = useState<string | null>(null)
	const keep = () => {
		if (text !== null && text.trim() !== value) onChange(text.trim())
		setText(null)
	}
	return (
		<label className={`lb-lib-field${large ? ' lb-lib-field--large' : ''}`}>
			<span>{label}</span>
			<input value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
		</label>
	)
}
