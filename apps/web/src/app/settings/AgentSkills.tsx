import { useValue } from '@lifeboard/canvas'
import { agentSkills, agentSkillUses, setAgentSkillOn, type AgentSkill, type AgentSkillUse } from '@lifeboard/node-kit'
import { ChevronRight, Plus, ScrollText } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { getChatState, subscribeToChat } from '../../agent/chat'
import { formatWhen } from '../formatWhen'
import { NEW_AGENT_SKILL } from './sections'

/** How many uses are listed before "Show more". */
const SHOWN = 10

const usesSaid = (uses: readonly AgentSkillUse[]) =>
	uses[0]
		? `Used ${uses.length === 1 ? 'once' : `${uses.length} times`}, last ${formatWhen(uses[0].at)
				.replace(', ', ' at ')
				.replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}`
		: 'Never used'

/** Settings → Agents, its skills: which there are, whether each is on, and when one was used. */
export function AgentSkills({ onOpen, onChat }: { onOpen: (id: string) => void; onChat: (sessionId: string) => void }) {
	const skills = useValue('lifeboard:settings-agent-skills', agentSkills, [])
	const uses = useValue('lifeboard:settings-agent-skill-uses', () => agentSkillUses(), [])

	return (
		<section className="lb-settings">
			<div className="lb-askills__top">
				<h2>Agent Skills</h2>
				<button type="button" className="lb-btn lb-btn--primary lb-btn--icon" onClick={() => onOpen(NEW_AGENT_SKILL)}>
					<Plus size={14} aria-hidden="true" />
					New skill
				</button>
			</div>
			<p className="lb-settings__hint">
				Instructions the agent opens when a task calls for them. It always sees what each one is for. Switch one off and it
				won’t.
			</p>
			<ul className="lb-askills">
				{skills.map((skill) => (
					<SkillRow key={skill.id} skill={skill} uses={uses.filter((use) => use.skill === skill.id)} onOpen={() => onOpen(skill.id)} />
				))}
				{!skills.length && <li className="lb-askills__none">There are none yet.</li>}
			</ul>
			{uses.length > 0 && (
				<>
					<h3 className="lb-askills__sub">Last Used</h3>
					<AgentSkillHistory uses={uses} names={new Map(skills.map((s) => [s.id, s.name]))} onChat={onChat} />
				</>
			)}
		</section>
	)
}

function SkillRow({ skill, uses, onOpen }: { skill: AgentSkill; uses: readonly AgentSkillUse[]; onOpen: () => void }) {
	const Icon = skill.builtIn?.icon ?? ScrollText
	return (
		<li className="lb-askills__row" data-off={!skill.on || undefined}>
			<span className="lb-extmarket__icon" aria-hidden="true">
				<Icon size={17} />
			</span>
			<div className="lb-askills__text">
				<div className="lb-askills__name">
					{/* The name is the button and covers the row, as on the extensions' cards. */}
					<button type="button" className="lb-askills__open" onClick={onOpen}>
						{skill.name}
					</button>
					<span className="lb-askills__tag">{skill.builtIn ? `Comes with Lifeboard${skill.changed ? ', changed by you' : ''}` : 'Yours'}</span>
				</div>
				<p>{skill.when}</p>
				<p className="lb-askills__uses">{usesSaid(uses)}</p>
			</div>
			<input
				type="checkbox"
				className="lb-toggle__input lb-askills__switch"
				checked={skill.on}
				onChange={(e) => setAgentSkillOn(skill.id, e.target.checked)}
				aria-label={`Let the agent use ${skill.name}`}
			/>
			<ChevronRight size={16} aria-hidden="true" className="lb-askills__go" />
		</li>
	)
}

/** Uses, the latest first, each with what was asked and the way back to that chat. `names` for a list of more than one skill's. */
export function AgentSkillHistory({ uses, names, onChat }: { uses: readonly AgentSkillUse[]; names?: ReadonlyMap<string, string>; onChat: (sessionId: string) => void }) {
	const [all, setAll] = useState(false)
	// A chat is on the computer it was had on, and can only be opened where the agent still has it.
	const { chats } = useSyncExternalStore(subscribeToChat, getChatState)
	const known = names ? uses.filter((use) => names.has(use.skill)) : uses
	return (
		<>
			<ul className="lb-askills">
				{(all ? known : known.slice(0, SHOWN)).map((use) => (
					<li key={use.id} className="lb-askills__use">
						<time dateTime={new Date(use.at).toISOString()}>{formatWhen(use.at)}</time>
						<div>
							{names && <strong>{names.get(use.skill)}</strong>}
							<p>{use.asked ? `“${use.asked}”` : 'By an agent of your own'}</p>
						</div>
						{use.chat && chats.some((chat) => chat.sessionId === use.chat) && (
							<button type="button" className="lb-btn lb-btn--tiny" onClick={() => onChat(use.chat!)}>
								Open the chat
							</button>
						)}
					</li>
				))}
			</ul>
			{known.length > SHOWN && (
				<button type="button" className="lb-btn lb-btn--ghost lb-btn--tiny" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `Show all ${known.length}`}
				</button>
			)}
		</>
	)
}
