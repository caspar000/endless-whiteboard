import { useValue } from '@lifeboard/canvas'
import { getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { BookOpen, BookText, Newspaper, PlaySquare, Search, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { nodeName, sayWhere, type Place } from './places'
import { BLANK_LINK, libraryLinks, type Source, type SourceKind } from './store'
import { readTime, sayTime } from './video'
import { Select, newRecordId, titleCase } from '@lifeboard/node-kit'

export const KIND_ICONS: Record<SourceKind, LucideIcon> = { book: BookOpen, paper: BookText, video: PlaySquare, article: Newspaper }
export const KIND_NAMES: Record<SourceKind, string> = { book: 'Book', paper: 'Paper book', video: 'Video', article: 'Article' }

export function IconButton({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: ReactNode; pressed?: boolean }) {
	return (
		<button type="button" className="lb-icon-btn" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
			{children}
		</button>
	)
}

/** Finds a skill of any tree by its name. */
export function NodePicker({ label, onPick }: { label: string; onPick: (nodeId: string) => void }) {
	const [query, setQuery] = useState('')
	const listId = useId()
	const found = useValue(
		'lifeboard:library-node-picker',
		() => {
			const want = query.trim().toLowerCase()
			if (!want) return []
			const at = (name: string) => name.toLowerCase().indexOf(want)
			return [...treeGraph(getTreeDefs()).nodes]
				.filter(([, node]) => node.def.kind !== 'root' && at(node.def.name) >= 0)
				.sort(([, a], [, b]) => at(a.def.name) - at(b.def.name))
				.slice(0, 8)
				.map(([nodeId, node]) => ({ nodeId, name: titleCase(node.def.name) }))
		},
		[query]
	)
	const pick = (nodeId: string) => {
		onPick(nodeId)
		setQuery('')
	}
	return (
		<div className="lb-lib-picker">
			<label>
				<Search size={14} aria-hidden="true" />
				<input
					role="combobox"
					aria-label={label}
					aria-expanded={found.length > 0}
					aria-controls={listId}
					placeholder={label}
					value={query}
					onChange={(e) => setQuery(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === 'Enter' && found[0]) {
							e.preventDefault()
							pick(found[0].nodeId)
						}
					}}
				/>
			</label>
			{query.trim() && (
				<ul id={listId}>
					{found.map((s) => (
						<li key={s.nodeId}>
							<button type="button" onClick={() => pick(s.nodeId)}>
								{s.name}
							</button>
						</li>
					))}
					{!found.length && <li>No skill by that name.</li>}
				</ul>
			)}
		</div>
	)
}

/** Where in a source a skill is taught: a new place, or one to put right. */
export function PlaceForm({ source, nodeId, over, headings = [], onDone }: { source: Source; nodeId: string; over?: Place; headings?: readonly string[]; onDone: () => void }) {
	const video = source.kind === 'video'
	const say = (n: number | undefined) => (!n ? '' : video ? sayTime(n) : String(n))
	const [form, setForm] = useState({ from: say(over?.from), to: say(over?.to), chapter: over?.chapter ?? '', heading: over?.heading ?? '', what: over?.what ?? '' })
	const [problem, setProblem] = useState('')
	const field = (key: keyof typeof form, label: string, placeholder = '') => (
		<label>
			{label}
			<input value={form[key]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
		</label>
	)
	const read = (text: string) => (video ? readTime(text) : /^\d*$/.test(text.trim()) ? Number(text) : null)
	return (
		<form
			className="lb-lib-form"
			onSubmit={(e) => {
				e.preventDefault()
				const [from, to] = [read(form.from), read(form.to)]
				if (from === null || to === null) return setProblem(video ? 'Write times as minutes and seconds, 1:30.' : 'Write page numbers in digits.')
				if (to && to < from) return setProblem('The end comes before the start.')
				libraryLinks.put({
					...BLANK_LINK,
					id: over?.linkId || newRecordId(),
					sourceId: source.id,
					nodeId,
					what: form.what.trim(),
					chapter: form.chapter.trim(),
					from,
					to,
					heading: form.heading,
					location: over?.location ?? '',
					itemId: over?.itemId ?? '',
				})
				onDone()
			}}
		>
			{source.kind !== 'article' && (
				<div className="lb-lib-form__two">
					{field('from', video ? 'Starts at' : 'From page', video ? '1:30' : '')}
					{field('to', video ? 'Ends at' : 'To page', video ? '2:10' : '')}
				</div>
			)}
			{(source.kind === 'book' || source.kind === 'paper') && field('chapter', 'Chapter')}
			{source.kind === 'article' && (
				<label>
					Section
					<Select value={form.heading} onChange={(value) => setForm({ ...form, heading: value })}>
						<option value="">The whole article</option>
						{headings.map((h) => (
							<option key={h}>{h}</option>
						))}
					</Select>
				</label>
			)}
			{field('what', 'What is there', nodeName(nodeId))}
			{problem && (
				<p className="lb-lib-problem" role="alert">
					{problem}
				</p>
			)}
			<div className="lb-lib-actions">
				<button type="submit" className="lb-btn lb-btn--primary">
					Save
				</button>
				<button type="button" className="lb-btn lb-btn--ghost" onClick={onDone}>
					Cancel
				</button>
			</div>
		</form>
	)
}

/** A place, in a line: what it is in, and where. */
export function PlaceLine({ place, onOpen, title, note }: { place: Place; onOpen: () => void; title: string; /** In place of where in it. */ note?: string }) {
	const Icon = KIND_ICONS[place.kind]
	const where = note ?? sayWhere(place)
	return (
		<button type="button" className="lb-lib-place" onClick={onOpen}>
			<Icon size={16} aria-hidden="true" />
			<span>
				<b>{title}</b>
				{where && <small>{where}</small>}
			</span>
		</button>
	)
}
