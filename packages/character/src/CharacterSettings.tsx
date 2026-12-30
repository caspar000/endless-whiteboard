import { useValue } from '@lifeboard/canvas'
import { newRecordId, titleCase } from '@lifeboard/node-kit'
import { dayOf, Remove } from '@lifeboard/practice'
import '@lifeboard/practice/practice.css'
import { useState } from 'react'
import './character.css'
import { SexChoice, Typed } from './ResultForm'
import { removeMeasure } from './operations'
import { editSettings, measureStore, resultStore, settings, type Settings } from './store'

type Switch = 'zero' | 'bestEver' | 'targets'
const SWITCHES: readonly (readonly [Switch, string, string])[] = [
	['zero', 'Count empty attributes as 0', 'Off, an average leaves out what has no score yet.'],
	['bestEver', 'Show the best ever', 'Off, a result fades after 30 days, so the page shows where you are now.'],
	['targets', 'Set targets', 'A letter to reach for each attribute, marked on the charts.'],
]

/** Character's panel on its page in Settings → Extensions: about you, and how scores are counted. */
export default function CharacterSettings() {
	const now: Settings = useValue('lifeboard:character-settings', settings, [])
	return (
		<div className="lb-prac lb-prac-settings lb-char-settings">
			<section className="lb-appearance__card" role="group" aria-label="About You">
				<h3>About You</h3>
				<p className="lb-settings__hint">Only used to compare your results with people like you. It stays in your vault.</p>
				<div>
					<span>Sex, for which table to use</span>
					<SexChoice value={now.sex} />
				</div>
				<label>
					<span>Born</span>
					<input type="date" max={dayOf()} value={now.born} onChange={(e) => editSettings({ born: e.target.value })} />
				</label>
				<div>
					<span>Height</span>
					<Typed key={now.height} label="Height" value={now.height || ''} unit="cm" least={100} most={260} onDone={(height) => editSettings({ height })} />
				</div>
				{!now.born && <p className="lb-settings__hint">Without a date of birth you are compared with people of 30.</p>}
			</section>
			<section className="lb-appearance__card" role="group" aria-label="Scores">
				<h3>Scores</h3>
				{SWITCHES.map(([key, name, about]) => (
					<label key={key} className="lb-prac-switch">
						<input type="checkbox" className="lb-switch" role="switch" checked={now[key]} onChange={(e) => editSettings({ [key]: e.target.checked })} />
						<span>
							{name}
							<small>{about}</small>
						</span>
					</label>
				))}
			</section>
			<OwnMeasures />
		</div>
	)
}

function OwnMeasures() {
	const own = useValue('lifeboard:character-own-measures', () => measureStore.all().map((m) => ({ ...m, results: resultStore.all().filter((r) => r.measure === m.id).length })), [])
	const [name, setName] = useState('')
	const [unit, setUnit] = useState('')
	const [lower, setLower] = useState(false)
	return (
		<section className="lb-appearance__card" role="group" aria-label="Your Own Measures">
			<h3>Your Own Measures</h3>
			<p className="lb-settings__hint">For what the app has no table for. It keeps a history and gives no score. Choose it on the page of an attribute.</p>
			{own.map((m) => (
				<div key={m.id} className="lb-prac-title">
					<span>
						{titleCase(m.name)}
						{m.unit && `, ${m.unit}`}
					</span>
					<span className="lb-prac-dim">{m.results === 1 ? '1 result' : `${m.results} results`}</span>
					<Remove label={`Delete ${m.name} and its results`} onClick={() => (!m.results || window.confirm(`Delete ${m.name} and its ${m.results} results?`)) && removeMeasure(m)} />
				</div>
			))}
			<form
				className="lb-char-add"
				onSubmit={(e) => {
					e.preventDefault()
					if (!name.trim()) return
					measureStore.put({ id: newRecordId(), name: name.trim(), unit: unit.trim(), lower })
					setName('')
					setUnit('')
					setLower(false)
				}}
			>
				<input aria-label="Name of the measure" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
				<input aria-label="Unit" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
				<label className="lb-prac-switch">
					<input type="checkbox" className="lb-switch" role="switch" checked={lower} onChange={(e) => setLower(e.target.checked)} />
					Less is better
				</label>
				<button type="submit" className="lb-btn" disabled={!name.trim()}>
					Add
				</button>
			</form>
		</section>
	)
}
