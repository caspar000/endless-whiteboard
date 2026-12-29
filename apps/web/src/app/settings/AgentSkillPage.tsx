import { useValue } from '@lifeboard/canvas'
import {
	agentAsker,
	agentSkills,
	agentSkillUses,
	agentSkillWords,
	keepAgentSkill,
	MAX_AGENT_SKILL_WHEN,
	newerAgentSkill,
	removeAgentSkill,
	saveAgentSkill,
	setAgentSkillOn,
	type AgentSkillWords,
} from '@lifeboard/node-kit'
import { ChevronLeft, ScrollText, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AgentSkillHistory } from './AgentSkills'
import { NEW_AGENT_SKILL } from './sections'

const EMPTY: AgentSkillWords = { name: '', when: '', text: '' }

/** What was typed and not saved, by skill, so that a look at another page doesn't lose it. */
const unsaved = new Map<string, AgentSkillWords>()

/** One agent skill, to read, change or write: Settings → Agents → a skill, or New skill. */
export function AgentSkillPage({
	id,
	onOpen,
	onDraft,
	onChat,
}: {
	id: string
	/** Another skill's page, or `null` for the list. */
	onOpen: (id: string | null) => void
	onDraft: (text: string) => void
	onChat: (sessionId: string) => void
}) {
	const isNew = id === NEW_AGENT_SKILL
	const skill = useValue('lifeboard:agent-skill', () => agentSkills().find((s) => s.id === id), [id])
	const uses = useValue('lifeboard:agent-skill-uses', () => agentSkillUses(id), [id])
	const canAsk = useValue('lifeboard:agent-skill-asker', () => agentAsker() !== null, [])
	const [saved, setSaved] = useState<AgentSkillWords | null>(isNew ? EMPTY : null)
	const [newer, setNewer] = useState<AgentSkillWords | null>(null)
	const [draft, setDraft] = useState(unsaved.get(id))
	const [problem, setProblem] = useState('')

	// Read again when it changes from outside too: a change of the agent's that was accepted, another device.
	useEffect(() => {
		if (!skill) return
		let gone = false
		void Promise.all([agentSkillWords(skill), newerAgentSkill(skill)]).then(([words, fresh]) => {
			if (gone) return
			setSaved(words)
			setNewer(fresh)
		})
		return () => {
			gone = true
		}
	}, [skill])

	const back = (
		<button className="lb-extpage__back" onClick={() => onOpen(null)}>
			<ChevronLeft size={15} />
			Agents
		</button>
	)
	if (!skill && !isNew) {
		return (
			<section className="lb-settings">
				{back}
				<p className="lb-settings__hint">There is no agent skill here. It may have been deleted.</p>
			</section>
		)
	}

	const words = draft ?? saved ?? EMPTY
	const changed = !!draft && !!saved && (['name', 'when', 'text'] as const).some((key) => draft[key] !== saved[key])
	const change = (next: AgentSkillWords | undefined) => {
		if (next) unsaved.set(id, next)
		else unsaved.delete(id)
		setDraft(next)
		setProblem('')
	}
	const save = async () => {
		try {
			const at = await saveAgentSkill(words, isNew ? undefined : id)
			change(undefined)
			if (isNew) onOpen(at)
			else setSaved(words)
		} catch (error) {
			setProblem(error instanceof Error ? error.message : String(error))
		}
	}
	const Icon = skill?.builtIn?.icon ?? ScrollText

	return (
		<>
			<section className="lb-settings">
				{back}
				<header className="lb-extpage__head">
					<span className="lb-extpage__icon" aria-hidden="true">
						<Icon size={24} />
					</span>
					<div className="lb-extpage__ident">
						<h1 className="lb-extpage__name">{skill?.name ?? 'New agent skill'}</h1>
						{skill && <p className="lb-extpage__meta">{skill.builtIn ? `Comes with Lifeboard${skill.changed ? ', changed by you' : ''}` : 'Yours'}</p>}
					</div>
					{skill && (
						<label className="lb-extpage__switch">
							<span>{skill.on ? 'On' : 'Off'}</span>
							<input
								type="checkbox"
								className="lb-toggle__input"
								checked={skill.on}
								onChange={(e) => setAgentSkillOn(skill.id, e.target.checked)}
								aria-label={`Let the agent use ${skill.name}`}
							/>
						</label>
					)}
				</header>

				{skill && newer && <Newer newer={newer} onUse={() => (change(undefined), removeAgentSkill(skill.id))} onKeep={() => void keepAgentSkill(skill)} />}

				<form
					className="lb-askill"
					onSubmit={(event) => {
						event.preventDefault()
						void save()
					}}
				>
					{!skill?.builtIn && (
						<label>
							<span>Name</span>
							<input value={words.name} placeholder="Weekly review" autoFocus={isNew} onChange={(e) => change({ ...words, name: e.target.value })} />
						</label>
					)}
					<label>
						<span>
							When to use it <small>The agent decides by this line</small>
						</span>
						<input
							value={words.when}
							maxLength={MAX_AGENT_SKILL_WHEN}
							placeholder="Sum up the week from my journal and practice log."
							onChange={(e) => change({ ...words, when: e.target.value })}
						/>
					</label>
					<label>
						<span>
							Instructions <small>Markdown</small>
						</span>
						<textarea
							value={words.text}
							spellCheck={false}
							placeholder={'What to do, step by step, and what a good result looks like.'}
							onChange={(e) => change({ ...words, text: e.target.value })}
						/>
					</label>
					{problem && (
						<p className="lb-askill__problem" role="alert">
							{problem}
						</p>
					)}
					<div className="lb-askill__actions">
						<button type="submit" className="lb-btn lb-btn--primary" disabled={!changed}>
							Save
						</button>
						{changed && !isNew && (
							<button type="button" className="lb-btn" onClick={() => change(undefined)}>
								Discard changes
							</button>
						)}
						{canAsk && (
							<button
								type="button"
								className="lb-btn lb-btn--icon"
								onClick={() => onDraft(skill ? `Change the agent skill “${skill.name}”: ` : 'Write me an agent skill that ')}
							>
								<Sparkles size={14} aria-hidden="true" />
								{skill ? 'Ask the agent to change it' : 'Ask the agent to write it'}
							</button>
						)}
						{skill?.builtIn && skill.changed && (
							<button
								type="button"
								className="lb-btn lb-btn--ghost"
								onClick={() => {
									if (!window.confirm(`Put ${skill.name} back as it came? Your changes to it are lost.`)) return
									change(undefined)
									removeAgentSkill(skill.id)
								}}
							>
								Restore the original
							</button>
						)}
						{skill && !skill.builtIn && (
							<button
								type="button"
								className="lb-btn lb-btn--ghost"
								onClick={() => {
									if (!window.confirm(`Delete the agent skill ${skill.name}?`)) return
									change(undefined)
									removeAgentSkill(skill.id)
									onOpen(null)
								}}
							>
								Delete
							</button>
						)}
					</div>
				</form>
			</section>

			{skill && (
				<section className="lb-settings">
					<h2>{uses.length ? `Used ${uses.length === 1 ? 'once' : `${uses.length} times`}` : 'Never used'}</h2>
					{uses.length > 0 && <AgentSkillHistory uses={uses} onChat={onChat} />}
				</section>
			)}
		</>
	)
}

/** The app brought a newer version of a skill the person has changed. Theirs stays until they say otherwise. */
function Newer({ newer, onUse, onKeep }: { newer: AgentSkillWords; onUse: () => void; onKeep: () => void }) {
	const [open, setOpen] = useState(false)
	return (
		<div className="lb-askill__newer" role="status">
			<p>
				<strong>A newer version is available.</strong> The agent still works by yours.
			</p>
			<div className="lb-askill__actions">
				<button type="button" className="lb-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
					{open ? 'Hide the new version' : 'Read the new version'}
				</button>
				<button type="button" className="lb-btn" onClick={() => window.confirm('Use the new version? Your changes are lost.') && onUse()}>
					Use the new one
				</button>
				<button type="button" className="lb-btn lb-btn--ghost" onClick={onKeep}>
					Keep mine
				</button>
			</div>
			{open && (
				<pre tabIndex={0}>
					{newer.when}
					{'\n\n'}
					{newer.text}
				</pre>
			)}
		</div>
	)
}
