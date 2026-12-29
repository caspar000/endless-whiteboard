/**
 * `@lifeboard/node-kit` — the smart-node system.
 *
 * This package is precisely the code that becomes the plugin SDK, gets reused by a future sync
 * server for schema/validation, and runs unchanged outside a browser. Nothing in here may reach
 * for the DOM's storage or file APIs — that belongs behind the app's `PlatformAdapter` (§4.5).
 */

// Registers the built-in node types with tldraw's *type* system (see shape-types.ts). Imported for
// its side effect on the module graph — must stay above the value exports.
import './shape-types'

// The load-bearing seam
export {
	clearNodeRegistry,
	createNodeShapeUtil,
	getDisabledExtensionIds,
	getDisabledExtensions,
	getNodeDefinition,
	getNodeDefinitions,
	getNodeOwner,
	getNodeTypesVersion,
	getVisibleNodeDefinitions,
	isExtensionEnabled,
	isNodeType,
	isNodeTypeEnabled,
	registerNode,
	setDisabledExtensionIds,
	setExtensionEnabled,
	subscribeToNodeDefinitions,
	updateNodeProps,
	type NodeBaseProps,
	type NodeComponentProps,
	type NodeDefinition,
	type QuickLookPreset,
	type NodeShape,
	type NodeToolbarIcon,
} from './registry'
// A node's scale, set by a Shift-drag on a handle (DARK-7).
export { MAX_NODE_SCALE, MIN_NODE_SCALE, SCALE_META_KEY, nodeScale, scaleStep } from './nodeScale'

// Commands: the second load-bearing seam. One table of user-invokable actions that every command
// surface — the ⌘K palette first; Help, keymaps, generated overrides later — reads as a view.
export {
	clearCommandRegistry,
	getCommand,
	getCommands,
	getVisibleCommands,
	getVisibleCommandSources,
	registerCommand,
	registerCommandSource,
	subscribeToCommands,
	type Command,
	type CommandContext,
	type CommandSource,
	type CommandView,
} from './commands'

// Behaviour, as opposed to capability: what an extension does because the board changed. Reactions,
// not claims — `ContentImport` in extensions.ts is the claiming sibling. See hooks.ts for the rules.
export {
	clearHookRegistry,
	fireBoardOpen,
	firePropertyChange,
	fireShapeCreate,
	installBoardHooks,
	registerHooks,
	type BoardHooks,
	type BoardOpenContext,
	type HookSet,
	type PropertyChangeContext,
	type ShapeCreateContext,
} from './hooks'
export { boardIdOf, setBoardOf } from './boards'
export { getResolvedTheme, useResolvedTheme, type ResolvedTheme } from './theme'

// The user's keymap, layered over the table's defaults. `Command.kbd` is the default; this decides
// what a key actually does, and is the only place a chord becomes a command id.
export {
	bindingFor,
	chordFromEvent,
	chordsFor,
	conflictsFor,
	getUserBindings,
	hasUserBinding,
	matchChord,
	normalizeChord,
	parseKbd,
	setUserBindings,
	subscribeToKeymap,
	type ChordMatch,
	type UserBindings,
} from './keymap'

// Operations: the third load-bearing seam. Commands are buttons; operations take named arguments and
// return an answer, which is what a caller that isn't a person at a keyboard needs. The MCP server is
// their first consumer. See `operations.ts` for why this is a sibling table rather than a wider Command.
export {
	clearOperationRegistry,
	coerceArgs,
	commandFromOperation,
	createOperationContext,
	defineOperation,
	fail,
	getOperation,
	getOperations,
	getVisibleOperations,
	ok,
	operationManifest,
	registerOperation,
	registerOperationAsCommand,
	requiredParams,
	runOperation,
	subscribeToOperations,
	toJsonSchema,
	type Args,
	type CoercedArgs,
	type JsonSchemaObject,
	type JsonSchemaProperty,
	type JsonValue,
	type Operation,
	type OperationContext,
	type OperationManifestEntry,
	type OperationImage,
	type Proposed,
	type OperationResult,
	type ParamSpec,
	type ParamType,
	type Params,
	type RegisteredOperation,
} from './operations'

// The core operation surface. Registered by the host's composition root, because these need a
// `BoardBridge` installed to do anything.
export { coreOperations, registerCoreOperations } from './ops'
// For extensions' own operations: which board to act on, and showing the agent at work on it.
export { BOARD_ID_PARAM, reportAgentWork, resolveEditor, type EditorResult } from './ops/shared'
export { createNodeShape, textPropFor } from './nodes/insert'
// Lists of things cards pick from, rank and collect, offered and read by any extension (DARK-11), and
// the drag that carries one item from a card to another.
export {
	ITEM_DRAG_TYPE,
	PLAIN_KIND,
	clearItemSources,
	draggingItem,
	getDraggedItem,
	getItemSources,
	hasDraggedItem,
	isSourceShapeType,
	offeredItemSources,
	parseSourceKey,
	parseTypedItem,
	registerItemSource,
	resolveItemSource,
	setDraggedItem,
	sourceEntries,
	sourceKey,
	sourceKeyOfShape,
	watchSourceKeys,
	type DraggedItem,
	type ItemSource,
	type ResolvedItemSource,
	type SourceChoice,
	type SourceEntry,
	type SourceKind,
} from './itemSources'
// A cover for any item, drawn from its title when it has no picture.
export { generatedCover, hashText } from './generatedCover'
export { titleCase } from './titleCase'
export { useItemCover, useItemCoverState } from './itemCover'
// What extensions say about each other's items (DARK-13): ranked, stamped, and the shape of a cover.
export {
	COVER_ASPECTS,
	aspectRatio,
	clearItemMarks,
	foldText,
	getItemStamps,
	itemRanked,
	matchesSearch,
	registerItemReaction,
	registerItemStamps,
	sameText,
	type ItemReaction,
	type ItemStamp,
	type ItemStamps,
	type OutsideStamp,
	type RankedItem,
	type StampKindInfo,
} from './itemMarks'
// A menu open over a card draws past its edge (DARK-13).
export { cardPopupMenuId, hasCardPopup, useCardPopup } from './cardPopup'
// The app's own `<select>`: searched, filtered, and one or several chosen.
export { Select, type SelectProps } from './Select'
export { SourceSelect, useSourceOptions } from './SourceSelect'
// Records kept outside any board, which the app saves to the vault.
export { keyedStore, type KeyedStore } from './keyedStore'
// ...and the ones named in the manifest, which need no part of the app or the server written for them.
export { extensionStore, filesIn, newRecordId, type ExtensionStore, type StoreRecord } from './stores'
// What an agent wants to change, waiting for a yes.
export {
	agentSkillProblem,
	agentSkills,
	agentSkillUses,
	agentSkillWords,
	clearAgentSkills,
	findAgentSkill,
	keepAgentSkill,
	MAX_AGENT_SKILL_WHEN,
	newerAgentSkill,
	registerAgentSkill,
	removeAgentSkill,
	saveAgentSkill,
	setAgentSkillChat,
	setAgentSkillOn,
	type AgentSkill,
	type AgentSkillUse,
	type AgentSkillWords,
	type BuiltInAgentSkill,
} from './agentSkills'
export { acceptProposal, openProposals, proposals, rejectProposal, runForAgent, type Proposal } from './proposals'
// Windows over the whole app, not one board.
export {
	closeWindow,
	getOpenWindows,
	isWindowOpen,
	minimiseWindow,
	openWindow,
	type ExtensionWindow,
	type ExtensionWindowProps,
	type OpenWindow,
	type WindowParams,
} from './windows'
// Panels beside one board, and the group they and pages go under.
export {
	choosePanel,
	closePanel,
	getChosenPanel,
	getOpenPanel,
	openPanel,
	openPanelGroup,
	panelOpenings,
	panelCommand,
	panelsHere,
	setBoardInFront,
	type BoardInFront,
	type BoardPanel,
	type BoardPanelProps,
	type ExtensionGroup,
} from './panels'
// tldraw's own shapes, described well enough for an agent to create one. Not registry entries — see
// the file's doc comment for why that distinction is load-bearing.
export { NATIVE_SHAPES, createNativeShape, getNativeShape, type NativeShapeSpec } from './nodes/native'

// Where the agent is working, so the board can draw a cursor there. The channel only — the app owns
// what it looks like.
export {
	clearAgentActivity,
	getAgentActivity,
	reportAgentActivity,
	subscribeToAgentActivity,
	type AgentActivity,
	type AgentActivityKind,
} from './agentPresence'

export { agentAsker, setAgentAsker } from './agentAsk'

// The board-capability seam operations run against — installed by the app, like the other bridges.
export {
	clearBoardBridge,
	getBoardBridge,
	setBoardBridge,
	type BoardBridge,
	type BoardSummary,
} from './boardBridge'

// Extensions: the unit the app composes at startup, users toggle in Settings, and plugins ship as.
export {
	actionsForShape,
	clearExtensionRegistry,
	defineNode,
	contentImportFor,
	extensionClipboardHooks,
	fileImportFor,
	getExtension,
	getExtensionFiles,
	getExtensionPage,
	getExtensionStores,
	getAnswerActions,
	getExtensionWindow,
	openAppLink,
	getExtensions,
	getVisibleExtensionPages,
	getTextExtensions,
	getVisibleCanvasOverlays,
	getVisibleCanvasUnderlays,
	isShapeHiddenByExtension,
	registerExtension,
	subscribeToCanvasOverlays,
	type CanvasOverlay,
	type Extension,
	type AnswerAction,
	type ExtensionPage,
	type ExtensionPageProps,
	type ContentImport,
	type ContentImportContext,
	type FileImport,
	type FileImportContext,
	type TextExtensionContext,
	type ShapeAction,
} from './extensions'

// Kinds of board an extension defines (docs/zettelkasten-plan.md, "The seam: board kinds").
export {
	boardKindOf,
	getAllBoardKinds,
	getBoardKind,
	holdBoardToKind,
	type BoardKind,
} from './boardKinds'

// The outbound-request seam for extensions that reach the outside world — implemented by the app.
export { getNetworkBridge, setNetworkBridge, type ExternalText, type NetworkBridge, type ServerJson } from './network'
export { getIconBridge, setIconBridge, type IconBridge } from './icons'

// The storage seam for extensions that own binary content — implemented by the app (§4.5).
export {
	getAssetBridge,
	setAssetBridge,
	useAsset,
	useAssetUrl,
	type AssetBridge,
} from './assets'

export {
	createShapePropsMigrationIds,
	createShapePropsMigrationSequence,
	emptyPropsMigrations,
} from './migrations'
export { NodeEditorPopover } from './NodeEditorPopover'
export { ImageLightbox } from './ImageLightbox'
export { PHONE_QUERY, usePhone } from './usePhone'
export { PageCurl, type CurlSettings } from './PageCurl'
// The one way a node hosts its property/collection strips — see the component's doc comment.
export { NodeStrips } from './NodeStrips'

// Field & facts contracts
export {
	FIELD_TYPES,
	DEFAULT_CURRENCY,
	coerceFieldValue,
	currencySymbol,
	defaultUnitForType,
	fieldKeyLabel,
	fieldValidator,
	formatCurrency,
	formatFieldValue,
	formatNumber,
	normalizeFieldKey,
	numericFieldValue,
	type FieldType,
	type FieldValue,
	type NodeField,
} from './fields'

export {
	areFactsEqual,
	areFactsMapsEqual,
	areValueRecordsEqual,
	collectPropertyIds,
	collectValuesForProperty,
	isEmptyValue,
	listValuesOf,
	type FactsMap,
	type ShapeFacts,
} from './facts'

// The property system: definitions per board, values per shape. Any shape may carry any property.
export {
	PROPERTY_TYPES,
	RATING_MAX,
	STAGE_LABELS,
	STATUS_STAGES,
	defaultUnitForType as defaultUnitForPropertyType,
	emptyValueForType,
	isChoiceType,
	isListType,
	isNumericType,
	nameFromPropertyKey,
	propertyDefValidator,
	propertyIdFromName,
	propertyValueValidator,
	TAGS_PROPERTY_ID,
	type PropertyDef,
	type PropertyType,
	type PropertyValue,
	type StatusStage,
} from './properties/types'
/**
 * Option colouring. Exported because the *help page* renders mock cards and has to paint their chips
 * the same colour the real card would — a help page that invents its own palette is a help page that
 * stops matching the app the first time this hash changes. And because anything drawing an option
 * *outside* a chip — a highlight painted into a book, say — has to match it for the same reason.
 */
export { choiceStyle, optionHue, optionStyle, stageForOption, stageStyle } from './properties/options'
export {
	coercePropertyValue,
	formatPropertyValue,
	groupKeysForValue,
	numericPropertyValue,
} from './properties/format'
export {
	convertAmount,
	currenciesUsed,
	getCurrentRates,
	mergeRates,
	normaliseCurrency,
	rateBetween,
	setCurrentRates,
	type ManualRates,
	type RateTable,
} from './properties/rates'
export {
	createProperty,
	syncPropertyOptions,
	deleteProperty,
	findProperty,
	mergeProperties,
	parsePropertyRegistry,
	propertyMap,
	readPropertyRegistry,
	updateProperty,
} from './properties/schema'
export {
	attachProperty,
	orderedPropertyIds,
	readHiddenPropertyIds,
	readShapeProperties,
	readShapePropertyDefs,
	readShapePropertyUnits,
	removeShapeProperty,
	setShapePropertyHidden,
	setShapePropertyOrder,
	setShapePropertyUnit,
	shapeCarriesProperty,
	unitForShapeProperty,
	updateShapeProperties,
	type ShapeProperties,
	type ShapePropertyUnits,
} from './properties/values'

// Node definitions. The markdown note lives in `@lifeboard/note-markdown` — the first extracted
// extension package; item and rollup stay here as deprecated, schema-only legacy types.
export {
	ITEM_NODE_TYPE,
	itemNodeDefinition,
	toTemplateFields,
	type ItemNodeProps,
} from './nodes/item/definition'
export {
	deleteFieldTemplate,
	readFieldTemplates,
	saveFieldTemplate,
	type FieldTemplate,
} from './nodes/item/templates'
export {
	ROLLUP_NODE_TYPE,
	rollupNodeDefinition,
	type RollupNodeProps,
} from './nodes/rollup/definition'


// The table node: a live, read-only view of the board. Replaces the rollup, and absorbs its big number.
export {
	TABLE_MIN_HEIGHT,
	TABLE_NODE_TYPE,
	tableNodeDefinition,
	tablesExtension,
	type TableNodeProps,
} from './nodes/table/definition'
export {
	DEFAULT_MAX_ROWS,
	FILTER_OPS,
	LABEL_COLUMN,
	LAYOUT_MODES,
	SUMMARY_OPS,
	TABLE_SCOPES,
	columnTitle,
	defaultTableProps,
	filterOpsForType,
	summaryIsCount,
	summaryIsPercent,
	summaryKeepsUnit,
	summaryLabel,
	summaryOpsForType,
	type FilterOp,
	type LayoutMode,
	type MoneyConfig,
	type SummaryOp,
	type TableColumn,
	type TableFilter,
	type TableSort,
	type TableSource,
} from './nodes/table/spec'
export {
	EMPTY_TABLE,
	moneyOutcome,
	queryTable,
	sharedUnit,
	summarise,
	type MoneyContext,
	type TableGroup,
	type TableResult,
	type TableRow,
} from './nodes/table/query'
export { areTableResultsEqual, getTableResult } from './nodes/table/engine'
// The views a table can be drawn as — one entry per `LayoutMode`. Exported because the Help page is
// generated from registries wherever one exists, and this is the registry for "how can a view look".
export {
	getViewDefinition,
	getViewDefinitions,
	type ViewDefinition,
	type ViewProps,
} from './nodes/table/views'
// A placing view (the kanban) moves its members into their lanes. The app installs this once per
// board, beside its other store-level behaviours — see Board.tsx.
export { placeViewMembers } from './nodes/table/views/placement'
// The inverse gesture: dragging a card off a view's lanes takes its property with it.
export { watchViewDragOut } from './nodes/table/views/interaction'
export { setViewMode } from './nodes/table/views/mode'
export { readViewHome, type ViewHome } from './nodes/table/views/ownership'
export {
	ROLLUPS_TO_TABLES_MIGRATION_ID,
	rollupsToTablesMigrations,
} from './nodes/table/rollupsToTables'

// Rollup engine
export {
	AGG_OPS,
	EMPTY_ROLLUP,
	FORMAT_STYLES,
	SOURCE_SCOPES,
	aggregate,
	formatRollupValue,
	type AggOp,
	type FormatStyle,
	type RollupAgg,
	type RollupFormat,
	type RollupResult,
	type RollupRow,
	type RollupSource,
	type SourceScope,
} from './nodes/rollup/aggregate'
export {
	getPageEdges,
	getPageFacts,
	getRollupResult,
	// The one-shot counterpart to `getPageFacts`, for callers that ask once rather than render.
	readPageFacts,
	rollupStats,
	shapeFacts,
} from './nodes/rollup/engine'
export { shapeLabel } from './properties/labels'
export { ITEMS_TO_NOTES_MIGRATION_ID, itemsToNotesMigrations } from './properties/itemsToNotes'
export { REMOVE_HEALTH_NODES_MIGRATION_ID, removeHealthNodesMigrations } from './removeHealthNodes'
export { habitShapeSequence, REMOVE_HABIT_NODES_MIGRATION_ID, removeHabitNodesMigrations } from './removeHabitNodes'
export {
	EDGE_DIRECTIONS,
	EDGE_DIRECTION_LABELS,
	EMPTY_EDGE_INDEX,
	areEdgeIndexesEqual,
	buildEdgeIndex,
	edgesTouching,
	otherEnd,
	type Edge,
	type EdgeDirection,
	type EdgeIndex,
} from './edges'
// Writing relations, next to reading them — one definition of what an edge is. `isHiddenRelation` is
// the one place that answers "is this relation drawn?", so no reader can disagree with another.
export {
	HIDDEN_RELATION_META,
	connectShapes,
	deleteRelationsWithShapes,
	disconnectShapes,
	isHiddenRelation,
	isRelation,
	relationEnds,
	setRelationHidden,
	type ConnectOptions,
	type HistoryOptions,
} from './relations'
// How much of the wiring the board draws — the other half of hiding, and a per-board view.
export {
	DEFAULT_RELATION_VIEW,
	RELATION_VIEWS,
	RELATION_VIEW_LABELS,
	RELATION_VIEW_META,
	RELATION_VIEW_NOTES,
	cycleRelationView,
	isRelationDrawn,
	nextRelationView,
	parseRelationView,
	readRelationView,
	setRelationView,
	type RelationView,
} from './relationView'
export { PropertiesPopover, type PropertiesTab } from './properties/PropertiesPopover'
export { AutoDisplay, PropertyDisplay, PropertyStrip, stripRow, type StripRow } from './properties/PropertyStrip'
export { LayoutCard, PropertyLayoutView } from './properties/PropertyLayoutView'
export { LayoutYamlEditor } from './properties/LayoutYamlEditor'
export { LayoutPanel } from './properties/LayoutPanel'
export {
	adoptVaultLayouts,
	autoLayoutFor,
	copyLayout,
	getCopiedLayout,
	installAutoLayouts,
	readSavedLayouts,
	removeSavedLayout,
	replaceLayoutLibrary,
	saveLayout,
	setSavedLayoutAuto,
	type SavedLayout,
} from './properties/layoutLibrary'
export {
	addElement,
	addRow,
	applyLayoutToMatching,
	layoutsMatch,
	matchingCards,
	propertyIdsOf,
	moveElement,
	moveRow,
	removeElement,
	removeRow,
	replaceElement,
	setPropertyLayouts,
	setRowAlign,
	setWidth,
	type ElementPath,
} from './properties/layoutEdit'
export {
	CARD_WIDTH_RANGE,
	PROPERTY_DISPLAYS,
	defaultDisplay,
	displaysFor,
	formatLayoutValue,
	layoutFromAuto,
	parseStoredLayout,
	readPropertyLayout,
	setPropertyLayout,
	visibleLayoutRows,
	type CardWidth,
	type LayoutElement,
	type LayoutRow,
	type PropertyDisplay as PropertyDisplayKind,
	type PropertyElement,
	type PropertyLayout,
} from './properties/layout'
export { layoutFromYaml, layoutToYaml, type LayoutYamlError, type LayoutYamlResult } from './properties/layoutYaml'
export {
	PROPERTY_CARD_GAP,
	autoLayoutGroups,
	autoRoleFor,
	isEmptyPropertyValue,
	nextPropertyView,
	propertyCardSpace,
	readPropertyView,
	setPropertyCardHeight,
	setPropertyView,
	togglePropertyView,
	type AutoRole,
	type PropertyView,
} from './properties/view'

/**
 * Collections: what a shape *gathers*, as opposed to what it *is*.
 *
 * A table used to be a node type; this makes it a thing any shape can do.
 */
export { CollectionStrip } from './collections/CollectionStrip'
export { CollectionEditor } from './collections/CollectionEditor'
export {
	COLLECTION_VIEWS,
	collectionPatch,
	defaultCollection,
	hasCollection,
	readCollection,
	setCollection,
	type Collection,
	type CollectionView,
} from './collections/spec'
export {
	runCollection,
	EMPTY_COLLECTION_RESULT,
	type CollectionResult,
	type CollectionRow,
} from './collections/engine'
export {
	clearQueryRegistry,
	forgetQuery,
	getQuery,
	getUserQueries,
	getVisibleQueries,
	queryNameProblem,
	registerQuery,
	subscribeToQueries,
	type NamedQuery,
} from './collections/namedQueries'

export {
	evaluateExpression,
	expressionForBoard,
	isAggregateExpression,
	renderExpressions,
	type ExpressionContext,
} from './collections/expressions'
// The `{…}` helper for CodeMirror-based editors — how an extension's own editor (the markdown
// note's, say) offers the same expression completion tldraw's text editors get.
export { expressionHelper } from './collections/completion'
export { expressionSuggestExtension } from './collections/suggestExtension'
export {
	expressionBodyAt,
	expressionSuggestions,
	type Suggestion,
	type SuggestionKind,
} from './collections/suggest'
export { SuggestMenu, stepSelection } from './collections/suggestMenu'
export {
	hasExpression,
	useExpressionShape,
	substituteRichText,
	type ShapeWithRichText,
} from './collections/shapeText'

import { itemNodeDefinition } from './nodes/item/definition'
import { getNodeDefinition, registerNode, type NodeDefinition } from './registry'
import { rollupNodeDefinition } from './nodes/rollup/definition'
import { boardEmbedNodeDefinition } from './nodes/boardEmbed/definition'

/**
 * Registers the built-in node types: the board embed (docs/metaboard-plan.md), and the **legacy** item and
 * rollup, both deprecated and rewritten away by store migrations, kept only so boards that predate their
 * migrations still validate. None is an extension: they are core schema, unconditionally registered,
 * never toggleable.
 *
 * Idempotent, and — importantly — **invoked below at module load**. The registry is the single
 * source of truth for shape utils, tools and toolbar entries, and consumers legitimately read it at
 * their own module scope. ESM guarantees this module finishes evaluating before any importer's body
 * runs, so registering here means the registry is never observed empty. (Requiring the app to call
 * this imperatively was a real bug: `createNodeTools()` ran at import time, saw an empty registry,
 * and the node tools silently never existed while shape utils — read from a separate array — did.)
 *
 * The *live* node types arrive as extensions through `registerExtension`, from the app's composition
 * root — which must therefore be imported before any module that reads the registry at module scope
 * (the app's `extensions.ts` is imported first by `Board.tsx` for exactly this reason).
 */
export function registerBuiltinNodes(): void {
	for (const def of [itemNodeDefinition, rollupNodeDefinition, boardEmbedNodeDefinition]) {
		if (!getNodeDefinition(def.type)) registerNode(def as unknown as NodeDefinition<never>)
	}
}

registerBuiltinNodes()

export {
	BOARD_EMBED_TYPE,
	setBoardEmbedView,
	type BoardEmbedCamera,
	type BoardEmbedProps,
	type BoardEmbedShape,
	type BoardEmbedView,
} from './nodes/boardEmbed/definition'

/*
 * The `link` property type's own helpers.
 *
 * Exported because an extension needs them: the note package turns a dropped URL into a note that
 * carries a `Link` property, and it reaches the host only through this barrel. Encoding a link value
 * by hand would mean re-deriving markdown's `[title](url)` form, which is the one thing
 * `parseLinkValue` promises to be the only definition of.
 */
export {
	encodeLinkValue,
	linkDisplayText,
	linkHref,
	parseLinkValue,
	type LinkParts,
} from './properties/link'
export { linkHost, normalizeUrl } from './properties/url'
export { pageOf } from './pageOf'
