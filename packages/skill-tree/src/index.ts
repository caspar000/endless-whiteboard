/**
 * `@lifeboard/skill-tree`: skill trees (docs/skill-tree-plan.md), and the door other extensions add
 * to them through (sources.ts).
 *
 * Reaches the host only through `@lifeboard/node-kit`'s public barrel, like every extension.
 */

// Registers the node types with tldraw's type system. Side-effect import, kept above the exports.
import './shape-types'

export { skillTreeExtension, SKILL_TREE_EXTENSION } from './extension'
export {
	AGGREGATE_KINDS,
	DRAFT_META,
	draftClass,
	ENTRY_TYPE,
	isDraft,
	isEntry,
	isSkill,
	isTree,
	MASTERY,
	SKILL_TYPE,
	TREE_TYPE,
	treeNodes,
	type EntryProps,
	type EntryShape,
	type SkillNodeProps,
	type SkillShape,
	type SkillTreeProps,
	type TreeShape,
} from './board'
export {
	allExercises,
	allModules,
	COUNT_UNITS,
	openNode,
	registerTreeSource,
	standingOf,
	type TreeMaker,
	type ConditionStatus,
	type Evidence,
	type CountUnit,
	type Exercise,
	type ExerciseCount,
	type ExerciseShow,
	type ExerciseValue,
	type Module,
	type RoutineStep,
	type RequirementContext,
	type RequirementKind,
	type TreeItem,
	type TreeItemLook,
	type TreeSource,
	type NodeStanding,
} from './sources'
export { parseSetLine, saySetLine, SET_KINDS, type SetKind, type SetLine } from './setLine'
export { GEM, GEM_MARKS, RANK_COLOURS, RANKS } from './ranks'
export { grownFrom, LEARNING, rootsOn, treesOf, useOnBoard, type OnBoard } from './onBoard'
export { registerSkillPart, skillParts, type SkillPart } from './skillParts'
export { getLit, lightNodes, putOut, type Lit } from './lit'
export { asksForTick, evaluateTree, masteryOf, opensNext, parseRequirements, testIn, type Condition, type NodeStatus, type TreeNode } from './requirements'
export { prerequisitesOf } from './tree/prerequisites'
export { parentsOf, reachFrom, treeGraph, type TreeGraph } from './views'
export { treeStatus } from './tree/status'
export {
	forgetMaker,
	getTreeDef,
	getTreeDefs,
	liveTreeDefs,
	NODE_FIELDS,
	replaceTreeDefs,
	setTicked,
	setTreeDefsPersistence,
	updateTreeMeta,
	upsertNodeDefs,
	type NodeDef,
	type TreeDef,
	type TreeDefs,
} from './treeDefs'
export { deleteTree, EMPTY_TREE, freeTreeId, makeTrees, type MadeTrees } from './treeMaking'
export { asWritten, firstTreeId, isMap, list, parseTrees, qualify, slug, text, type DocNode, type DocTree } from './treeYaml'
export { boardHasTreeDraft, confirmTrees, discardTrees, importTrees, treeDoc, treeGoals, treePrefix } from './treeIO'
export { syncBoard } from './treeSync'
export { holdImport, isImporting, onImportEnd, whileImporting } from './importing'
export { getWork, working } from './progress'
export { makeItemId, todayIso } from './ids'
export { isAutomated, isDevBuild } from './env'
export { entryNodeDefinition } from './entry/definition'
export { skillNodeDefinition } from './skill/definition'
export { treeNodeDefinition } from './tree/definition'
