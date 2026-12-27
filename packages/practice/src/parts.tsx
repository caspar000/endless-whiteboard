import { Select } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { grownFrom, type OnBoard } from '@lifeboard/skill-tree'
import { Search, X } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { readStoodValue, setBefore, stoodOptions } from './before'
import { nextStop, type Stood } from './rules'
import { openSkill } from './session'
import { areaOf, branchOf, chooseField, currentField, fields, freshOf, nodeName, practisedSkills, recordOf, skillInfo, skillLabel, skillState, stoodLabel } from './skills'
import { settings } from './store'

/** The small parts Practice's page and windows share. */

/**
 * A skill's mark: the ring its node has on a board, filled as far as its next stop, in the same colours. It
 * pales as the skill fades.
 */
export function SkillMark({ nodeId, size = 26 }: { nodeId: string; size?: number }) {
	const look = useValue(
		'lifeboard:practice-mark',
		() => {
			const state = skillState(nodeId)
			const passes = recordOf(nodeId)?.passes ?? 0
			const type = skillInfo(nodeId)?.type
			const physical = type === 'physical'
			const branch = type === 'branch' ? branchOf(nodeId) : null
			const open = state === 'unlocked' || state === 'solid' || state === 'mastered'
			return {
				state,
				theory: type === 'theory',
				fill: branch?.skills.length ? branch.unlocked / branch.skills.length : state === 'locked' ? 0 : physical ? (open && passes < settings().rules.unlock ? 1 : (nextStop(passes, settings().rules)?.fraction ?? 1)) : open ? 1 : type === 'theory' && recordOf(nodeId)?.read ? 0.5 : 0,
				keep: open && (physical || type === 'theory') ? Math.round(30 + 70 * freshOf(nodeId)) : 100,
			}
		},
		[nodeId]
	)
	const around = 2 * Math.PI * 15
	return (
		<svg className={`lb-prac-mark lb-prac-mark--${look.state}`} style={{ '--keep': `${look.keep}%` } as React.CSSProperties} width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
			<circle className="lb-prac-mark__track" cx="18" cy="18" r="15" />
			{look.fill > 0 && <circle className="lb-prac-mark__fill" cx="18" cy="18" r="15" strokeDasharray={`${around * look.fill} ${around}`} transform="rotate(-90 18 18)" />}
			{look.theory ? <rect className="lb-prac-mark__core" x="12" y="12" width="12" height="12" rx="3" /> : <circle className="lb-prac-mark__core" cx="18" cy="18" r="7" />}
		</svg>
	)
}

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

/** Finds a practised skill by name and hands it over. With `roots`, only one that grows from them. */
export function SkillPicker({ label, onPick, skip = [], roots = '' }: { label: string; onPick: (nodeId: string) => void; skip?: readonly string[]; roots?: string }) {
	const [query, setQuery] = useState('')
	const listId = useId()
	const found = useValue(
		'lifeboard:practice-found',
		() => {
			const want = query.trim().toLowerCase()
			if (!want) return []
			const at = (name: string) => name.toLowerCase().indexOf(want)
			return [...practisedSkills().values()]
				.filter((s) => at(s.name) >= 0 && !skip.includes(s.nodeId) && (!roots || grownFrom(roots).has(s.nodeId)))
				.sort((a, b) => at(a.name) - at(b.name))
				.slice(0, 8)
				.map((s) => ({ ...s, area: nodeName(areaOf(s.nodeId)) }))
		},
		[query, skip, roots]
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
								<small>{s.area}</small>
							</button>
						</li>
					))}
					{!found.length && <li className="lb-prac-dim">No skill by that name in the trees you practise.</li>}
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
	const options = useValue('lifeboard:practice-stood-options', () => stoodOptions(nodeId, value ?? undefined).map((stood) => ({ stood, name: stoodLabel(nodeId, stood) })), [nodeId, value])
	return (
		<Select className="lb-prac-field" aria-label={label} value={value ?? ''} onChange={(next) => onChange(next ? readStoodValue(next) : null)}>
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
