import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	DEFAULT_EFFORT,
	DEFAULT_MODEL_SLUG,
	findAgentModel,
	getAgentModels,
	getAgentModelSelection,
	resolveSelection,
	setAgent,
	setAgentEffort,
	setAgentModel,
	setAgentModels,
} from './models'
import type { AgentInfo, AgentModelInfo } from './protocol'

/**
 * The catalogue's job is to never hand the host something it will refuse. A slug or level the far side
 * rejects is a failed turn, after the user has typed their request.
 */

const ALL: AgentModelInfo['efforts'] = ['low', 'medium', 'high', 'xhigh', 'max']
const OFFERED: AgentModelInfo[] = [
	{ slug: 'claude-opus-5-6', name: 'Opus 5.6', efforts: ALL },
	{ slug: 'claude-sonnet-5-6', name: 'Sonnet 5.6', efforts: ALL },
	{ slug: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: [] },
]

const claude = (models = OFFERED, state: AgentInfo['state'] = 'ok') => ({ id: 'claude', state, models })
const codex = (models: AgentModelInfo[] = [{ slug: 'gpt-6', name: 'GPT-6', efforts: ['low', 'medium'] }]) => ({
	id: 'codex',
	state: 'ok' as const,
	models,
})

beforeEach(() => setAgentModels([claude()]))

describe('the host’s list', () => {
	it('is what the picker shows, in its order', () => {
		expect(getAgentModels().map((model) => model.name)).toEqual(['Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'])
		// A host that could not read its list says nothing, rather than offering nothing.
		setAgentModels([claude([])])
		expect(getAgentModels()).toHaveLength(3)
	})

	it('has the panel’s default, at a level that model has', () => {
		expect(findAgentModel(DEFAULT_MODEL_SLUG)?.efforts.map((effort) => effort.value)).toContain(DEFAULT_EFFORT)
	})

	it('changes the selection only for as long as the chosen model is away', () => {
		setAgentModel('claude-opus-5-6')
		setAgentModels([claude(OFFERED.slice(1))])
		expect(getAgentModelSelection().model).toBe(DEFAULT_MODEL_SLUG)
		setAgentModels([claude()])
		expect(getAgentModelSelection().model).toBe('claude-opus-5-6')
	})
})

describe('resolving a stored pair', () => {
	it('keeps a pair still on offer', () => {
		expect(resolveSelection('claude', 'claude-opus-5-6', 'max')).toEqual({ agent: 'claude', model: 'claude-opus-5-6', effort: 'max' })
	})

	it('moves a replaced model to the current one of its family', () => {
		expect(resolveSelection('claude', 'claude-opus-5', 'low')).toEqual({ agent: 'claude', model: 'claude-opus-5-6', effort: 'low' })
		expect(resolveSelection('claude', 'claude-haiku-4-5', 'low')).toEqual({ agent: 'claude', model: 'claude-haiku-5-5', effort: null })
	})

	it('falls back to the default for one with no family here', () => {
		expect(resolveSelection('claude', 'gpt-9', 'low')).toEqual({ agent: 'claude', model: DEFAULT_MODEL_SLUG, effort: 'low' })
		expect(resolveSelection('claude', null, null)).toEqual({ agent: 'claude', model: DEFAULT_MODEL_SLUG, effort: DEFAULT_EFFORT })
	})

	it('falls back to the panel’s level, not to the dearer one the model would pick', () => {
		expect(resolveSelection('claude', 'claude-opus-5-6', 'ludicrous').effort).toBe(DEFAULT_EFFORT)
	})
})

describe('the stored selection', () => {
	beforeEach(() => {
		// The store is module state; each test sets it explicitly rather than depending on the last.
		setAgentModel(DEFAULT_MODEL_SLUG)
		setAgentEffort(DEFAULT_EFFORT)
	})

	it('carries the level across a model switch', () => {
		// The point of carrying it: somebody who has settled on `low` and moves up to Opus wants Opus at
		// low, not Opus at whatever the provider ships as its default.
		setAgentEffort('low')
		setAgentModel('claude-opus-5-6')
		expect(getAgentModelSelection()).toEqual({ agent: 'claude', model: 'claude-opus-5-6', effort: 'low' })
	})

	it('drops the level for a model that has none, and restores one on the way back', () => {
		setAgentEffort('max')
		setAgentModel('claude-haiku-5-5')
		expect(getAgentModelSelection()).toEqual({ agent: 'claude', model: 'claude-haiku-5-5', effort: null })

		// Coming back cannot restore `max` — the store no longer holds it — so it lands on the panel's
		// default rather than on nothing, and notably not on the model's more expensive `high`.
		setAgentModel('claude-opus-5-6')
		expect(getAgentModelSelection()).toEqual({ agent: 'claude', model: 'claude-opus-5-6', effort: DEFAULT_EFFORT })
	})

	it('returns the same object between changes', () => {
		// `useSyncExternalStore` re-renders forever on a snapshot rebuilt per read.
		expect(getAgentModelSelection()).toBe(getAgentModelSelection())
	})
})

describe('more than one agent', () => {
	beforeEach(() => {
		setAgentModels([claude(), codex()])
		setAgentModel('claude-opus-5-6')
		setAgentEffort('low')
	})

	it('goes with the model that is picked', () => {
		setAgentModel('gpt-6')
		expect(getAgentModelSelection()).toEqual({ agent: 'codex', model: 'gpt-6', effort: 'low' })
	})

	it('goes back to the model each was left on', () => {
		setAgent('codex')
		expect(getAgentModelSelection().model).toBe('gpt-6')
		setAgent('claude')
		expect(getAgentModelSelection().model).toBe('claude-opus-5-6')
	})

	it('stays with an agent that has no models to offer yet', () => {
		setAgentModels([claude(), codex([])])
		setAgent('codex')
		expect(getAgentModelSelection().agent).toBe('codex')
		setAgentModels([claude(), { ...codex(), models: [{ slug: 'gpt-7', name: 'GPT-7', efforts: [] }] }])
		expect(getAgentModelSelection()).toEqual({ agent: 'codex', model: 'gpt-7', effort: null })
	})

	it('is Claude’s while the host is one from before there were others', () => {
		setAgent('codex')
		setAgentModels([claude()])
		expect(getAgentModelSelection().agent).toBe('claude')
		setAgentModels([claude(), codex()])
		expect(getAgentModelSelection().agent).toBe('codex')
	})

	it('starts with Codex for somebody without Claude who has never picked, and never with OpenCode', async () => {
		vi.resetModules()
		const fresh = await import('./models')
		fresh.setAgentModels([claude([], 'missing'), { ...codex(), id: 'opencode' }])
		expect(fresh.getAgentModelSelection().agent).toBe('claude')
		fresh.setAgentModels([claude([], 'missing'), codex()])
		expect(fresh.getAgentModelSelection().agent).toBe('codex')
	})
})
