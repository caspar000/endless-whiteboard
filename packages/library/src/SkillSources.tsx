import { Select } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { asksForTick, getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { Pencil, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { addAddress, loadArticle } from './add'
import type { Block } from './article'
import { openPlace, openSource } from './open'
import { IconButton, PlaceForm, PlaceLine } from './parts'
import { placesOf, sourcesUnder, type Place } from './places'
import { libraryLinks, librarySources, sourcesByTitle, type Source } from './store'
import './library.css'

/** Where a skill is taught, on its window: what its syllabus cites and what you linked. */
export function SkillSources({ nodeId }: { nodeId: string }) {
	const places = useValue('lifeboard:library-skill-places', () => placesOf(nodeId), [nodeId])
	const branch = useValue('lifeboard:library-is-branch', () => !asksForTick(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.requires ?? ''), [nodeId])
	const [editing, setEditing] = useState('')
	const [all, setAll] = useState(false)
	const shown = all ? places : places.slice(0, 6)
	return (
		<section className="lb-lib-skill">
			<h4>Where to learn it</h4>
			{shown.map((place) => {
				const source = place.sourceId ? librarySources.one(place.sourceId) : undefined
				if (editing === place.id && source) return <EditPlace key={place.id} source={source} place={place} onDone={() => setEditing('')} />
				return (
					<div key={place.id} className="lb-lib-row">
						<PlaceLine place={place} title={place.name} onOpen={() => openPlace(place)} />
						{source && (
							<IconButton label={`Change the place in ${place.name}`} onClick={() => setEditing(place.id)}>
								<Pencil size={14} aria-hidden="true" />
							</IconButton>
						)}
						{place.linkId && (
							<IconButton label={`Remove the link to ${place.name}`} onClick={() => libraryLinks.remove(place.linkId)}>
								<X size={14} aria-hidden="true" />
							</IconButton>
						)}
					</div>
				)
			})}
			{places.length > 6 && (
				<button type="button" className="lb-lib-link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `All ${places.length}`}
				</button>
			)}
			{branch && <SourcesUnder nodeId={nodeId} />}
			{editing === 'new' ? (
				<NewPlace nodeId={nodeId} onDone={() => setEditing('')} />
			) : (
				<button type="button" className="lb-lib-link" onClick={() => setEditing('new')}>
					Add a source
				</button>
			)}
		</section>
	)
}

/** For a pillar, or the middle of a tree: what teaches the skills that grow from it. */
function SourcesUnder({ nodeId }: { nodeId: string }) {
	const sources = useValue('lifeboard:library-under', () => sourcesUnder(nodeId), [nodeId])
	const [all, setAll] = useState(false)
	return (
		<>
			{(all ? sources : sources.slice(0, 6)).map(({ place, skills }) => {
				const source = librarySources.one(place.sourceId)
				return (
					<div key={place.id} className="lb-lib-row">
						<PlaceLine place={place} title={place.name} note={`${skills} ${skills === 1 ? 'skill' : 'skills'}`} onOpen={() => (source ? openSource(source) : openPlace(place))} />
					</div>
				)
			})}
			{sources.length > 6 && (
				<button type="button" className="lb-lib-link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `All ${sources.length}`}
				</button>
			)}
		</>
	)
}

function EditPlace({ source, place, nodeId = place?.nodeId ?? '', onDone }: { source: Source; place?: Place; nodeId?: string; onDone: () => void }) {
	const blocks = useArticle(source)
	return <PlaceForm source={source} nodeId={nodeId} {...(place ? { over: place } : {})} headings={(blocks ?? []).flatMap((b) => (b.kind === 'heading' ? [b.text] : []))} onDone={onDone} />
}

/** An article's words, once they are read. */
export function useArticle(source: Source | undefined): Block[] | null | undefined {
	const [blocks, setBlocks] = useState<Block[] | null | undefined>(undefined)
	const id = source?.kind === 'article' ? source.fileSrc : ''
	useEffect(() => {
		if (!source || !id) return
		let gone = false
		void loadArticle(source).then((read) => !gone && setBlocks(read))
		return () => {
			gone = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- a renamed article has the same words
	}, [id])
	return blocks
}

function NewPlace({ nodeId, onDone }: { nodeId: string; onDone: () => void }) {
	const sources = useValue('lifeboard:library-all', sourcesByTitle, [])
	const [chosen, setChosen] = useState('')
	const [address, setAddress] = useState('')
	const [problem, setProblem] = useState('')
	const [busy, setBusy] = useState(false)
	const source = sources.find((s) => s.id === chosen)
	if (source) return <EditPlace key={source.id} source={source} nodeId={nodeId} onDone={onDone} />
	return (
		<form
			className="lb-lib-form"
			onSubmit={(e) => {
				e.preventDefault()
				if (!address.trim() || busy) return
				setBusy(true)
				setProblem('')
				addAddress(address)
					.then(setChosen, (error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
					.finally(() => setBusy(false))
			}}
		>
			{sources.length > 0 && (
				<label>
					From the Library
					<Select value="" onChange={(value) => setChosen(value)}>
						<option value="" disabled>
							Choose a source
						</option>
						{sources.map((s) => (
							<option key={s.id} value={s.id}>
								{s.title}
							</option>
						))}
					</Select>
				</label>
			)}
			<label>
				A video or an article, by its link
				<input type="text" inputMode="url" value={address} placeholder="https://" onChange={(e) => setAddress(e.target.value)} />
			</label>
			{problem && (
				<p className="lb-lib-problem" role="alert">
					{problem}
				</p>
			)}
			<div className="lb-lib-actions">
				<button type="submit" className="lb-btn lb-btn--primary" disabled={busy || !address.trim()}>
					{busy ? 'Adding…' : 'Add'}
				</button>
				<button type="button" className="lb-btn lb-btn--ghost" onClick={onDone}>
					Cancel
				</button>
			</div>
		</form>
	)
}
