import { computed, type Computed, type Editor } from '@lifeboard/canvas'
import { AGGREGATE_KINDS } from '../board'
import { getLit } from '../lit'
import { conditionFraction, TIER_AT, TIERS, type NodeState, type NodeStatus } from '../requirements'
import type { NodeStanding } from '../sources'
import { branchProgress, inFinishedBranch } from '../tree/branch'
import { formatFill, nodeFill, type NodeFill } from '../tree/fill'
import { treeStatus } from '../tree/status'
import { isDraftNode } from '../treeDefs'

/** What a skill node shows of how it stands, in bubbles (skill/SkillComponent.tsx) and in hexagons (hex/) alike. */
export interface SkillLook {
	state: NodeState
	/** It and everything below it is unlocked. */
	done: boolean
	/** How full its ring is, 0 to 1. */
	fraction: number
	caption: string
	/** Bronze, Silver, Gold by evidence: 1 to 3, and 0 for none or a skill that is practised. */
	tier: number
	/** Solid 1, mastered 2 (`NodeStanding`). */
	level: number
	/** How far it has faded, in quarters: drawn again when that shows and not every day. */
	faded: number
	/** Passes counted towards unlocking it, while it is practised and not unlocked. */
	passes: { have: number; need: number } | null
	/** Not one of the skills picked out (lit.ts). */
	aside: boolean
	/** In an import nobody has confirmed. */
	draft: boolean
}

type Of = { nodeId: string; treeId: string; kind: string }

const cached = new WeakMap<Editor, Map<string, Computed<SkillLook>>>()

/** Kept per node and board: its component and the hexagon view both ask, and a tree can have a thousand. */
export function skillLook(editor: Editor, of: Of): SkillLook {
	let looks = cached.get(editor)
	if (!looks) cached.set(editor, (looks = new Map()))
	const key = `${of.treeId}\n${of.nodeId}\n${of.kind}`
	let look = looks.get(key)
	if (!look) looks.set(key, (look = computed(`lifeboard:skill-look:${of.nodeId}`, () => work(editor, of), { isEqual: same })))
	return look.get()
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function work(editor: Editor, { nodeId, treeId, kind }: Of): SkillLook {
	const status = treeStatus(editor, treeId).get(nodeId) ?? null
	const below = AGGREGATE_KINDS.includes(kind) ? progressBelow(editor, nodeId) : null
	// You and a pillar light up once anything under them is unlocked; until then they are in reach.
	const state = below ? (below.lit ? 'unlocked' : 'available') : (status?.state ?? 'locked')
	const standing: NodeStanding | null = below ? null : (status?.standing ?? null)
	return {
		state,
		// Gold once it and everything below it is unlocked, blue while only it is.
		done: state === 'unlocked' && inFinishedBranch(editor, nodeId),
		...ringOf(nodeFill(editor, nodeId), below, status),
		tier: standing ? 0 : (status?.mastery.tier ?? 0),
		level: standing?.level ?? 0,
		faded: standing && state === 'unlocked' ? Math.round((1 - standing.fresh) * 4) : 0,
		passes: standing && state === 'available' && standing.need > 1 ? { have: standing.have, need: standing.need } : null,
		aside: getLit()?.nodeIds.has(nodeId) === false,
		draft: isDraftNode(treeId, nodeId),
	}
}

/** For Mastery and a pillar: the trees below it, and whether anything there is unlocked yet (tree/branch.ts). */
function progressBelow(editor: Editor, nodeId: string): { trees: string; lit: boolean } {
	const { trees, unlocked } = branchProgress(editor, nodeId)
	return { trees: `${trees} ${trees === 1 ? 'tree' : 'trees'}`, lit: unlocked > 0 }
}

/**
 * The ring and its caption. Something below the node: the fill as a share ("2.4%"), since its works
 * weigh differently by the list they are on. Only a list of its own: its works ("1/25"), whether or
 * not it is unlocked yet. Neither: its requirement, then its mastery.
 */
function ringOf(fill: NodeFill | null, aggregate: { trees: string } | null, status: NodeStatus | null): { fraction: number; caption: string } {
	const fraction = fill?.fraction ?? 0
	// A skill being practised says how that stands: its share of the tree says nothing about it.
	if (!aggregate && status?.standing && status.state !== 'locked') return status.standing
	if (aggregate) return { fraction, caption: `${aggregate.trees} · ${formatFill(fraction)}` }
	if (fill?.below) return { fraction, caption: formatFill(fraction) }
	if (fill?.works) return { fraction, caption: `${fill.works.done}/${fill.works.total}` }
	return ringFor(status)
}

function ringFor(status: NodeStatus | null): { fraction: number; caption: string } {
	if (!status) return { fraction: 0, caption: 'Locked' }
	if (status.state === 'locked') return { fraction: 0, caption: 'Locked' }
	if (status.state === 'available') {
		const unmet = status.conditions.find((c) => !c.met)
		return { fraction: conditionFraction(status), caption: unmet ? `${unmet.have}/${unmet.need}` : '' }
	}
	const { count, tier, nextAt, ships } = status.mastery
	if (nextAt === null) return { fraction: 1, caption: `${TIERS[2]} · ${count}` }
	const reached = tier === 0 ? 'Unlocked' : TIERS[tier - 1]
	// Enough evidence for the next tier, but every tier also asks for one more made thing.
	if (count >= nextAt && ships < tier + 1) return { fraction: 1, caption: `${reached} · needs a Ship` }
	const from = tier === 0 ? 0 : TIER_AT[tier - 1]!
	return {
		fraction: Math.min(1, (count - from) / (nextAt - from)),
		caption: `${reached} · ${count}/${nextAt}`,
	}
}
