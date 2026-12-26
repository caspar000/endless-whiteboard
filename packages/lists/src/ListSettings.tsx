import { useValue } from '@lifeboard/canvas'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { fileOf } from './model'
import { savedLists } from './store'

/**
 * Settings → Extensions → Lists: every list in the vault. A list outlives the card that showed it (a
 * backlog or a randomizer may still read it), so this is where one is let go of.
 */
export function ListSettings() {
	const all = useValue('lifeboard:list-settings', () => Object.values(savedLists.get()).sort((a, b) => a.name.localeCompare(b.name)), [])
	const [confirming, setConfirming] = useState<string | null>(null)
	return (
		<div className="lb-rank-settings">
			<h4 className="lb-rank-settings__heading">Your lists</h4>
			{all.length === 0 ? (
				<p className="lb-rank-settings__hint">None yet. Add a List card from the dock or ⌘K, and choose or make one.</p>
			) : (
				<ul className="lb-rank-settings__list">
					{all.map((list) => (
						<li key={list.listId}>
							<span className="lb-rank-settings__name">{list.name}</span>
							<span className="lb-rank-settings__meta">
								{list.kind.noun}, {fileOf(list.from) ? 'yours' : 'kept by the server'}
							</span>
							{confirming === list.listId ? (
								<span className="lb-rank-settings__confirm">
									<button type="button" className="lb-rank-settings__danger" onClick={() => (savedLists.put(list.listId, null), setConfirming(null))}>
										Delete
									</button>
									<button type="button" onClick={() => setConfirming(null)}>
										Keep
									</button>
								</span>
							) : (
								<button type="button" className="lb-rank-settings__delete" aria-label={`Delete ${list.name}`} title="Delete this list" onClick={() => setConfirming(list.listId)}>
									<Trash2 size={14} aria-hidden />
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			<p className="lb-rank-settings__hint">A backlog, randomizer or ranking that reads a deleted list says it is gone. What you stamped, ranked or dragged out of it stays.</p>
		</div>
	)
}
