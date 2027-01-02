import { useValue } from '@lifeboard/canvas'
import { RANKS } from '@lifeboard/skill-tree'
import { useState } from 'react'
import { Remove } from './parts'
import { ChooseTree } from './PracticePage'
import { AREA_RANKS, DEFAULT_RULES, GRADE_NAMES, GRADES, type Rules } from './rules'
import { fields, movedBy, nodeName } from './skills'
import { dayOf, isDay } from './days'
import { endPause, pauseNow, startPause } from './pauses'
import { editSettings, newRecordId, practiceFields, practicePauses, readRules, settings, type PracticePause } from './store'
import './practice.css'

/** One number of the rules: which, what it is called, and whether it is written as a percentage. */
interface Setting {
	label: string
	get: (rules: Rules) => number
	set: (rules: Rules, value: number) => Rules
	percent?: boolean
}

type Single = { [K in keyof Rules]: Rules[K] extends number ? K : never }[keyof Rules]
type Row = 'floors' | 'repeats' | 'areas'
const one = (key: Single, label: string, percent = false): Setting => ({ label, percent, get: (r) => r[key], set: (r, value) => ({ ...r, [key]: value }) })
const nth = (key: Row, at: number, label: string, percent = false): Setting => ({ label, percent, get: (r) => r[key][at] ?? 0, set: (r, value) => ({ ...r, [key]: r[key].map((n, i) => (i === at ? value : n)) }) })

const GROUPS: readonly { name: string; about?: string; settings: readonly Setting[] }[] = [
	{ name: 'Ranks', about: 'The XP each rank starts at.', settings: [...RANKS.slice(1).map((name, i) => nth('floors', i + 1, name)), one('full', 'The most a skill can have')] },
	{
		name: 'Practising again',
		about: 'What the sets of a skill on one day count for, and how much more they earn after days away or a run of practice days.',
		settings: [
			...['First set', 'Second set', 'Third set', 'Fourth set', 'Every set after that'].map((name, i) => nth('repeats', i, name, true)),
			one('rest', 'Added each time the days away double', true),
			one('restMost', 'The most a rested set counts for', true),
			one('step', 'Added by each step of momentum', true),
			one('steps', 'Most steps of momentum'),
			one('stepMinutes', 'Minutes a day needs to add a step'),
			one('setMinutes', 'Minutes a usual set takes'),
			one('recovery', 'Times the XP while coming back'),
		],
	},
	{
		name: 'Counted sets',
		about: 'What part of a set makes it Clean or Got it, and how its XP is shared out between the reps and doing it clean. Reps you judge one by one each earn their own share, from the table above.',
		settings: [one('cleanShare', 'Good reps for Clean', true), one('gotShare', 'Good reps for Got it', true), one('repShare', 'Of the XP of a clean set that is for its reps', true), one('loose', 'What reps earn where the rank asks for a better set', true)],
	},
	{
		name: 'Fading',
		settings: [
			one('freeDays', 'Days before anything fades'),
			one('fadeDays', 'Days until the start of the rank, and to lose each rank after it'),
			one('held', 'A check-up that holds makes those days', true),
			one('slipped', 'One that slips makes them', true),
			one('fadeLeast', 'Fewest days a skill can take to fade'),
			one('fadeMost', 'Most days a skill can take to fade'),
		],
	},
	{
		name: 'Areas',
		about: 'The score, from 0 to 100, each rank of an area starts at, and what makes it Master.',
		settings: [...AREA_RANKS.slice(1, -1).map((name, i) => nth('areas', i + 1, name)), one('masterHigh', 'Skills at Platinum or above for Master', true), one('masterTop', 'Skills at Diamond for Master', true)],
	},
]

/** Practice's panel on its page in Settings → Extensions: the trees you practise and how XP counts. */
export default function PracticeSettings() {
	const { all, moveOn } = useValue('lifeboard:practice-settings-panel', () => ({ all: fields(), moveOn: settings().moveOn }), [])
	return (
		<div className="lb-prac lb-prac-settings">
			<section className="lb-appearance__card" role="group" aria-label="Trees you practise">
				<h3>Trees you practise</h3>
				{all.map((field) => (
					<div key={field.id} className="lb-prac-title">
						<span>{field.name}</span>
						<Remove label={`Stop practising ${field.name}`} onClick={() => practiceFields.remove(field.id)} />
					</div>
				))}
				<p className="lb-settings__hint">Stopping hides a tree from Practice. Its log and notes stay, and practising it again brings everything back.</p>
				<ChooseTree />
			</section>
			<Holidays />
			<section className="lb-appearance__card" role="group" aria-label="Sessions">
				<h3>Sessions</h3>
				<label className="lb-prac-switch">
					<input type="checkbox" className="lb-switch" role="switch" checked={moveOn} onChange={(e) => editSettings({ moveOn: e.target.checked })} />
					Go to the next exercise by itself after the last set

				</label>
			</section>
			<Advanced />
		</div>
	)
}

/** Every number XP is worked out with. Changes are tried on your own log first, and count once you save them. */
function Advanced() {
	const saved = useValue('lifeboard:practice-rules', () => settings().rules, [])
	const [draft, setDraft] = useState<Rules | null>(null)
	const rules = draft ?? saved
	const moves = useValue('lifeboard:practice-moved-by', () => (draft ? movedBy(draft) : []), [draft])
	const change = (next: Rules) => {
		const fits = readRules(next)
		setDraft(JSON.stringify(fits) === JSON.stringify(readRules(saved)) ? null : fits)
	}
	return (
		<section className="lb-appearance__card" role="group" aria-label="Advanced">
			<h3>Advanced</h3>
			<p className="lb-settings__hint">These numbers apply to everything you have logged, so changing one scores the whole log again. You see which skills would move before you save.</p>
			{GROUPS.map((group) => (
				<details key={group.name} className="lb-prac-numbers">
					<summary>{group.name}</summary>
					{group.about && <p className="lb-settings__hint">{group.about}</p>}
					{group.settings.map((setting) => (
						<NumberRow
							key={setting.label}
							label={setting.label}
							unit={setting.percent ? '%' : ''}
							value={shown(setting.get(rules), setting.percent)}
							onChange={(value) => change(setting.set(rules, setting.percent ? value / 100 : value))}
						/>
					))}
				</details>
			))}
			<details className="lb-prac-numbers">
				<summary>XP for a set</summary>
				<p className="lb-settings__hint">By the rank a skill is at and how the set went.</p>
				<table>
					<thead>
						<tr>
							<td />
							{GRADES.map((grade) => (
								<th key={grade}>{GRADE_NAMES[grade]}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rules.xp.map((row, rank) => (
							<tr key={rank}>
								<th>{RANKS[rank]}</th>
								{row.map((xp, at) => (
									<td key={at}>
										<NumberField label={`${GRADE_NAMES[GRADES[at]!]} at ${RANKS[rank]}`} value={xp} onChange={(value) => change({ ...rules, xp: rules.xp.map((r, i) => (i === rank ? r.map((n, j) => (j === at ? value : n)) : r)) })} />
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</details>
			{draft && (
				<div className="lb-prac-preview" role="status">
					<p>{moves.length ? `${moves.length} ${moves.length === 1 ? 'skill moves' : 'skills move'} to another rank:` : 'No skill changes rank.'}</p>
					<ul>
						{moves.slice(0, 12).map(({ nodeId, from, to }) => (
							<li key={nodeId}>
								{nodeName(nodeId)}: {RANKS[from]} to {RANKS[to]}
							</li>
						))}
						{moves.length > 12 && <li>and {moves.length - 12} more</li>}
					</ul>
					<div className="lb-prac-actions">
						<button
							type="button"
							className="lb-btn lb-btn--primary"
							onClick={() => {
								editSettings({ rules: draft })
								setDraft(null)
							}}
						>
							Save the numbers
						</button>
						<button type="button" className="lb-btn lb-btn--ghost" onClick={() => setDraft(null)}>
							Leave them as they were
						</button>
					</div>
				</div>
			)}
			{!draft && JSON.stringify(readRules(saved)) !== JSON.stringify(DEFAULT_RULES) && (
				<button type="button" className="lb-btn" onClick={() => change(DEFAULT_RULES)}>
					Use the usual numbers
				</button>
			)}
		</section>
	)
}

const shown = (value: number, percent = false) => Math.round(value * (percent ? 100 : 1) * 100) / 100

/** Stretches in which nothing fades. A day can be put right afterwards, for a holiday nobody wrote down. */
function Holidays() {
	const { pauses, now } = useValue('lifeboard:practice-pauses', () => ({ pauses: [...practicePauses.all()].sort((a, b) => (a.from < b.from ? 1 : -1)), now: pauseNow() }), [])
	const day = dayOf()
	const set = (pause: PracticePause, patch: Partial<PracticePause>) => {
		const next = { ...pause, ...patch }
		if (isDay(next.from) && (!next.to || next.to >= next.from)) practicePauses.put(next)
	}
	return (
		<section className="lb-appearance__card" role="group" aria-label="Holidays">
			<h3>Holidays</h3>
			<p className="lb-settings__hint">Nothing fades while you are away.</p>
			<label className="lb-prac-switch">
				<input type="checkbox" className="lb-switch" role="switch" checked={!!now} onChange={() => (now ? endPause() : startPause())} />
				On holiday
			</label>
			{pauses.map((pause) => (
				<div key={pause.id} className="lb-prac-holiday">
					<input type="date" aria-label="First day away" value={pause.from} max={pause.to || day} onChange={(e) => set(pause, { from: e.target.value })} />
					<span>to</span>
					{pause.to ? <input type="date" aria-label="Last day away" value={pause.to} min={pause.from} max={day} onChange={(e) => e.target.value && set(pause, { to: e.target.value })} /> : <span>now</span>}
					<Remove label="Delete this holiday" onClick={() => practicePauses.remove(pause.id)} />
				</div>
			))}
			<button type="button" className="lb-btn" onClick={() => practicePauses.put({ id: newRecordId(), from: day, to: day })}>
				Add a past holiday
			</button>
		</section>
	)
}

function NumberRow({ label, unit, value, onChange }: { label: string; unit: string; value: number; onChange: (value: number) => void }) {
	return (
		<label className="lb-prac-number">
			<span>{label}</span>
			<span>
				<NumberField label={label} value={value} onChange={onChange} />
				{unit}
			</span>
		</label>
	)
}

/** Kept when you leave the field, so a number half typed isn't put right under your hands. */
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
	const [text, setText] = useState<string | null>(null)
	const keep = () => {
		if (text !== null && Number.isFinite(Number(text)) && text.trim()) onChange(Number(text))
		setText(null)
	}
	return <input type="number" min={0} step="any" aria-label={label} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
}
