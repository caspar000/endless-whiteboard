import {
	RELATION_VIEWS,
	RELATION_VIEW_LABELS,
	RELATION_VIEW_NOTES,
	cycleRelationView,
	isHiddenRelation,
	applyLayoutToMatching,
	getAllBoardKinds,
	copyLayout,
	getCopiedLayout,
	isRelation,
	layoutsMatch,
	matchingCards,
	readPropertyLayout,
	setPropertyLayouts,
	registerCommand,
	setRelationHidden,
	setRelationView,
	togglePropertyView,
	type CommandContext,
} from '@lifeboard/node-kit'
import { ArrowShapeKindStyle, Vec2d, copyShapeStyle, flattenSelection } from '@lifeboard/canvas'
import { canHaveFillColor, readFillColor, setNextFillColor } from '../canvas/shapeFill'
import { openProperties } from '../canvas/propertiesTarget'
import { openLayoutEditor } from '../canvas/layoutEditorTarget'
import { PHONE_QUERY } from './usePhone'
import { canQuickLook, getQuickLook, toggleQuickLook } from '../canvas/quickLook'
import { runTldrawAction } from '../canvas/tldrawUi'
import { toggleOverview } from '../canvas/overview'
import { toggleTracing } from '../canvas/tracing'
import {
	APPEARANCE_GROUP,
	BOARDS_GROUP,
	CANVAS_GROUP,
	COMMAND_PREFIX,
	NAVIGATE_GROUP,
} from './paletteItems'
import { isSharedWithMe, type BoardMeta } from '../boards/boardIndex'
import { openShareDialog } from './ShareDialog'
import { openBoardLook } from './boardLook/BoardLookPicker'
import { commentFocus, commentsPanelOpen } from '../canvas/comments/comments'
import { currentAccount } from '../server/accounts'
import { EXTENSIONS_TAB } from './settings/sections'
import type { Theme } from './useTheme'
import type { JournalPage } from './useHashRoute'

/**
 * The app-shell commands: the composition root for everything a user can do that isn't owned by
 * the canvas or an extension. Registered at module scope — the `extensions.ts` pattern — because
 * commands are static facts about the app, not per-render state, and because an effect-based
 * registration would double-fire under StrictMode.
 *
 * The capability they run against is fed through a module-level holder rather than the
 * `CommandContext`: App.tsx re-points `setAppCommandApi` at its current callbacks every render, so
 * these closures always see live ones. This is what keeps `CommandContext` minimal — app commands
 * get app capability because they live in the app, not because the SDK hands it to every command.
 */
export interface AppCommandApi {
	/** A new board, opened; `kindId` makes it a kind of board an extension defines (a Zettelkasten box). */
	createAndOpen(kindId?: string): Promise<void>
	goHome(): Promise<void>
	/** `tab` is a settings tab id (`sections.tsx`); omitted means the first one. */
	goSettings(tab?: string): Promise<void>
	goHelp(): Promise<void>
	/** The journal: today's daily page (DARK-17), this week's review, or the list of every week's. */
	goDaily(page?: JournalPage): void
	/** A New tab on the home screen, which turns into the board picked there. */
	newTab(): void
	/** Closes the tab in front, if one is. */
	closeTab(): void
	/** Shows the tab `step` places along the row from the one in front, wrapping. */
	stepTab(step: number): void
	tabCount(): number
	hasActiveTab(): boolean
	setTheme(theme: Theme): void
	toggleAgentPanel(): void
	toggleSidebar(): void
	/**
	 * Opens the palette with `seed` already in its input, or closes it if it is already open on that
	 * same seed — which is what makes both palette keys plain toggles while still letting ⌘⇧K
	 * *switch* an already-open palette into command mode instead of shutting it.
	 */
	togglePalette(seed?: string): void
	/** The board open in the canvas, if any. */
	activeBoard(): BoardMeta | undefined
	/** Whether a server vault answered: moving a board needs somewhere to move it. */
	hasServer(): boolean
	/** Between this device and the server, whichever way it isn't. See `boards/moveBoard.ts`. */
	moveBoard(board: BoardMeta): Promise<void>
}

let api: AppCommandApi | null = null

/** Called by App on every render. Cheap, idempotent, StrictMode-safe. */
export function setAppCommandApi(next: AppCommandApi): void {
	api = next
}

registerCommand({
	id: 'board.new',
	title: 'New board',
	group: BOARDS_GROUP,
	run: () => void api?.createAndOpen(),
})

/**
 * "New box" and the like: one command per kind of board an extension defines, owned by that
 * extension so switching it off takes the command with it. Called once the extensions are registered
 * (App.tsx), since that is where the kinds come from.
 */
export function registerBoardKindCommands(): void {
	for (const { kind, owner } of getAllBoardKinds()) {
		registerCommand(
			{
				id: `board.new.${kind.id}`,
				title: kind.label,
				group: BOARDS_GROUP,
				icon: kind.icon,
				run: () => void api?.createAndOpen(kind.id),
			},
			owner
		)
	}
}

/**
 * The open board, to the other vault. Two commands rather than one toggle, so the palette's title says
 * where it is going; each is offered only when the board is on the side it moves from.
 */
const moveOpenBoard = () => {
	const board = api?.activeBoard()
	if (!board) return
	void api?.moveBoard(board).catch((error: unknown) => {
		window.alert(`“${board.name}” was not moved. ${error instanceof Error ? error.message : String(error)}`)
	})
}

registerCommand({
	id: 'board.share',
	title: 'Share this board…',
	group: BOARDS_GROUP,
	when: () => {
		const board = api?.activeBoard()
		return !!api?.hasServer() && board?.vault === 'server' && !isSharedWithMe(board)
	},
	run: () => {
		const board = api?.activeBoard()
		if (board) openShareDialog(board)
	},
})

registerCommand({
	id: 'board.look',
	title: 'Change board colour and icon…',
	group: BOARDS_GROUP,
	when: () => {
		const board = api?.activeBoard()
		return !!board && !isSharedWithMe(board)
	},
	run: () => {
		const board = api?.activeBoard()
		const badge = document.querySelector<HTMLElement>('.lb-tabs__tab--active .lb-badge-button')
		// A frame later, once the palette has closed and given focus back, so the picker keeps it.
		if (board && badge) requestAnimationFrame(() => openBoardLook(board.id, badge))
	},
})

registerCommand({
	id: 'board.move-to-server',
	title: 'Move board to server',
	group: BOARDS_GROUP,
	when: () => !!api?.hasServer() && api.activeBoard()?.vault === undefined && !!api.activeBoard(),
	run: moveOpenBoard,
})

registerCommand({
	id: 'board.move-to-device',
	title: 'Move board to this device',
	group: BOARDS_GROUP,
	when: () => {
		const board = api?.activeBoard()
		return !!api?.hasServer() && board?.vault === 'server' && !isSharedWithMe(board)
	},
	run: moveOpenBoard,
})

registerCommand({
	id: 'view.home',
	title: 'All Boards',
	group: NAVIGATE_GROUP,
	run: () => void api?.goHome(),
})

/*
 * The tab strip's own commands (docs/tabs-plan.md). No default keys: in a browser tab ⌘W, ⌘T and ⌃Tab
 * belong to the browser, which never lets a page have them, so a default would be a key that does
 * nothing. Each can be given a key in Settings.
 */
registerCommand({
	id: 'tab.new',
	title: 'New tab',
	group: NAVIGATE_GROUP,
	run: () => api?.newTab(),
})

registerCommand({
	id: 'tab.close',
	title: 'Close tab',
	group: NAVIGATE_GROUP,
	when: () => !!api?.hasActiveTab(),
	run: () => api?.closeTab(),
})

registerCommand({
	id: 'tab.next',
	title: 'Next tab',
	group: NAVIGATE_GROUP,
	// Somewhere to go: another tab, or any tab from a page outside the strip.
	when: () => (api?.tabCount() ?? 0) > (api?.hasActiveTab() ? 1 : 0),
	run: () => api?.stepTab(1),
})

registerCommand({
	id: 'tab.previous',
	title: 'Previous tab',
	group: NAVIGATE_GROUP,
	when: () => (api?.tabCount() ?? 0) > (api?.hasActiveTab() ? 1 : 0),
	run: () => api?.stepTab(-1),
})

/**
 * ⌘K itself, as an ordinary row.
 *
 * It was a bespoke `window` listener in App.tsx until the keymap existed. Now that one dispatcher
 * reads the table, the palette's own key has no reason to be special — and putting it in means it
 * shows up on the Help page and can be rebound like anything else.
 */
registerCommand({
	id: 'view.palette',
	title: 'Command palette',
	group: NAVIGATE_GROUP,
	kbd: 'cmd+k',
	run: () => api?.togglePalette(),
})

/**
 * The same palette, opened straight into command mode — `>` already typed.
 *
 * Its own command rather than an argument to the one above, because the keymap binds commands and
 * this is the door people want bound: ⌘K is "where is that board", ⌘⇧K is "what can I do". The seed
 * is the real prefix constant, so the two cannot drift if the character ever changes.
 */
registerCommand({
	id: 'view.palette.commands',
	title: 'Command palette — commands',
	group: NAVIGATE_GROUP,
	kbd: 'cmd+shift+k',
	run: () => api?.togglePalette(`${COMMAND_PREFIX} `),
})

registerCommand({
	id: 'view.agent',
	title: 'Toggle agent panel',
	group: NAVIGATE_GROUP,
	kbd: 'cmd+shift+a',
	run: () => api?.toggleAgentPanel(),
})

registerCommand({
	id: 'view.sidebar',
	title: 'Toggle sidebar',
	group: NAVIGATE_GROUP,
	kbd: 'cmd+\\',
	run: () => api?.toggleSidebar(),
})

registerCommand({
	id: 'view.settings',
	title: 'Open settings',
	group: NAVIGATE_GROUP,
	run: () => void api?.goSettings(),
})

registerCommand({
	id: 'view.extensions',
	title: 'Manage extensions',
	group: NAVIGATE_GROUP,
	run: () => void api?.goSettings(EXTENSIONS_TAB),
})

registerCommand({
	id: 'view.server-admin',
	title: 'Manage accounts and vaults',
	group: NAVIGATE_GROUP,
	when: () => currentAccount.get()?.isAdmin === true,
	run: () => void api?.goSettings('server'),
})

registerCommand({
	id: 'view.daily',
	title: 'Open today’s daily page',
	group: NAVIGATE_GROUP,
	run: () => api?.goDaily(),
})

registerCommand({
	id: 'view.daily-review',
	title: 'Open this week’s review',
	group: NAVIGATE_GROUP,
	run: () => api?.goDaily('week'),
})

registerCommand({
	id: 'view.journal-weeks',
	title: 'Open all weekly reviews',
	group: NAVIGATE_GROUP,
	run: () => api?.goDaily('weeks'),
})

registerCommand({
	id: 'view.journal-month',
	title: 'Open this month’s review',
	group: NAVIGATE_GROUP,
	run: () => api?.goDaily('month'),
})

registerCommand({
	id: 'view.journal-months',
	title: 'Open all monthly reviews',
	group: NAVIGATE_GROUP,
	run: () => api?.goDaily('months'),
})

registerCommand({
	id: 'view.help',
	title: 'Open help',
	group: NAVIGATE_GROUP,
	run: () => void api?.goHelp(),
})

const THEME_TITLES: Record<Theme, string> = {
	light: 'Theme: Light',
	dark: 'Theme: Dark',
	system: 'Theme: System',
}

for (const theme of ['light', 'dark', 'system'] as const) {
	registerCommand({
		id: `view.theme.${theme}`,
		title: THEME_TITLES[theme],
		group: APPEARANCE_GROUP,
		run: () => api?.setTheme(theme),
	})
}

// ---------------------------------------------------------------------------
// Canvas commands, gated on there being an editor. Undo/redo and zoom deliberately have no other UI
// — removing tldraw's menu panel took theirs away — so the command table is their home.
//
// The ones tldraw also implements **delegate to its action** rather than reimplementing it (see
// `canvas/tldrawUi.ts`). Their `kbd`s are still tldraw's own bindings, but they are no longer merely
// recorded: the app now dispatches them (`app/useKeymap.ts`) so the user can move them, and it runs
// the same action tldraw would have. One implementation, three doors — the palette, the key, and
// tldraw's own menus.
// ---------------------------------------------------------------------------

const onBoard = (ctx: CommandContext) => ctx.editor !== null

/**
 * Emacs' `interactive` predicate, doing real work: "Duplicate" with an empty selection is not a
 * command that fails, it is a command that isn't offered. The palette applies this; the Help page
 * deliberately does not, because a reference documents what exists rather than what is available
 * this second.
 */
const hasSelection = (ctx: CommandContext) =>
	ctx.editor !== null && ctx.editor.getSelectedShapeIds().length > 0

/** The one selected shape, or `null` — what the relation commands are about. */
const onlySelected = (ctx: CommandContext) => ctx.editor?.getOnlySelectedShape() ?? null

const hasRelationSelected = (ctx: CommandContext) =>
	ctx.editor !== null && isRelation(ctx.editor, onlySelected(ctx) ?? undefined)

registerCommand({
	id: 'edit.undo',
	title: 'Undo',
	group: CANVAS_GROUP,
	kbd: 'cmd+z',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'undo')
	},
})

registerCommand({
	id: 'edit.redo',
	title: 'Redo',
	group: CANVAS_GROUP,
	kbd: 'cmd+shift+z',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'redo')
	},
})

registerCommand({
	id: 'view.zoom-fit',
	title: 'Zoom to fit',
	group: CANVAS_GROUP,
	kbd: 'shift+1',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'zoom-to-fit')
	},
})

registerCommand({
	id: 'view.overview',
	title: 'Overview — the whole board, and back to where you were',
	group: CANVAS_GROUP,
	kbd: 'shift+z',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) toggleOverview(ctx.editor)
	},
})

// Zoom in and out around the pointer; the plain keys zoom around the middle of the view.
for (const [id, title, kbd, zoom] of [
	['view.zoom-in-at-pointer', 'Zoom in at the pointer', 'shift+=', 'zoomIn'],
	['view.zoom-out-at-pointer', 'Zoom out at the pointer', 'shift+-', 'zoomOut'],
] as const) {
	registerCommand({
		id,
		title,
		group: CANVAS_GROUP,
		kbd,
		when: onBoard,
		run: (ctx) => {
			const editor = ctx.editor
			if (!editor) return
			// The pointer in the viewport's own coordinates, which is what the zoom keeps in place.
			const { x, y } = editor.inputs.currentPagePoint
			const camera = editor.getCamera()
			editor[zoom](new Vec2d((x + camera.x) * camera.z, (y + camera.y) * camera.z), { duration: 120 })
		},
	})
}

registerCommand({
	id: 'view.zoom-reset',
	title: 'Zoom to 100%',
	group: CANVAS_GROUP,
	kbd: 'shift+0',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'zoom-to-100')
	},
})

/**
 * Space, as a tap: hold-and-drag stays tldraw's pan (see `trigger` on `Command`). Offered while a
 * preview is open too, so the same key closes it.
 */
registerCommand({
	id: 'view.quick-look',
	title: 'Quick look — zoom onto the selection and blur the rest',
	group: CANVAS_GROUP,
	kbd: 'space',
	trigger: 'tap',
	when: (ctx) =>
		ctx.editor !== null && (getQuickLook(ctx.editor) !== null || canQuickLook(ctx.editor)),
	run: (ctx) => {
		if (ctx.editor) toggleQuickLook(ctx.editor)
	},
})

registerCommand({
	id: 'edit.copy-as-png',
	title: 'Copy the selection as a picture (PNG)',
	group: CANVAS_GROUP,
	kbd: 'cmd+shift+c',
	when: hasSelection,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'copy-as-png')
	},
})

/**
 * Shift+Q: the style of the shape under the pointer (or the one selected) for the next shapes, and
 * for the rest of the selection (fork-parity I7). A geo shape's fill colour lives in its meta
 * (`shapeFill.ts`), so it is carried over here, beside the canvas's own styles.
 */
registerCommand({
	id: 'shape.copy-style',
	title: 'Copy the style of the shape under the pointer',
	group: CANVAS_GROUP,
	kbd: 'shift+q',
	when: onBoard,
	run: (ctx) => {
		const editor = ctx.editor
		if (!editor) return
		const source = copyShapeStyle(editor)
		if (source && canHaveFillColor(source)) setNextFillColor(editor, readFillColor(source))
	},
})

/** New shapes keep their size on screen at any zoom (fork-parity B10); also in Settings → Canvas. */
registerCommand({
	id: 'view.dynamic-size',
	title: 'Turn dynamic size on or off',
	group: CANVAS_GROUP,
	when: onBoard,
	run: (ctx) => {
		const user = ctx.editor?.user
		user?.updateUserPreferences({ isDynamicSizeMode: !user.getIsDynamicSizeMode() })
	},
})

/** Comments (fork-parity S7): C, then a click, starts one; the list shows them all. */
registerCommand({
	id: 'comments.add',
	title: 'Add a comment',
	group: CANVAS_GROUP,
	kbd: 'c',
	when: onBoard,
	run: () => {
		commentFocus.set({ kind: 'placing' })
	},
})

registerCommand({
	id: 'comments.list',
	title: 'Show or hide comments',
	group: CANVAS_GROUP,
	kbd: 'shift+c',
	when: onBoard,
	run: () => {
		commentsPanelOpen.set(!commentsPanelOpen.get())
	},
})

registerCommand({
	id: 'shape.flatten',
	title: 'Flatten the selection to an image',
	group: CANVAS_GROUP,
	when: hasSelection,
	run: async (ctx) => {
		if (ctx.editor) await flattenSelection(ctx.editor)
	},
})

/** The keyboard and palette half of ⌘⇧F: tldraw's frame action, which now works both ways. */
registerCommand({
	id: 'shape.frame',
	title: 'Frame the selection — or take a selected frame apart',
	group: CANVAS_GROUP,
	kbd: 'cmd+shift+f',
	when: hasSelection,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'remove-frame')
	},
})

/**
 * Lining the selection up, from the palette as from the context menu's Arrange. "Both centres" is
 * the one the context menu gained with fork-parity B14: one step instead of two.
 */
const ALIGNMENTS = [
	['center', 'both centres'],
	['left', 'left edges'],
	['center-horizontal', 'centres, left to right'],
	['right', 'right edges'],
	['top', 'top edges'],
	['center-vertical', 'centres, top to bottom'],
	['bottom', 'bottom edges'],
] as const
for (const [operation, what] of ALIGNMENTS) {
	registerCommand({
		id: `shape.align-${operation}`,
		title: `Align the selection's ${what}`,
		group: CANVAS_GROUP,
		when: (ctx) => ctx.editor !== null && ctx.editor.getSelectedShapeIds().length > 1,
		run: (ctx) => {
			if (ctx.editor) runTldrawAction(ctx.editor, `align-${operation}`)
		},
	})
}

registerCommand({
	id: 'shape.properties',
	title: 'Properties of the selected shape',
	group: CANVAS_GROUP,
	kbd: 'alt+p',
	when: hasSelection,
	run: (ctx) => {
		const id = ctx.editor?.getSelectedShapeIds()[0]
		if (id) openProperties(id)
	},
})

/**
 * Source or display, for the selected shapes' property cards (docs/property-display-plan.md). One
 * toggle rather than two commands: it shows source unless everything selected already does.
 */
registerCommand({
	id: 'shape.property-view',
	title: 'Show property source or display',
	group: CANVAS_GROUP,
	kbd: 'alt+shift+p',
	when: hasSelection,
	run: (ctx) => {
		if (ctx.editor) togglePropertyView(ctx.editor)
	},
})

/**
 * The card layout of the selection: the Display tab, or the YAML editor. Desktop only for now: both
 * need the width a phone doesn't have (docs/property-display-plan.md). Several cards edit together
 * when their layouts match.
 */
const onDesktop = () => !window.matchMedia(PHONE_QUERY).matches

registerCommand({
	id: 'shape.card-layout',
	title: 'Edit the card layout',
	group: CANVAS_GROUP,
	when: (ctx) => hasSelection(ctx) && onDesktop(),
	run: (ctx) => {
		const id = ctx.editor?.getSelectedShapeIds()[0]
		if (id) openProperties(id, 'display')
	},
})

registerCommand({
	id: 'shape.card-layout-yaml',
	title: 'Edit the card layout as YAML',
	group: CANVAS_GROUP,
	when: (ctx) =>
		hasSelection(ctx) && onDesktop() && layoutsMatch(ctx.editor?.getSelectedShapes() ?? []),
	run: (ctx) => {
		const ids = ctx.editor?.getSelectedShapeIds() ?? []
		if (ids.length) openLayoutEditor(ids)
	},
})

/**
 * Copy one card's layout and paste it onto others, like copy and paste style in a design tool. The
 * pasted cards get copies; nothing stays linked.
 */
registerCommand({
	id: 'shape.card-layout.copy',
	title: 'Copy the card layout',
	group: CANVAS_GROUP,
	when: (ctx) => onlySelected(ctx) !== null,
	run: (ctx) => {
		const shape = onlySelected(ctx)
		if (shape) copyLayout(readPropertyLayout(shape))
	},
})

registerCommand({
	id: 'shape.card-layout.paste',
	title: 'Paste the card layout',
	group: CANVAS_GROUP,
	when: (ctx) => hasSelection(ctx) && getCopiedLayout() !== undefined,
	run: (ctx) => {
		const copied = getCopiedLayout()
		if (ctx.editor && copied !== undefined) setPropertyLayouts(ctx.editor, ctx.editor.getSelectedShapes(), copied)
	},
})

/**
 * Copies the selected card's layout onto every card on the board with exactly the same properties,
 * the same copy-not-link rule as paste.
 */
registerCommand({
	id: 'shape.card-layout.matching',
	title: 'Apply the card layout to matching cards',
	group: CANVAS_GROUP,
	when: (ctx) => {
		const shape = onlySelected(ctx)
		return !!shape && !!ctx.editor && matchingCards(shape, ctx.editor.getCurrentPageShapes()).length > 0
	},
	run: (ctx) => {
		const shape = onlySelected(ctx)
		if (shape && ctx.editor) applyLayoutToMatching(ctx.editor, shape)
	},
})

/**
 * The keyboard half of the selection toolbar's eye button.
 *
 * One command rather than a "hide" and a "show", because it acts on one relation whose state you can
 * see — the palette's title reads as the thing that will happen. Offered only when a relation is
 * selected: `when` decides whether a command is *available*, and "hide relation" with a sticky
 * selected is not a command that fails, it is one that isn't there.
 */
registerCommand({
	id: 'relation.toggle-hidden',
	title: 'Hide or show the selected relation',
	group: CANVAS_GROUP,
	when: hasRelationSelected,
	run: (ctx) => {
		const editor = ctx.editor
		const shape = onlySelected(ctx)
		if (!editor || !shape) return
		setRelationHidden(editor, shape.id, !isHiddenRelation(shape), { markHistory: true })
	},
})

/**
 * The keyboard half of the selection toolbar's arrow-kind button: one command per kind, each offered
 * while some selected arrow is the other kind.
 */
for (const [kind, title] of [
	['elbow', 'Make the selected arrows elbows — across and down, in right angles'],
	['arc', 'Make the selected arrows curved'],
] as const) {
	registerCommand({
		id: `arrow.kind.${kind}`,
		title,
		group: CANVAS_GROUP,
		when: (ctx) => {
			const shared = ctx.editor?.getSharedStyles().get(ArrowShapeKindStyle)
			return !!shared && !(shared.type === 'shared' && shared.value === kind)
		},
		run: (ctx) => {
			ctx.editor?.setStyleForSelectedShapes(ArrowShapeKindStyle, kind)
		},
	})
}

/**
 * The board's relation view, as four commands: one per state, plus the cycle the dock button runs.
 *
 * Both, deliberately. The cycle is the fast gesture and gets the keybinding; the three named states
 * are what you use when you know where you want to end up, and they are also what makes the feature
 * *findable* — someone who has lost a relation searches "relations", not "cycle".
 */
for (const view of RELATION_VIEWS) {
	registerCommand({
		id: `view.relations.${view}`,
		title: `Relations: ${RELATION_VIEW_LABELS[view].toLowerCase()} — ${RELATION_VIEW_NOTES[view]}`,
		group: CANVAS_GROUP,
		when: onBoard,
		run: (ctx) => {
			if (ctx.editor) setRelationView(ctx.editor, view)
		},
	})
}

registerCommand({
	id: 'view.relations.cycle',
	title: 'Cycle the relation view',
	group: CANVAS_GROUP,
	// Display only — the key is dispatched by the tldraw action of the same name in
	// canvas/uiOverrides.tsx, which is the only layer that hears keystrokes on the canvas.
	// `alt+shift+r` because plain `alt+r` is tldraw's own (rotate), as uiOverrides.tsx records.
	kbd: 'alt+shift+r',
	when: onBoard,
	run: (ctx) => {
		if (ctx.editor) cycleRelationView(ctx.editor)
	},
})

registerCommand({
	id: 'view.tracing',
	title: 'Trace relations — light up what a shape is connected to',
	group: CANVAS_GROUP,
	// Display only; the key is dispatched by the tldraw action in canvas/uiOverrides.tsx.
	kbd: 'alt+shift+t',
	when: onBoard,
	run: () => {
		toggleTracing()
	},
})

/**
 * Duplicate and Delete, delegated for a reason worth spelling out: tldraw's ⌘D places the copy
 * beside the original (or an adjacent-margin away when the camera is locked) and keeps stepping if
 * you hold it, and its ⌫ marks a history stopping point first. Both of those were missing here, so
 * the palette's rows have never quite done what the keys do. Now they are the same action.
 */
registerCommand({
	id: 'edit.duplicate',
	title: 'Duplicate',
	group: CANVAS_GROUP,
	kbd: 'cmd+d',
	when: hasSelection,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'duplicate')
	},
})

registerCommand({
	id: 'edit.delete',
	title: 'Delete',
	group: CANVAS_GROUP,
	// `⌫` is how tldraw spells it; `backspace` is the same chord after normalisation (`keymap.ts`).
	kbd: 'backspace,delete',
	when: hasSelection,
	run: (ctx) => {
		if (ctx.editor) runTldrawAction(ctx.editor, 'delete')
	},
})
