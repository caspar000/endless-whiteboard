import { useValue } from '@lifeboard/canvas'
import { newRecordId, Select } from '@lifeboard/node-kit'
import { IconButton, Remove } from '@lifeboard/practice'
import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { useState } from 'react'
import { ATTRIBUTES } from './defaults'
import { attribute, attributes, currentView, editAttribute, editSettings, placed, removeAttribute, removedAttributes, removeView, saveView, views, type View } from './store'

const swapped = <T,>(all: readonly T[], at: number, by: -1 | 1): T[] => {
	const out = [...all]
	out.splice(at + by, 0, ...out.splice(at, 1))
	return out
}

/** Which attributes there are, and how the view in front groups them. */
export function EditView() {
	const { view, others, away, removed } = useValue(
		'lifeboard:character-edit',
		() => {
			const view = currentView()
			const shown = new Set(view.groups.flatMap((g) => g.attributes))
			return { view, others: views().length > 1, away: attributes().filter((a) => !shown.has(a.id)), removed: removedAttributes() }
		},
		[]
	)
	const setGroup = (id: string, patch: Partial<View['groups'][number]>) => saveView({ ...view, groups: view.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) })
	/** The app's own can come back. One of yours can't, with what is connected to it. */
	const remove = (id: string) => {
		if (ATTRIBUTES.has(id) || window.confirm(`Delete ${attribute(id)?.name}? Its results stay, but not what is connected to it.`)) removeAttribute(id)
	}
	const addView = () => {
		const id = newRecordId()
		saveView({ ...view, id, name: `${view.name} 2` })
		editSettings({ view: id })
	}
	return (
		<div className="lb-char-edit">
			<div className="lb-prac-title">
				<label className="lb-prac-form">
					Name of this view
					<input key={view.name} defaultValue={view.name} onBlur={(e) => (e.target.value.trim() ? saveView({ ...view, name: e.target.value.trim() }) : (e.target.value = view.name))} />
				</label>
				<button type="button" className="lb-btn" onClick={addView}>
					Copy to a new view
				</button>
				{others && (
					<button type="button" className="lb-btn" onClick={() => removeView(view.id)}>
						Delete this view
					</button>
				)}
			</div>
			<p className="lb-prac-dim">Every view shows the same attributes with the same scores, grouped its own way.</p>
			{view.groups.map((g, at) => (
				<section key={g.id} className="lb-char-group" aria-label={g.name}>
					<div className="lb-prac-title">
						<input key={g.name} aria-label="Name of the group" defaultValue={g.name} onBlur={(e) => (e.target.value.trim() ? setGroup(g.id, { name: e.target.value.trim() }) : (e.target.value = g.name))} />
						<IconButton label={`Move ${g.name} up`} disabled={!at} onClick={() => saveView({ ...view, groups: swapped(view.groups, at, -1) })}>
							<ChevronUp size={16} aria-hidden="true" />
						</IconButton>
						<IconButton label={`Move ${g.name} down`} disabled={at === view.groups.length - 1} onClick={() => saveView({ ...view, groups: swapped(view.groups, at, 1) })}>
							<ChevronDown size={16} aria-hidden="true" />
						</IconButton>
						<Remove label={`Delete the group ${g.name}`} onClick={() => saveView({ ...view, groups: view.groups.filter((x) => x.id !== g.id) })} />
					</div>
					<ul>
						{g.attributes.map((id, i) => {
							const name = attribute(id)?.name ?? id
							return (
								<li key={id}>
									<span>{name}</span>
									<div className="lb-prac-field">
										<Select
											aria-label={`Where ${name} goes`}
											value={g.id}
											onChange={(to) => (to === 'remove' ? remove(id) : to ? saveView(placed(view, id, to)) : setGroup(g.id, { attributes: g.attributes.filter((a) => a !== id) }))}
										>
											{view.groups.map((x) => (
												<option key={x.id} value={x.id}>
													{x.name}
												</option>
											))}
											<option value="">Not in this view</option>
											<option value="remove">Remove it everywhere</option>
										</Select>
									</div>
									<IconButton label={`Move ${name} up`} disabled={!i} onClick={() => setGroup(g.id, { attributes: swapped(g.attributes, i, -1) })}>
										<ChevronUp size={16} aria-hidden="true" />
									</IconButton>
									<IconButton label={`Move ${name} down`} disabled={i === g.attributes.length - 1} onClick={() => setGroup(g.id, { attributes: swapped(g.attributes, i, 1) })}>
										<ChevronDown size={16} aria-hidden="true" />
									</IconButton>
								</li>
							)
						})}
					</ul>
					<AddTo group={g.name} away={away} onNew={(name) => {
						const id = newRecordId()
						editAttribute(id, { name })
						saveView(placed(currentView(), id, g.id))
					}} onPick={(id) => saveView(placed(view, id, g.id))} />
				</section>
			))}
			<button type="button" className="lb-btn lb-btn--icon" onClick={() => saveView({ ...view, groups: [...view.groups, { id: newRecordId(), name: 'New Group', attributes: [] }] })}>
				<Plus size={15} aria-hidden="true" /> Add a group
			</button>
			{removed.length > 0 && (
				<section aria-label="Removed">
					<h3>Removed</h3>
					<ul className="lb-char-removed">
						{removed.map((a) => (
							<li key={a.id}>
								<span>{a.name}</span>
								<button type="button" className="lb-prac-link" onClick={() => editAttribute(a.id, { gone: false })}>
									Bring back
								</button>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	)
}

/** One that this view doesn't show, or a new one. */
function AddTo({ group, away, onPick, onNew }: { group: string; away: readonly { id: string; name: string }[]; onPick: (id: string) => void; onNew: (name: string) => void }) {
	const [name, setName] = useState('')
	return (
		<form
			className="lb-char-add"
			onSubmit={(e) => {
				e.preventDefault()
				if (!name.trim()) return
				onNew(name.trim())
				setName('')
			}}
		>
			<input aria-label={`New attribute in ${group}`} placeholder="New attribute" value={name} onChange={(e) => setName(e.target.value)} />
			<button type="submit" className="lb-btn" disabled={!name.trim()}>
				Add
			</button>
			{away.length > 0 && (
				<div className="lb-prac-field">
					<Select aria-label={`Add an attribute to ${group}`} placeholder="Or one not in this view" value="" onChange={(id) => id && onPick(id)}>
						{away.map((a) => (
							<option key={a.id} value={a.id}>
								{a.name}
							</option>
						))}
					</Select>
				</div>
			)}
		</form>
	)
}
