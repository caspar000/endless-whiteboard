import { Select } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { GEM, GEM_MARKS, grownFrom, RANK_COLOURS, RANKS, type OnBoard } from '@lifeboard/skill-tree'
import { Search, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { fitting, setBefore, stoodOptions } from './before'
import { Gem } from './Gem'
import { NumberField } from './NumberField'
import { AREA_RANKS, BRONZE, GRADE_NAMES, GRADES, repsAs, towardsNext, withReps, type Grade, type Stood } from './rules'
import { openSkill } from './session'
import { areaOf, areasToPick, branchOf, chooseField, currentField, fields, freshOf, nodeName, practisedSkills, rankedIn, rankNow, recordOf, skillInfo, skillLabel, skillState, standingOfSkills, stoodLabel, xpOf } from './skills'
import { settings } from './store'

/** The small parts Practice's page and windows share. */

/**
 * A skill's mark: the badge of its rank in a ring filled as far as the next, both paler as it fades. One not
 * begun is an empty hexagon, and what has no rank is a square once it is known or done.
 */
export function SkillMark({ nodeId, size = 26 }: { nodeId: string; size?: number }) {
	const look = useValue(
		'lifeboard:practice-mark',
		() => {
			const state = skillState(nodeId)
			const type = skillInfo(nodeId)?.type
			const branch = type === 'branch' ? branchOf(nodeId) : null
			const open = state === 'unlocked'
			const ranked = type === 'physical' && (open || state === 'learning')
			const area = branch?.skills.length ? rankedIn(nodeId) : []
			return {
				state,
				rank: ranked ? Math.max(open ? BRONZE : 0, rankNow(nodeId)) : null,
				theory: type === 'theory',
				fill: ranked
					? towardsNext(xpOf(nodeId), settings().rules).fraction
					: area.length
						? standingOfSkills(area).score / 100
						: branch?.skills.length
							? branch.unlocked / branch.skills.length
							: open
								? 1
								: type === 'theory' && recordOf(nodeId)?.read
									? 0.5
									: 0,
				keep: open && (ranked || type === 'theory') ? Math.round(35 + 65 * freshOf(nodeId)) : 100,
			}
		},
		[nodeId]
	)
	const around = 2 * Math.PI * 16
	return (
		<svg className={`lb-prac-mark lb-prac-mark--${look.state}`} style={{ '--keep': `${look.keep}%`, ...(look.rank === null ? {} : { '--ink': RANK_COLOURS[look.rank] }) } as React.CSSProperties} width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
			<circle className="lb-prac-mark__track" cx="18" cy="18" r="16" />
			{look.fill > 0 && <circle className="lb-prac-mark__fill" cx="18" cy="18" r="16" strokeDasharray={`${around * look.fill} ${around}`} transform="rotate(-90 18 18)" />}
			{look.theory ? (
				<rect className="lb-prac-mark__core" x="12" y="12" width="12" height="12" rx="3" />
			) : (
				<g transform="translate(18 18) scale(.72) translate(-16 -16)">
					<path className="lb-prac-mark__core" d={GEM} />
					{look.rank !== null && <path className="lb-prac-mark__sign" d={GEM_MARKS[look.rank]} />}
				</g>
			)}
		</svg>
	)
}

/** How an area stands: its name for it, its score as a bar, and how many skills are at each rank. */
export function AreaBar({ nodeIds, name, before }: { nodeIds: readonly string[]; name?: string; before?: number }) {
	const { score, rank, counts } = useValue('lifeboard:practice-area-bar', () => standingOfSkills(nodeIds), [nodeIds])
	const [shown, setShown] = useState(before ?? score)
	useEffect(() => {
		const timer = setTimeout(() => setShown(score), 250)
		return () => clearTimeout(timer)
	}, [score])
	const next = settings().rules.areas[rank + 1]
	return (
		<div className="lb-prac-areabar">
			<h4>
				{name && `${name}: `}
				{AREA_RANKS[rank]}
			</h4>
			<div className="lb-prac-bar" role="img" aria-label={`${Math.round(score)} of 100`}>
				<i style={{ width: `${shown}%` }} />
			</div>
			<p className="lb-prac-dim">
				{Math.round(score)} of 100.{next !== undefined ? ` ${AREA_RANKS[rank + 1]} starts at ${next}.` : rank < AREA_RANKS.length - 1 ? ` Master takes ${Math.round(settings().rules.masterHigh * 100)}% of its skills at Platinum, and ${Math.round(settings().rules.masterTop * 100)}% at Diamond.` : ''}
			</p>
			<RankCounts counts={counts} />
		</div>
	)
}

/** How many skills are at each rank, highest first. */
export const RankCounts = ({ counts }: { counts: readonly number[] }) => (
	<ul className="lb-prac-counts" aria-label="Skills at each rank">
		{counts
			.map((n, rank) => ({ n, rank }))
			.filter(({ n }) => n > 0)
			.reverse()
			.map(({ n, rank }) => (
				<li key={rank} title={`${n} ${RANKS[rank]}`}>
					<Gem rank={rank} size={18} label /> {n}
				</li>
			))}
	</ul>
)

/** A skill in a list: opens its window. */
export function SkillRow({ nodeId, note, children, onOpen = openSkill }: { nodeId: string; note?: ReactNode; children?: ReactNode; onOpen?: (nodeId: string) => void }) {
	const { name, label } = useValue('lifeboard:practice-row', () => ({ name: nodeName(nodeId), label: skillLabel(nodeId) }), [nodeId])
	return (
		<div className="lb-prac-row">
			<button type="button" className="lb-prac-row__open" onClick={() => onOpen(nodeId)}>
				<SkillMark nodeId={nodeId} />
				<span className="lb-prac-row__name">{name}</span>
				<span className="lb-prac-row__note">{note ?? label}</span>
			</button>
			{children}
		</div>
	)
}

/** Finds a practised skill by name and hands it over. With `roots`, only one that grows from them. With `areas`, whole trees and areas too. */
export function SkillPicker({ label, onPick, skip = [], roots = '', areas = false }: { label: string; onPick: (nodeId: string) => void; skip?: readonly string[]; roots?: string; areas?: boolean }) {
	const [query, setQuery] = useState('')
	const listId = useId()
	const found = useValue(
		'lifeboard:practice-found',
		() => {
			const want = query.trim().toLowerCase()
			if (!want) return []
			const at = (name: string) => name.toLowerCase().indexOf(want)
			const find = <T extends { nodeId: string; name: string }>(all: readonly T[]) => all.filter((s) => at(s.name) >= 0 && !skip.includes(s.nodeId)).sort((a, b) => at(a.name) - at(b.name))
			const whole = areas ? find(areasToPick()) : []
			return [
				...whole,
				...find([...practisedSkills().values()])
					.filter((s) => (!roots || grownFrom(roots).has(s.nodeId)) && !whole.some((w) => w.nodeId === s.nodeId))
					.map((s) => ({ nodeId: s.nodeId, name: s.name, note: nodeName(areaOf(s.nodeId)) })),
			].slice(0, 8)
		},
		[query, skip, roots, areas]
	)
	const pick = (nodeId: string) => {
		onPick(nodeId)
		setQuery('')
	}
	return (
		<div className="lb-prac-picker">
			<label className="lb-prac-picker__field">
				<Search size={15} aria-hidden="true" />
				<input
					type="text"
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
				<ul className="lb-prac-picker__list" id={listId}>
					{found.map((s) => (
						<li key={s.nodeId}>
							<button type="button" onClick={() => pick(s.nodeId)}>
								<SkillMark nodeId={s.nodeId} size={20} />
								<span>{s.name}</span>
								<small>{s.note}</small>
							</button>
						</li>
					))}
					{!found.length && <li className="lb-prac-dim">{areas ? 'Nothing' : 'No skill'} by that name in the trees you practise.</li>}
				</ul>
			)}
		</div>
	)
}

export function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
	return (
		<button type="button" className="lb-icon-btn" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
			{children}
		</button>
	)
}

export const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
	<IconButton label={label} onClick={onClick}>
		<X size={15} aria-hidden="true" />
	</IconButton>
)

/** One of a few answers. */
export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
	return (
		<div className="lb-prac-choice" role="group" aria-label={label}>
			{options.map(([option, name]) => (
				<button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
					{name}
				</button>
			))}
		</div>
	)
}

/** How far a skill was, to pick from. `none` is what no answer is called, where there may be none. */
export function StoodSelect({ nodeId, label, value, none, onChange }: { nodeId: string; label: string; value: Stood | null; none?: string; onChange: (stood: Stood | null) => void }) {
	const options = useValue('lifeboard:practice-stood-options', () => stoodOptions(nodeId).map((stood) => ({ stood, name: stoodLabel(nodeId, stood) })), [nodeId])
	return (
		<Select className="lb-prac-field" aria-label={label} value={value === null ? '' : fitting(nodeId, value)} onChange={(next) => onChange(options.find((o) => o.stood === next)?.stood ?? null)}>
			{none && <option value="">{none}</option>}
			{options.map(({ stood, name }) => (
				<option key={stood} value={stood}>
					{name}
				</option>
			))}
		</Select>
	)
}

/** The same for one skill, kept in the log as it is picked. */
export function SetBefore({ nodeId }: { nodeId: string }) {
	const before = useValue('lifeboard:practice-before', () => recordOf(nodeId)?.before?.stood ?? null, [nodeId])
	return <StoodSelect nodeId={nodeId} label={`${nodeName(nodeId)}, learnt before`} value={before} none="Not set" onChange={(stood) => setBefore(new Map([[nodeId, stood]]))} />
}

const BOARD = 'board:'

/** Which skills are in view: a field's, when there is more than one, or those of the board it was opened from. */
export function FieldSelect({ board, roots = '', onChange }: { board?: OnBoard; roots?: string; onChange?: (roots: string) => void }) {
	const { all, now } = useValue('lifeboard:practice-fields', () => ({ all: fields(), now: currentField() }), [])
	if (all.length + (board ? 1 : 0) < 2) return null
	return (
		<Select
			className="lb-prac-field"
			aria-label={board ? 'Which skills' : 'Field'}
			value={roots ? BOARD : now}
			onChange={(value) => {
				if (value === BOARD) return onChange?.(board?.roots ?? '')
				chooseField(value)
				onChange?.('')
			}}
		>
			{board && <option value={BOARD}>Only {board.name}</option>}
			{all.map((f) => (
				<option key={f.id} value={f.id}>
					{f.name}
				</option>
			))}
		</Select>
	)
}

/** A list of skills, short until you ask for the rest. */
export function Some({ ids }: { ids: readonly string[] }) {
	const [all, setAll] = useState(false)
	return (
		<>
			{(all ? ids : ids.slice(0, 5)).map((id) => (
				<SkillRow key={id} nodeId={id} />
			))}
			{ids.length > 5 && (
				<button type="button" className="lb-prac-link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `All ${ids.length}`}
				</button>
			)}
		</>
	)
}

/** The four answers, each with what it means here. */
export function Answers({ label, results, keys, onAnswer }: { label: string; results: Record<Grade, string>; /** The number keys press them. */ keys?: boolean; onAnswer: (grade: Grade, from: HTMLElement) => void }) {
	return (
		<div className="lb-prac-answers" role="group" aria-label={label}>
			{GRADES.map((grade, i) => (
				<button key={grade} type="button" onClick={(e) => onAnswer(grade, e.currentTarget)}>
					<b>
						{GRADE_NAMES[grade]}
						{keys && <kbd>{i + 1}</kbd>}
					</b>
					<small>{results[grade]}</small>
				</button>
			))}
		</div>
	)
}

/** Reps judged one by one, to correct: how many went each way. */
export const RepCounts = ({ reps, onChange }: { reps: string; onChange: (reps: string) => void }) =>
	GRADES.map((grade) => (
		<div key={grade} className="lb-prac-repcount">
			<span className="lb-prac-label">{GRADE_NAMES[grade]}</span>
			<NumberField label={`${GRADE_NAMES[grade]} reps`} value={repsAs(reps, grade)} onChange={(n) => onChange(withReps(reps, grade, n))} />
		</div>
	))
