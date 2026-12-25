import type { AgentModelInfo } from './protocol'

/**
 * Which model answers in the agent panel, and how hard it thinks.
 *
 * Claude Code's own default effort is `high`, which is right for writing code and wrong for "add a note
 * per city": the turn spends more thinking about the request than doing it. So both are on the composer,
 * next to the box, because the choice is made per request.
 *
 * The host sends the models the installed Claude Code has (`setAgentModels`). Until it does, the pickers
 * show the list below.
 */

/**
 * The reasoning levels the Claude Agent SDK accepts.
 *
 * `xhigh` and `max` are quietly downgraded by Claude Code on a model that cannot do them, which is
 * why `efforts` below only offers what each model actually supports — a picker that lets you choose
 * a level and then silently ignores it is worse than one that does not offer it.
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
	/** What goes on the wire and into the SDK's `model` option. */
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
		description: "Claude Code's own default, and more than most board work needs.",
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
	{ slug: 'claude-opus-5-6', name: 'Opus 5.6', efforts: EFFORTS },
	{ slug: 'claude-fable-5-2', name: 'Fable 5.2', efforts: EFFORTS },
	{ slug: 'claude-sonnet-5-6', name: 'Sonnet 5.6', efforts: EFFORTS },
	{ slug: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: EFFORTS },
]

let models = FALLBACK_MODELS

/** The models on offer, in the host's own order. */
export function getAgentModels(): readonly AgentModel[] {
	return models
}

/** The host's list, once it has one. */
export function setAgentModels(offered: readonly AgentModelInfo[]): void {
	if (offered.length === 0) return
	const next = offered.map(({ slug, name, efforts }) => ({
		slug,
		name,
		efforts: EFFORTS.filter((option) => efforts.includes(option.value)),
	}))
	if (JSON.stringify(next) === JSON.stringify(models)) return
	models = next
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
 * A stored pair, made valid.
 *
 * localStorage outlives the catalog. A model that has been replaced becomes the current one of its
 * family, so somebody on Opus stays on Opus. Neither an unknown model nor an effort level it no longer
 * has may reach the host, whose only answer is a failed turn.
 *
 * An unusable level falls back to the **panel's** default rather than `high`, which is what Claude Code
 * picks for itself: a person who has never opened the picker should not land on the dearer setting.
 */
export function resolveSelection(slug: string | null, effort: string | null): AgentModelSelection {
	const wanted = slug || DEFAULT_MODEL_SLUG
	const model =
		findAgentModel(wanted) ??
		models.find((offered) => familyOf(offered.slug) === familyOf(wanted)) ??
		findAgentModel(DEFAULT_MODEL_SLUG) ??
		models[0]
	if (!model) return { model: DEFAULT_MODEL_SLUG, effort: DEFAULT_EFFORT }

	const level = [effort, DEFAULT_EFFORT].map((value) => model.efforts.find((option) => option.value === value)).find(Boolean)
	return { model: model.slug, effort: (level ?? model.efforts[0])?.value ?? null }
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
const MODEL_KEY = 'lifeboard:agentModel'
const EFFORT_KEY = 'lifeboard:agentEffort'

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

/** What was picked, whether or not it is on offer right now. */
let chosen: { model: string | null; effort: string | null } | null = null
/** What that comes to with the models there are. */
let selection: AgentModelSelection | null = null
const listeners = new Set<() => void>()

export function getAgentModelSelection(): AgentModelSelection {
	// Stable between changes: `useSyncExternalStore` loops forever on a snapshot rebuilt per read.
	chosen ??= { model: read(MODEL_KEY), effort: read(EFFORT_KEY) }
	selection ??= resolveSelection(chosen.model, chosen.effort)
	return selection
}

export function subscribeToAgentModelSelection(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

function publish(next: AgentModelSelection): void {
	chosen = selection = next
	write(MODEL_KEY, next.model)
	// The absence of an effort is itself a choice worth remembering, so a model with none clears the
	// key rather than leaving the previous model's level behind to be picked up later.
	write(EFFORT_KEY, next.effort ?? '')
	for (const listener of listeners) listener()
}

/**
 * Switches model, keeping the effort level where it can.
 *
 * Carrying the level across is the point: somebody who has settled on `low` and moves up to Opus
 * wants Opus at low, not Opus at whatever Anthropic ships as the default. It falls back only when
 * the new model does not offer the level at all.
 */
export function setAgentModel(slug: string): void {
	publish(resolveSelection(slug, getAgentModelSelection().effort))
}

export function setAgentEffort(effort: EffortLevel): void {
	publish(resolveSelection(getAgentModelSelection().model, effort))
}
