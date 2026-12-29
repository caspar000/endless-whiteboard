import type { LucideIcon } from 'lucide-react'
import type { OperationContext } from './operations'
import { isExtensionEnabled } from './registry'
import { extensionStore, newRecordId, type StoreRecord } from './stores'

/**
 * Agent skills: instructions for one kind of task, which the agent opens when a request calls for them
 * (`agent.skill.open`). It is always told the name of each one that is on and when to use it. Some come
 * with an extension (`Extension.agentSkills`), and the rest are the person's own, from Settings → Agents.
 *
 * "Agent skill" in full everywhere, since a skill in this app is something a person practises.
 */
export interface BuiltInAgentSkill {
	/** Public and lasting: the person's changes to it are kept under this. */
	id: string
	name: string
	/** One line the agent decides by, after "Use it to". */
	when: string
	icon?: LucideIcon
	/** Its instructions, in markdown. */
	load: () => Promise<string>
}

/** What a skill says, whoever wrote it. */
export interface AgentSkillWords {
	name: string
	when: string
	text: string
}

/** One of the person's own, or what they changed of one that came with the app. */
interface StoredAgentSkill extends StoreRecord {
	/** Switched off. */
	off?: boolean
	words?: AgentSkillWords
	/** For a change to a built-in one: which version of it was changed (`versionOf`), to tell when the app brings a newer one. */
	from?: string
}

export interface AgentSkill {
	id: string
	name: string
	when: string
	on: boolean
	/** It came with the app or an extension. */
	builtIn: BuiltInAgentSkill | null
	/** A built-in one the person has changed. */
	changed: boolean
}

/** One opening of a skill by an agent. That it read the skill, not that it did as it says. */
export interface AgentSkillUse extends StoreRecord {
	skill: string
	at: number
	/** The message it was opened for, and when that was sent. Missing for an agent outside the panel. */
	asked?: string
	askedAt?: number
	/** The conversation, for opening it again. */
	chat?: string
}

/** The agent is told every `when` with every message, and some agents cut a tool's description at 2,000 characters. */
export const MAX_AGENT_SKILL_WHEN = 200
const MAX_ASKED = 200
/** The oldest go first. */
const MAX_USES = 1000

const text = (value: unknown): value is string => typeof value === 'string'

const skillStore = extensionStore<StoredAgentSkill>('ext.lifeboard.agent-skills', (r) => {
	if (!text(r.id)) return null
	const w = r.words as Partial<AgentSkillWords> | undefined
	return {
		id: r.id,
		...(r.off === true ? { off: true } : {}),
		...(w && text(w.name) && text(w.when) && text(w.text) ? { words: { name: w.name, when: w.when, text: w.text } } : {}),
		...(text(r.from) ? { from: r.from } : {}),
	}
})

const useStore = extensionStore<AgentSkillUse>('ext.lifeboard.agent-skill-uses', (r) =>
	text(r.id) && text(r.skill) && typeof r.at === 'number'
		? {
				id: r.id,
				skill: r.skill,
				at: r.at,
				...(text(r.asked) ? { asked: r.asked } : {}),
				...(typeof r.askedAt === 'number' ? { askedAt: r.askedAt } : {}),
				...(text(r.chat) ? { chat: r.chat } : {}),
			}
		: null
)

/** The app saves these beside the extensions' own. */
export const agentSkillStores = [skillStore, useStore] as const

const builtIns = new Map<string, { skill: BuiltInAgentSkill; owner: string }>()

export function registerAgentSkill(skill: BuiltInAgentSkill, owner: string): void {
	builtIns.set(skill.id, { skill, owner })
}

/** Used by tests to get a clean slate. */
export function clearAgentSkills(): void {
	builtIns.clear()
	skillStore.replace({})
	useStore.replace({})
}

/** Every skill, the app's first and then the person's own, in the order they were made. Reactive. */
export function agentSkills(): AgentSkill[] {
	const stored = skillStore.get()
	const theApps = [...builtIns.values()]
		.filter(({ owner }) => isExtensionEnabled(owner))
		.map(({ skill }): AgentSkill => {
			const mine = stored[skill.id]
			return { id: skill.id, name: skill.name, when: mine?.words?.when ?? skill.when, on: !mine?.off, builtIn: skill, changed: !!mine?.words }
		})
	const own = Object.values(stored)
		// A changed built-in one keeps `from`, so it isn't taken for the person's own while its extension is off.
		.filter((s) => s.words && s.from === undefined)
		.sort((a, b) => a.id.localeCompare(b.id))
		.map((s): AgentSkill => ({ id: s.id, name: s.words!.name, when: s.words!.when, on: !s.off, builtIn: null, changed: false }))
	return [...theApps, ...own]
}

const plain = (name: string) => name.trim().toLowerCase()

/** One by its id or name. */
export const findAgentSkill = (asked: string): AgentSkill | undefined => {
	const all = agentSkills()
	return all.find((s) => s.id === asked) ?? all.find((s) => plain(s.name) === plain(asked))
}

export async function agentSkillWords(skill: AgentSkill): Promise<AgentSkillWords> {
	const { name, when } = skill
	return { name, when, text: skillStore.one(skill.id)?.words?.text ?? (await skill.builtIn?.load()) ?? '' }
}

/** What the app says, whatever the person made of it. */
export const originalWords = async ({ name, when, load }: BuiltInAgentSkill): Promise<AgentSkillWords> => ({ name, when, text: await load() })

/** Short, and different for different words (FNV-1a). */
function versionOf({ when, text }: AgentSkillWords): string {
	let hash = 0x811c9dc5
	for (const char of `${when}\n${text}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
	return (hash >>> 0).toString(36)
}

/** Why a skill can't say this, or `null`. */
export function agentSkillProblem(words: AgentSkillWords, id?: string): string | null {
	if (!words.name.trim()) return 'Give it a name.'
	if (!words.when.trim()) return 'Say when to use it. The agent decides by that line.'
	if (words.when.trim().length > MAX_AGENT_SKILL_WHEN) return `Keep "When to use it" under ${MAX_AGENT_SKILL_WHEN} characters.`
	if (!words.text.trim()) return 'Write its instructions.'
	const taken = agentSkills().find((s) => s.id !== id && plain(s.name) === plain(words.name))
	return taken ? `There is already an agent skill called ${taken.name}.` : null
}

/** Saves a skill, a new one without an id, and returns its id. A built-in one put back as it was is no longer changed. */
export async function saveAgentSkill(words: AgentSkillWords, id: string = newRecordId()): Promise<string> {
	const builtIn = builtIns.get(id)?.skill
	const next = { name: builtIn?.name ?? words.name.trim(), when: words.when.replace(/\s+/g, ' ').trim(), text: words.text.trim() }
	const problem = agentSkillProblem(next, id)
	if (problem) throw new Error(problem)
	const { off } = skillStore.one(id) ?? {}
	const original = builtIn && (await originalWords(builtIn))
	const same = original && original.when === next.when && original.text.trim() === next.text
	skillStore.put({ id, ...(off ? { off } : {}), ...(same ? {} : { words: next }), ...(original && !same ? { from: versionOf(original) } : {}) })
	return id
}

export function setAgentSkillOn(id: string, on: boolean): void {
	const { off: _, ...rest } = skillStore.one(id) ?? { id }
	skillStore.put(on ? rest : { ...rest, off: true })
}

/** Deletes one of the person's own, with its uses. A built-in one goes back to what the app says. */
export function removeAgentSkill(id: string): void {
	if (builtIns.has(id)) {
		if (skillStore.one(id)?.off) skillStore.put({ id, off: true })
		else skillStore.remove(id)
		return
	}
	skillStore.remove(id)
	useStore.remove(...agentSkillUses(id).map((use) => use.id))
}

/** The app's newer words for a built-in skill the person changed an older version of, or `null`. */
export async function newerAgentSkill(skill: AgentSkill): Promise<AgentSkillWords | null> {
	if (!skill.builtIn || !skill.changed) return null
	const original = await originalWords(skill.builtIn)
	return skillStore.one(skill.id)?.from === versionOf(original) ? null : original
}

/** Keeps the person's own words, and stops saying there are newer ones until there are again. */
export async function keepAgentSkill(skill: AgentSkill): Promise<void> {
	const mine = skillStore.one(skill.id)
	if (mine && skill.builtIn) skillStore.put({ ...mine, from: versionOf(await originalWords(skill.builtIn)) })
}

/** When agents opened a skill, or any, the latest first. */
export const agentSkillUses = (skill?: string): AgentSkillUse[] =>
	useStore
		.all()
		.filter((use) => !skill || use.skill === skill)
		.sort((a, b) => b.at - a.at)

/** Opens a skill for whoever asks, and writes it down when that is an agent. Once for each message, however often it looks. */
export async function openAgentSkill(skill: AgentSkill, { agent, asked }: Pick<OperationContext, 'agent' | 'asked'>): Promise<AgentSkillWords> {
	const words = await agentSkillWords(skill)
	if (agent && !(asked && useStore.all().some((use) => use.skill === skill.id && use.askedAt === asked.at))) {
		useStore.put({
			id: newRecordId(),
			skill: skill.id,
			at: Date.now(),
			...(asked ? { asked: asked.text.slice(0, MAX_ASKED), askedAt: asked.at, ...(asked.chat ? { chat: asked.chat } : {}) } : {}),
		})
		useStore.remove(...agentSkillUses().slice(MAX_USES).map((use) => use.id))
	}
	return words
}

/** A new conversation gets its id after its first message, by when a skill may have been opened for it. */
export function setAgentSkillChat(askedAt: number, chat: string): void {
	useStore.put(...useStore.all().filter((use) => use.askedAt === askedAt && !use.chat).map((use) => ({ ...use, chat })))
}
