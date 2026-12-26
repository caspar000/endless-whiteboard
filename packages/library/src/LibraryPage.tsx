import { useValue } from '@lifeboard/canvas'
import { getBoardBridge, useAssetUrl, type ExtensionPageProps } from '@lifeboard/node-kit'
import { isSkill, lightNodes } from '@lifeboard/skill-tree'
import { ChevronLeft, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addAddress, addFile, addPaper } from './add'
import { openLink, readLink } from './links'
import { openPlace, openSource } from './open'
import { KIND_ICONS, KIND_NAMES, PlaceLine } from './parts'
import { missingBooks, nodeName, placesIn, unreadCitations } from './places'
import { deleteSource, editSource, librarySources, SOURCE_KINDS, sourcesByTitle, type Source, type SourceKind } from './store'
import './library.css'

/** The Library's page: every source, and beside them the one chosen, with the skills it teaches. */
export default function LibraryPage({ path, onNavigate }: ExtensionPageProps) {
	const chosen = path.startsWith('source/') ? decodeURIComponent(path.slice(7)) : ''
	const source = useValue('lifeboard:library-chosen', () => librarySources.one(chosen), [chosen])
	const [over, setOver] = useState(false)
	// A link to a place in a source, followed from outside the app: it opens there, over the source's page.
	useEffect(() => {
		const link = readLink(`library/${path}`)
		if (!link) return
		openLink(`#/library/${path}`)
		onNavigate(`source/${encodeURIComponent(link.sourceId)}`)
	}, [path, onNavigate])
	const [problem, setProblem] = useState('')
	const say = (error: unknown) => setProblem(error instanceof Error ? error.message : String(error))
	const go = (id: string) => onNavigate(`source/${encodeURIComponent(id)}`)
	const addFiles = async (files: readonly File[]) => {
		setProblem('')
		for (const file of files) {
			try {
				go(await addFile(file))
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
				<h1>Library</h1>
				<Add onFiles={addFiles} onAdded={go} onProblem={setProblem} />
				{problem && (
					<p className="lb-lib-problem" role="alert">
						{problem}
					</p>
				)}
				<Sources chosen={chosen} onChoose={go} />
				<Missing onAdded={go} />
			</div>
			<div className="lb-lib-detail">{source ? <Detail key={source.id} source={source} onBack={() => onNavigate('')} /> : <p className="lb-lib-empty">Choose a source to see the skills it teaches.</p>}</div>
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

function Sources({ chosen, onChoose }: { chosen: string; onChoose: (id: string) => void }) {
	const [query, setQuery] = useState('')
	const sources = useValue(
		'lifeboard:library-list',
		() => {
			const want = query.trim().toLowerCase()
			return sourcesByTitle().filter((s) => !want || `${s.title} ${s.author}`.toLowerCase().includes(want))
		},
		[query]
	)
	const none = useValue('lifeboard:library-none', () => librarySources.all().length === 0, [])
	if (none) return <p className="lb-lib-empty">Add the books, videos and articles you learn from. Books open at the pages a skill is taught on.</p>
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
function Missing({ onAdded }: { onAdded: (id: string) => void }) {
	const { books, unread, sources } = useValue('lifeboard:library-missing', () => ({ books: missingBooks(), unread: unreadCitations(), sources: sourcesByTitle().filter((s) => s.kind === 'book' || s.kind === 'paper') }), [])
	const [all, setAll] = useState(false)
	return (
		<>
			{books.length > 0 && (
				<section>
					<h2>Cited in your syllabi</h2>
					{(all ? books : books.slice(0, 8)).map(({ name, count }) => (
						<div key={name} className="lb-lib-missing">
							<span>
								<b>{name}</b>
								<small>
									{count} {count === 1 ? 'place' : 'places'}
								</small>
							</span>
							<select
								aria-label={`What ${name} is`}
								value=""
								onChange={(e) => {
									const id = e.target.value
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
							</select>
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

function Detail({ source, onBack }: { source: Source; onBack: () => void }) {
	const places = useValue('lifeboard:library-teaches', () => placesIn(source.id), [source.id])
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
				<h2>{skills === 1 ? 'Teaches 1 skill' : `Teaches ${skills} skills`}</h2>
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
