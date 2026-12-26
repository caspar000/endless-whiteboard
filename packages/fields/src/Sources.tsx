import { Select } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { addAddress, addFile, addPaper, KIND_ICONS, KIND_NAMES, librarySources, sourcesByTitle } from '@lifeboard/library'
import { IconButton } from '@lifeboard/practice'
import { FileUp, X } from 'lucide-react'
import { useState } from 'react'
import type { FieldDraft } from './draft'

/** The first stop: a name, and what to draft it from. Everything added goes in the Library too. */
export function Sources({ draft, onName, onSources }: { draft: FieldDraft; onName: (name: string) => void; onSources: (change: (had: readonly string[]) => string[]) => void }) {
	const { chosen, others } = useValue(
		'lifeboard:field-sources',
		() => ({ chosen: draft.sources.flatMap((id) => librarySources.one(id) ?? []), others: sourcesByTitle().filter((s) => !draft.sources.includes(s.id)) }),
		[draft.sources]
	)
	const [address, setAddress] = useState('')
	const [over, setOver] = useState(false)
	const [busy, setBusy] = useState(false)
	const [problem, setProblem] = useState('')
	const add = (id: string) => onSources((had) => [...had.filter((x) => x !== id), id])
	const adding = async (work: () => Promise<void>) => {
		setBusy(true)
		setProblem('')
		try {
			await work()
		} catch (error) {
			setProblem(error instanceof Error ? error.message : String(error))
		} finally {
			setBusy(false)
		}
	}
	const addFiles = (files: readonly File[]) => adding(async () => {
		for (const file of files) add(await addFile(file))
	})
	return (
		<div className="lb-field-setup">
			<label className="lb-field-name">
				Name
				<input value={draft.name} placeholder="Drawing" autoFocus={!draft.name} onChange={(e) => onName(e.target.value)} />
			</label>
			<h2>Sources</h2>
			<label
				className={`lb-field-drop${over ? ' lb-field-drop--over' : ''}`}
				onDragOver={(e) => {
					if (!e.dataTransfer.types.includes('Files')) return
					e.preventDefault()
					setOver(true)
				}}
				onDragLeave={() => setOver(false)}
				onDrop={(e) => {
					e.preventDefault()
					setOver(false)
					void addFiles([...e.dataTransfer.files])
				}}
			>
				<input
					type="file"
					multiple
					accept=".pdf,.epub,.mobi,.azw3,.fb2,.cbz,.cbr,video/*"
					onChange={(e) => {
						const files = [...(e.target.files ?? [])]
						e.target.value = ''
						void addFiles(files)
					}}
				/>
				<FileUp size={24} aria-hidden="true" />
				<b>{busy ? 'Adding…' : 'Choose files'}</b>
				<span className="lb-prac-dim">Books and videos, or drop them here</span>
			</label>
			<form
				className="lb-field-say"
				onSubmit={(e) => {
					e.preventDefault()
					const said = address.trim()
					if (!said || busy) return
					void adding(async () => {
						// With a dot and no space it is an address; anything else is the title of a book on a shelf.
						add(/^\S+\.\S+$/.test(said) ? await addAddress(said) : addPaper(said))
						setAddress('')
					})
				}}
			>
				<input aria-label="A link, or the title of a paper book" placeholder="A link to a video or an article, or the title of a paper book" value={address} onChange={(e) => setAddress(e.target.value)} />
				<button type="submit" className="lb-btn" disabled={busy || !address.trim()}>
					Add
				</button>
			</form>
			{others.length > 0 && (
				<Select aria-label="Add from the Library" value="" onChange={(value) => value && add(value)}>
					<option value="">Add from the Library</option>
					{others.map((s) => (
						<option key={s.id} value={s.id}>
							{s.title}
						</option>
					))}
				</Select>
			)}
			{problem && (
				<p className="lb-prac-problem" role="alert">
					{problem}
				</p>
			)}
			{chosen.length ? (
				<ul className="lb-field-sources" aria-label="Sources of this field">
					{chosen.map((s) => {
						const Icon = KIND_ICONS[s.kind]
						return (
							<li key={s.id}>
								<Icon size={17} aria-hidden="true" />
								<span>{s.title}</span>
								<span className="lb-prac-dim">{s.read ? KIND_NAMES[s.kind] : 'The agent may not read it'}</span>
								<IconButton label={`Take ${s.title} off`} onClick={() => onSources((had) => had.filter((x) => x !== s.id))}>
									<X size={15} aria-hidden="true" />
								</IconButton>
							</li>
						)
					})}
				</ul>
			) : (
				<p className="lb-prac-dim">Without sources, everything the agent drafts is marked as added by the agent.</p>
			)}
		</div>
	)
}
