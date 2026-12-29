import { useValue } from '@lifeboard/canvas'
import { agentSkills, type AgentSkill } from '@lifeboard/node-kit'
import { ScrollText, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

/**
 * Picking an agent skill by hand: `/` at the start of a message lists them, and what is typed after it
 * narrows the list. The picked one goes with that message, and the agent opens it before it starts.
 */
export function useAgentSkillPicker(draft: string, setDraft: (text: string) => void) {
	const [picked, setPicked] = useState<string | null>(null)
	/** The draft Escape was pressed on. Typing on brings the list back. */
	const [dismissed, setDismissed] = useState<string | null>(null)
	const [at, setAt] = useState(0)

	const asked = !picked && draft !== dismissed ? /^\/([^\n]*)$/.exec(draft)?.[1] : undefined
	const found = useValue(
		'lifeboard:agent-skill-picker',
		() => (asked === undefined ? [] : agentSkills().filter((s) => s.on && s.name.toLowerCase().includes(asked.trim().toLowerCase()))),
		[asked]
	)
	const index = Math.min(at, Math.max(found.length - 1, 0))

	const pick = (skill: AgentSkill) => {
		setPicked(skill.name)
		setDraft('')
		setAt(0)
	}
	/** True when the key was for the list. */
	const onKeyDown = (event: KeyboardEvent): boolean => {
		const current = found[index]
		if (!current) {
			if (!picked || draft || event.key !== 'Backspace') return false
			setPicked(null)
			return true
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setAt((index + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length)
		else if (event.key === 'Enter' || event.key === 'Tab') pick(current)
		else if (event.key === 'Escape') setDismissed(draft)
		else return false
		event.preventDefault()
		event.stopPropagation()
		return true
	}
	return { picked, clear: () => setPicked(null), found, index, pick, onKeyDown }
}

const optionId = (skill: AgentSkill) => `lb-agent-skill-${skill.id}`

type Picker = ReturnType<typeof useAgentSkillPicker>

/** What the text box says of the list, whose rows never take the focus from it. */
export const skillPickerAria = ({ found, index }: Picker) =>
	found[index]
		? ({ role: 'combobox', 'aria-expanded': true, 'aria-controls': 'lb-agent-skills', 'aria-activedescendant': optionId(found[index]) } as const)
		: {}

export function AgentSkillMenu({ found, index, pick }: Picker) {
	const list = useRef<HTMLDivElement>(null)
	useEffect(() => {
		list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
	}, [index])
	if (!found.length) return null
	return (
		<div className="lb-agent-pop" data-wide>
			<div className="lb-agent-menu" role="listbox" id="lb-agent-skills" aria-label="Agent skills" ref={list}>
				<p className="lb-agent-menu__title">Agent skills</p>
				{found.map((skill, i) => (
					<div
						key={skill.id}
						id={optionId(skill)}
						role="option"
						aria-selected={i === index}
						className="lb-agent-menu__item"
						// The press would take the focus out of the text box.
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => pick(skill)}
					>
						<span className="lb-agent-menu__body">
							<span className="lb-agent-menu__label">{skill.name}</span>
							<span className="lb-agent-menu__description">{skill.when}</span>
						</span>
					</div>
				))}
			</div>
		</div>
	)
}

/** The skill that goes with the message, above the box as the selection is. */
export function AgentSkillChip({ picked, clear }: Picker) {
	if (!picked) return null
	return (
		<div className="lb-agent-context">
			<ScrollText size={12} aria-hidden="true" />
			<span className="lb-agent-context__label">{picked}</span>
			<button type="button" className="lb-agent-context__remove" onClick={clear} title="Do not use this skill" aria-label={`Do not use ${picked}`}>
				<X size={11} aria-hidden="true" />
			</button>
		</div>
	)
}
