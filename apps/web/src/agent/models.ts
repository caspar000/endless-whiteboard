import type { AgentInfo } from './protocol'

/**
 * Which model answers in the agent panel, and how hard it thinks.
 *
 * Claude Code's own default effort is `high`, which is right for writing code and wrong for "add a note
 * per city": the turn spends more thinking about the request than doing it. So both are on the composer,
 * next to the box, because the choice is made per request.
 *
 * Each agent has models of its own, so the agent is part of the choice. The host sends what the installed
 * ones have (`setAgentModels`). Until it does, the pickers show the list below.
 */

/**
 * The reasoning levels an agent may have.
 *
 * Claude Code quietly lowers `xhigh` and `max` on a model that cannot do them, which is why `efforts`
 * below only offers what each model actually supports — a picker that lets you choose a level and then
 * silently ignores it is worse than one that does not offer it.
 */
export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface EffortOption {
	value: EffortLevel
	label: string
	/**
	 * What picking this costs you, in the panel's own terms.
	 *
	 * Written out because the control exists to be used: "Medium" alone tells you nothing about
	 * whether it is enough for the request you are about to type.
	 */
	description: string
}

export interface AgentModel {
	/** The agent whose model it is. */
	agent: string
	/** What goes on the wire as the turn's `model`. */
	slug: string
	name: string
	/** Empty for a model with no reasoning control, which hides the effort picker entirely. */
	efforts: readonly EffortOption[]
}

/** Every level there is. A model offers some of them, or none. */
const EFFORTS: readonly EffortOption[] = [
	{
		value: 'low',
		label: 'Low',
		description: 'Barely reasons. Right for a request that is really a handful of tool calls.',
	},
	{
		value: 'medium',
		label: 'Medium',
		description: 'Enough to plan a few steps. The panel default.',
	},
	{
		value: 'high',
		label: 'High',
		description: 'More than most board work needs.',
	},
	{
		value: 'xhigh',
		label: 'Extra High',
		description: 'For a request it has to work out before it can start.',
	},
	{
		value: 'max',
		label: 'Max',
		description: 'Thinks as long as it is allowed to. Slow, and the most expensive.',
	},
]

/** What to offer before a host has said. */
const FALLBACK_MODELS: readonly AgentModel[] = [
	{ agent: 'claude', slug: 'claude-opus-5-6', name: 'Opus 5.6', efforts: EFFORTS },
	{ agent: 'claude', slug: 'claude-fable-5-2', name: 'Fable 5.2', efforts: EFFORTS },
	{ agent: 'claude', slug: 'claude-sonnet-5-6', name: 'Sonnet 5.6', efforts: EFFORTS },
	{ agent: 'claude', slug: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: EFFORTS },
]

let models = FALLBACK_MODELS
/** The agent to start with, for somebody who has never picked one. */
let defaultAgent = 'claude'
/** The agents there are. Before a host has said, it may be any. */
let agents: readonly string[] | null = null

/** Every agent's models, in the host's own order. */
export function getAgentModels(): readonly AgentModel[] {
	return models
}

/** What the host's agents offer. One that hasn't said keeps the models it had. */
export function setAgentModels(offered: readonly Pick<AgentInfo, 'id' | 'state' | 'models'>[]): void {
	const next = offered.flatMap((agent) =>
		agent.models.length > 0
			? agent.models.map(({ slug, name, efforts }) => ({
					agent: agent.id,
					slug,
					name,
					efforts: EFFORTS.filter((option) => efforts.includes(option.value)),
				}))
			: models.filter((model) => model.agent === agent.id)
	)
	const stateOf = (id: string) => offered.find((agent) => agent.id === id)?.state
	const known = {
		agents: offered.map((agent) => agent.id),
		// Never OpenCode, which has models for somebody without any account. Some of them learn from what they
		// are sent, so sending a board there is for the user to decide.
		defaultAgent: stateOf('claude') === 'missing' && stateOf('codex') === 'ok' ? 'codex' : 'claude',
	}
	if (JSON.stringify([next, known]) === JSON.stringify([models, { agents, defaultAgent }])) return
	models = next
	;({ agents, defaultAgent } = known)
	// Resolved again from what was stored, which a model leaving the list doesn't erase.
	selection = null
	for (const listener of listeners) listener()
}

/**
 * What a fresh install gets: Sonnet at medium.
 *
 * Not the model's own default (`high`) and not the strongest model, because the panel's median
 * request is a few tool calls against a board the user is looking at. Somebody who wants Opus at max
 * is one click from it and the choice sticks; somebody who never opens the picker should not be
 * paying Opus-at-high prices to be told four notes were added.
 */
export const DEFAULT_MODEL_SLUG = 'claude-sonnet-5-6'
export const DEFAULT_EFFORT: EffortLevel = 'medium'

export interface AgentModelSelection {
	agent: string
	/** Empty while the agent has yet to say which it has. */
	model: string
	/** `null` for a model with no reasoning control — see `AgentModel.efforts`. */
	effort: EffortLevel | null
}

export function findAgentModel(slug: string): AgentModel | null {
	return models.find((model) => model.slug === slug) ?? null
}

/** `claude-opus-5-6` → `claude-opus`. */
const familyOf = (slug: string) => slug.replace(/(-\d+)+(\[.*\])?$/, '')

/**
 * A stored choice, made valid.
 *
 * localStorage outlives the catalog. A model that has been replaced becomes the current one of its
 * family, so somebody on Opus stays on Opus. Neither an unknown model nor an effort level it no longer
 * has may reach the host, whose only answer is a failed turn.
 *
 * An unusable level falls back to the **panel's** default rather than `high`, which is what Claude Code
 * picks for itself: a person who has never opened the picker should not land on the dearer setting.
 */
export function resolveSelection(agent: string, slug: string | null, effort: string | null): AgentModelSelection {
	const own = models.filter((model) => model.agent === agent)
	const wanted = slug || DEFAULT_MODEL_SLUG
	const model =
		own.find((offered) => offered.slug === wanted) ??
		own.find((offered) => familyOf(offered.slug) === familyOf(wanted)) ??
		own.find((offered) => offered.slug === DEFAULT_MODEL_SLUG) ??
		own[0]
	if (!model) return { agent, model: slug ?? '', effort: null }

	const level = [effort, DEFAULT_EFFORT].map((value) => model.efforts.find((option) => option.value === value)).find(Boolean)
	return { agent, model: model.slug, effort: (level ?? model.efforts[0])?.value ?? null }
}

// ---------------------------------------------------------------------------
// The stored selection
// ---------------------------------------------------------------------------

/**
 * localStorage and a module-level store, the same shape as `prefs.ts` and for the same reason: the
 * choice belongs to the person, not to a panel that may be closed.
 *
 * Kept out of `AgentPrefs` deliberately. Everything in there governs whether something outside the
 * browser may touch your boards, and this does not — mixing a taste setting into a security switch
 * makes both harder to reason about.
 */
const AGENT_KEY = 'lifeboard:agent'
const EFFORT_KEY = 'lifeboard:agentEffort'
/** Each agent keeps the model it was left on. Claude's key is the one from when it was the only agent. */
const modelKey = (agent: string) => `lifeboard:agentModel${agent === 'claude' ? '' : `:${agent}`}`

function read(key: string): string | null {
	try {
		return localStorage.getItem(key)
	} catch {
		return null
	}
}

function write(key: string, value: string): void {
	try {
		localStorage.setItem(key, value)
	} catch {
		// Private-mode Safari throws on write. Losing the choice across reloads is not worth handling.
	}
}

/** What was picked, whether or not it is on offer right now. The agent is `null` until one is. */
let chosen: { agent: string | null; model: Record<string, string | null>; effort: string | null } | null = null
/** What that comes to with the models there are. */
let selection: AgentModelSelection | null = null
const listeners = new Set<() => void>()

export function getAgentModelSelection(): AgentModelSelection {
	// Stable between changes: `useSyncExternalStore` loops forever on a snapshot rebuilt per read.
	chosen ??= { agent: read(AGENT_KEY), model: {}, effort: read(EFFORT_KEY) }
	if (!selection) {
		// A host from before there were others doesn't have the one that was picked.
		const agent = chosen.agent && (agents?.includes(chosen.agent) ?? true) ? chosen.agent : defaultAgent
		selection = resolveSelection(agent, (chosen.model[agent] ??= read(modelKey(agent))), chosen.effort)
	}
	return selection
}

export function subscribeToAgentModelSelection(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

function publish(next: AgentModelSelection): void {
	const { agent, model, effort } = next
	chosen = { agent, model: { ...chosen?.model, [agent]: model || null }, effort }
	selection = next
	write(AGENT_KEY, agent)
	if (model) write(modelKey(agent), model)
	// The absence of an effort is itself a choice worth remembering, so a model with none clears the
	// key rather than leaving the previous model's level behind to be picked up later.
	write(EFFORT_KEY, effort ?? '')
	for (const listener of listeners) listener()
}

/** Switches agent, to the model it was last on. */
export function setAgent(agent: string): void {
	const { effort } = getAgentModelSelection()
	publish(resolveSelection(agent, chosen?.model[agent] ?? read(modelKey(agent)), effort))
}

/**
 * Switches model, and agent if it is another's, keeping the effort level where it can.
 *
 * Carrying the level across is the point: somebody who has settled on `low` and moves up to Opus
 * wants Opus at low, not Opus at whatever Anthropic ships as the default. It falls back only when
 * the new model does not offer the level at all.
 */
export function setAgentModel(slug: string): void {
	const { agent, effort } = getAgentModelSelection()
	publish(resolveSelection(findAgentModel(slug)?.agent ?? agent, slug, effort))
}

export function setAgentEffort(effort: EffortLevel): void {
	const { agent, model } = getAgentModelSelection()
	publish(resolveSelection(agent, model, effort))
}
