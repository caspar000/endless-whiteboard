import { useValue } from '@lifeboard/canvas'
import { useState } from 'react'
import { Remove } from './parts'
import { ChooseTree } from './PracticePage'
import { DEFAULT_RULES, type Rules } from './rules'
import { fields } from './skills'
import { editSettings, practiceFields, readRules, settings } from './store'
import './practice.css'

const NUMBERS: readonly (readonly [Exclude<keyof Rules, 'gaps'>, string])[] = [
	['tries', 'Tries in a cold test'],
	['clean', 'Clean tries for a pass'],
	['lost', 'Fewer than this takes a pass away'],
	['unlock', 'Passes to unlock a skill'],
	['solid', 'Passes until it is solid'],
	['master', 'Passes until it is mastered'],
]

/** Practice's panel on its page in Settings → Extensions: the trees you practise and how passes count. */
export default function PracticeSettings() {
	const { all, rules, moveOn } = useValue('lifeboard:practice-settings-panel', () => ({ all: fields(), rules: settings().rules, moveOn: settings().moveOn }), [])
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
			<section className="lb-appearance__card" role="group" aria-label="How passes count">
				<h3>How passes count</h3>
				<p className="lb-settings__hint">These apply to everything you have logged, so changing one changes where your skills stand now. Changing it back undoes that.</p>
				{NUMBERS.map(([key, label]) => (
					<NumberRow key={key} label={label} value={rules[key]} onChange={(value) => editSettings({ rules: readRules({ ...rules, [key]: value }) })} />
				))}
				<Gaps gaps={rules.gaps} onChange={(gaps) => editSettings({ rules: readRules({ ...rules, gaps }) })} />
				<button type="button" className="lb-btn" onClick={() => editSettings({ rules: DEFAULT_RULES })}>
					Use the usual rules
				</button>
			</section>
			<section className="lb-appearance__card" role="group" aria-label="Sessions">
				<h3>Sessions</h3>
				<label className="lb-prac-switch">
					<input type="checkbox" className="lb-switch" role="switch" checked={moveOn} onChange={(e) => editSettings({ moveOn: e.target.checked })} />
					Move on by itself when a step’s time is up
				</label>
			</section>
		</div>
	)
}

/** Kept when you leave the field, so a number half typed isn't put right under your hands. */
function NumberRow({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
	const [text, setText] = useState<string | null>(null)
	const keep = () => {
		if (text !== null && Number.isFinite(Number(text)) && text.trim()) onChange(Number(text))
		setText(null)
	}
	return (
		<label className="lb-prac-number">
			{label}
			<input type="number" min={0} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
		</label>
	)
}

function Gaps({ gaps, onChange }: { gaps: readonly number[]; onChange: (gaps: number[]) => void }) {
	const [text, setText] = useState<string | null>(null)
	const keep = () => {
		const days = (text ?? '').split(/[^0-9]+/).filter(Boolean).map(Number)
		if (days.length) onChange(days)
		setText(null)
	}
	return (
		<label className="lb-prac-number">
			Days between passes
			<input value={text ?? gaps.join(', ')} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
		</label>
	)
}
