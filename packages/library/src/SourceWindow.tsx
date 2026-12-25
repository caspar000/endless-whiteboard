import { BookPane, type ReaderApi } from '@lifeboard/book-reader'
import { useValue } from '@lifeboard/canvas'
import { newRecordId, useAssetUrl, type ExtensionWindowProps } from '@lifeboard/node-kit'
import { ExternalLink } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addAddress, addFile } from './add'
import { sectionOf, type Block } from './article'
import { goToSource } from './open'
import { NodePicker } from './parts'
import { filePages, nodeName } from './places'
import { useArticle } from './SkillSources'
import { BLANK_LINK, editSource, libraryLinks, librarySources, type Source } from './store'
import { playerUrl, readVideo } from './video'
import './library.css'

/** A source, open where a skill is taught or as a whole. */
export default function SourceWindow({ params }: ExtensionWindowProps) {
	const source = useValue('lifeboard:library-open', () => (params.source ? librarySources.one(params.source) : undefined), [params.source])
	const key = JSON.stringify(params)
	const kind = source?.kind ?? params.kind
	if (kind === 'video') return <Video key={key} params={params} source={source} />
	if (source?.kind === 'book' && source.fileSrc) return <Book key={key} params={params} source={source} />
	if (source?.kind === 'article') return <ArticleView key={key} params={params} source={source} />
	return params.url ? <Unsaved key={key} params={params} /> : <Paper key={key} params={params} source={source} />
}

type Params = ExtensionWindowProps['params']

const Bar = ({ params, children }: { params: Params; children?: React.ReactNode }) => (
	<div className="lb-lib-bar">
		<span>
			{params.node && <b>{params.what || nodeName(params.node)}</b>}
			{params.where && <small>{params.where}</small>}
		</span>
		{children}
	</div>
)

/** Ties the place on screen to a skill. */
function LinkHere({ source, place }: { source: Source; place: () => Partial<typeof BLANK_LINK> }) {
	const [linked, setLinked] = useState('')
	useEffect(() => {
		if (!linked) return
		const timer = setTimeout(() => setLinked(''), 2500)
		return () => clearTimeout(timer)
	}, [linked])
	return (
		<>
			{linked && <small role="status">Linked to {linked}</small>}
			<NodePicker
				label="Link this place to a skill"
				onPick={(nodeId) => {
					libraryLinks.put({ ...BLANK_LINK, ...place(), id: newRecordId(), sourceId: source.id, nodeId })
					setLinked(nodeName(nodeId))
				}}
			/>
		</>
	)
}

/* --------------------------------------------------------------------------------------------- books */

function Book({ params, source }: { params: Params; source: Source }) {
	const cited = Number(params.from) > 0 && source.format === 'pdf'
	const [whole, setWhole] = useState(!params.where && !params.location)
	const at = useRef(source.location)
	const [api, setApi] = useState<ReaderApi | null>(null)
	const range = useMemo(() => filePages(source, Number(params.from), Number(params.to)), [source, params.from, params.to])
	const sayPage = useCallback((page: number) => String(page - source.offset), [source.offset])

	// A citation without pages opens at the chapter its citation names, once it has told its contents.
	const jumped = useRef(false)
	useEffect(() => {
		if (whole || jumped.current || params.location || cited || !params.chapter || !api?.toc.length) return
		const named = new RegExp(`^\\W*(chapter|ch\\.?)?\\s*${params.chapter}\\b`, 'i')
		const chapter = api.toc.find((t) => named.test(t.label))
		jumped.current = true
		if (chapter) api.goTo(chapter.target)
	}, [api, whole, params, cited])

	return (
		<div className="lb-lib-window lb-lib-window--book">
			<Bar params={whole ? {} : params}>
				{whole && (
					<LinkHere
						source={source}
						place={() => {
							const page = Number(at.current)
							return source.format === 'pdf' && page ? { from: page - source.offset, to: page - source.offset } : { location: at.current }
						}}
					/>
				)}
				{(cited || !whole || params.where) && (
					<button type="button" className="lb-btn" aria-pressed={whole} onClick={() => setWhole(!whole)}>
						Whole book
					</button>
				)}
			</Bar>
			<BookPane
				key={String(whole)}
				fileSrc={source.fileSrc}
				fileName={source.fileName}
				format={source.format}
				startAt={whole ? (params.where || params.location ? at.current || String(range.from) : source.location) : source.format === 'pdf' ? String(range.from) : (params.location ?? '')}
				{...(!whole && cited ? { pages: range } : {})}
				{...(source.offset ? { sayPage } : {})}
				onReady={setApi}
				onRelocate={(location) => {
					at.current = location
					// Looking up a page isn't reading on.
					if (whole && !params.where) editSource(source.id, { location })
				}}
			/>
		</div>
	)
}

/** A book on a shelf: what to look up, and a way to give it its file. */
function Paper({ params, source }: { params: Params; source: Source | undefined }) {
	const input = useRef<HTMLInputElement>(null)
	const [problem, setProblem] = useState('')
	const name = source?.title ?? params.name ?? ''
	return (
		<div className="lb-lib-window lb-lib-paper">
			<p className="lb-lib-dim">On paper</p>
			<h3>{name}</h3>
			{params.where && <p className="lb-lib-paper__where">{params.where}</p>}
			{params.node && <p>{params.what || nodeName(params.node)}</p>}
			{source && (
				<>
					<p className="lb-lib-dim">If you have the file too, the Library can open these pages.</p>
					<div className="lb-lib-actions">
						<button type="button" className="lb-btn" onClick={() => input.current?.click()}>
							Add its file
						</button>
						<button type="button" className="lb-btn lb-btn--ghost" onClick={() => goToSource(source.id)}>
							Its page in the Library
						</button>
					</div>
					<input
						ref={input}
						type="file"
						hidden
						onChange={(e) => {
							const file = e.target.files?.[0]
							if (file) addFile(file, source.id).catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
						}}
					/>
				</>
			)}
			{!source && (
				<div className="lb-lib-actions">
					<a className="lb-btn" href="#/library">
						Add it to the Library
					</a>
				</div>
			)}
			{problem && (
				<p className="lb-lib-problem" role="alert">
					{problem}
				</p>
			)}
		</div>
	)
}

/* -------------------------------------------------------------------------------------------- videos */

function Video({ params, source }: { params: Params; source: Source | undefined }) {
	const [whole, setWhole] = useState(false)
	const file = useAssetUrl(source?.fileSrc ?? '')
	const video = useRef<HTMLVideoElement>(null)
	const [start, end] = whole ? [0, 0] : [Number(params.from) || 0, Number(params.to) || 0]
	const clip = readVideo(source?.url || params.url || '')
	const url = source?.url || params.url
	return (
		<div className="lb-lib-window">
			<Bar params={whole ? {} : params}>
				{(Number(params.from) > 0 || Number(params.to) > 0) && (
					<button type="button" className="lb-btn" aria-pressed={whole} onClick={() => setWhole(!whole)}>
						Whole video
					</button>
				)}
				{source && !params.where && <LinkHere source={source} place={() => ({ from: Math.floor(video.current?.currentTime ?? 0) })} />}
				{url && (
					<a className="lb-btn lb-btn--ghost" href={url} target="_blank" rel="noreferrer">
						<ExternalLink size={14} aria-hidden="true" /> Open the site
					</a>
				)}
			</Bar>
			<div className="lb-lib-video">
				{clip ? (
					<iframe key={String(whole)} src={playerUrl({ ...clip, start: start || (whole ? 0 : clip.start), end })} title={source?.title ?? params.name} allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
				) : file ? (
					<video
						ref={video}
						key={`${start}-${end}`}
						src={`${file}${start || end ? `#t=${start}${end > start ? `,${end}` : ''}` : ''}`}
						controls
						playsInline
						aria-label={source?.title}
					/>
				) : (
					<p className="lb-lib-dim">Opening…</p>
				)}
			</div>
		</div>
	)
}

/* ------------------------------------------------------------------------------------------ articles */

function ArticleView({ params, source }: { params: Params; source: Source }) {
	const blocks = useArticle(source)
	const root = useRef<HTMLDivElement>(null)
	const section = blocks && params.heading ? sectionOf(blocks, params.heading) : null
	useEffect(() => {
		if (section) root.current?.querySelector(`[data-block="${section.from}"]`)?.scrollIntoView({ block: 'start' })
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once, when its words have come
	}, [blocks])
	/** The heading over what is at the top of the window. */
	const headingHere = (): string => {
		const top = root.current?.getBoundingClientRect().top ?? 0
		const over = [...(root.current?.querySelectorAll('h4, h5, h6') ?? [])].filter((h) => h.getBoundingClientRect().top <= top + 80)
		return over.at(-1)?.textContent ?? ''
	}
	return (
		<div className="lb-lib-window">
			<Bar params={params}>
				{!params.where && <LinkHere source={source} place={() => ({ heading: headingHere() })} />}
				<a className="lb-btn lb-btn--ghost" href={source.url} target="_blank" rel="noreferrer">
					<ExternalLink size={14} aria-hidden="true" /> Open the site
				</a>
			</Bar>
			<div className="lb-lib-article" ref={root}>
				<article>
					<h3>{source.title}</h3>
					<p className="lb-lib-dim">
						{source.author && `${source.author}. `}Saved {new Date(source.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
					</p>
					{blocks === null && <p>Its saved copy isn’t on this device, and the server couldn’t be reached for it.</p>}
					{blocks?.map((block, i) => (
						<div key={i} data-block={i} className={section && (i < section.from || i >= section.to) ? 'lb-lib-aside' : undefined}>
							<Words block={block} />
						</div>
					))}
				</article>
			</div>
		</div>
	)
}

function Words({ block }: { block: Block }) {
	switch (block.kind) {
		case 'heading':
			return block.level === 2 ? <h4>{block.text}</h4> : block.level === 3 ? <h5>{block.text}</h5> : <h6>{block.text}</h6>
		case 'item':
			return <p className="lb-lib-item">{block.text}</p>
		case 'quote':
			return <blockquote>{block.text}</blockquote>
		case 'code':
			return <pre>{block.text}</pre>
		case 'picture':
			return <Picture block={block} />
		default:
			return <p>{block.text}</p>
	}
}

function Picture({ block }: { block: Block }) {
	const url = useAssetUrl(block.src ?? '')
	return url ? <img src={url} alt={block.text} /> : null
}

/** A page a syllabus links to that isn't saved: it opens on its site, or is kept from here on. */
function Unsaved({ params }: { params: Params }) {
	const [problem, setProblem] = useState('')
	const [busy, setBusy] = useState(false)
	return (
		<div className="lb-lib-window lb-lib-paper">
			<p className="lb-lib-dim">Not saved</p>
			<h3>{params.name}</h3>
			<div className="lb-lib-actions">
				<a className="lb-btn lb-btn--primary" href={params.url} target="_blank" rel="noreferrer">
					<ExternalLink size={14} aria-hidden="true" /> Open the site
				</a>
				<button
					type="button"
					className="lb-btn"
					disabled={busy}
					onClick={() => {
						setBusy(true)
						addAddress(params.url ?? '')
							.then(goToSource, (error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
							.finally(() => setBusy(false))
					}}
				>
					{busy ? 'Saving…' : 'Save a copy'}
				</button>
			</div>
			{problem && (
				<p className="lb-lib-problem" role="alert">
					{problem}
				</p>
			)}
		</div>
	)
}
