import { beforeEach, describe, expect, it } from 'vitest'
import {
	DEFAULT_EFFORT,
	DEFAULT_MODEL_SLUG,
	findAgentModel,
	getAgentModels,
	getAgentModelSelection,
	resolveSelection,
	setAgentEffort,
	setAgentModel,
	setAgentModels,
} from './models'
import type { AgentModelInfo } from './protocol'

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

beforeEach(() => setAgentModels(OFFERED))

describe('the host’s list', () => {
	it('is what the picker shows, in its order', () => {
		expect(getAgentModels().map((model) => model.name)).toEqual(['Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'])
		// A host that could not read its list says nothing, rather than offering nothing.
		setAgentModels([])
		expect(getAgentModels()).toHaveLength(3)
	})

	it('has the panel’s default, at a level that model has', () => {
		expect(findAgentModel(DEFAULT_MODEL_SLUG)?.efforts.map((effort) => effort.value)).toContain(DEFAULT_EFFORT)
	})

	it('changes the selection only for as long as the chosen model is away', () => {
		setAgentModel('claude-opus-5-6')
		setAgentModels(OFFERED.slice(1))
		expect(getAgentModelSelection().model).toBe(DEFAULT_MODEL_SLUG)
		setAgentModels(OFFERED)
		expect(getAgentModelSelection().model).toBe('claude-opus-5-6')
	})
})

describe('resolving a stored pair', () => {
	it('keeps a pair still on offer', () => {
		expect(resolveSelection('claude-opus-5-6', 'max')).toEqual({ model: 'claude-opus-5-6', effort: 'max' })
	})

	it('moves a replaced model to the current one of its family', () => {
		expect(resolveSelection('claude-opus-5', 'low')).toEqual({ model: 'claude-opus-5-6', effort: 'low' })
		expect(resolveSelection('claude-haiku-4-5', 'low')).toEqual({ model: 'claude-haiku-5-5', effort: null })
	})

	it('falls back to the default for one with no family here', () => {
		expect(resolveSelection('gpt-9', 'low')).toEqual({ model: DEFAULT_MODEL_SLUG, effort: 'low' })
		expect(resolveSelection(null, null)).toEqual({ model: DEFAULT_MODEL_SLUG, effort: DEFAULT_EFFORT })
	})

	it('falls back to the panel’s level, not to the dearer one the model would pick', () => {
		expect(resolveSelection('claude-opus-5-6', 'ludicrous').effort).toBe(DEFAULT_EFFORT)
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
		expect(getAgentModelSelection()).toEqual({ model: 'claude-opus-5-6', effort: 'low' })
	})

	it('drops the level for a model that has none, and restores one on the way back', () => {
		setAgentEffort('max')
		setAgentModel('claude-haiku-5-5')
		expect(getAgentModelSelection()).toEqual({ model: 'claude-haiku-5-5', effort: null })

		// Coming back cannot restore `max` — the store no longer holds it — so it lands on the panel's
		// default rather than on nothing, and notably not on the model's more expensive `high`.
		setAgentModel('claude-opus-5-6')
		expect(getAgentModelSelection()).toEqual({ model: 'claude-opus-5-6', effort: DEFAULT_EFFORT })
	})

	it('returns the same object between changes', () => {
		// `useSyncExternalStore` re-renders forever on a snapshot rebuilt per read.
		expect(getAgentModelSelection()).toBe(getAgentModelSelection())
	})
})
