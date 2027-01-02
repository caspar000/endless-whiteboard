import {
	actionsForShape,
	cycleRelationView,
	getNodeDefinitions,
	getVisibleNodeDefinitions,
	isNodeTypeEnabled,
	applyLayoutToMatching,
	copyLayout,
	getCopiedLayout,
	matchingCards,
	nextPropertyView,
	readPropertyLayout,
	setPropertyLayouts,
	subscribeToNodeDefinitions,
	togglePropertyView,
} from '@lifeboard/node-kit'
import { useSyncExternalStore } from 'react'
import {
	DefaultContextMenu,
	DefaultContextMenuContent,
	DefaultKeyboardShortcutsDialog,
	DefaultKeyboardShortcutsDialogContent,
	TldrawUiMenuGroup,
	TldrawUiMenuItem,
	useEditor,
	useValue,
	type Editor,
	type TLComponents,
	type TLShapeId,
	type TLUiOverrides,
} from '@lifeboard/canvas'
import { insertNode } from './insertNode'
import { toolIdForNodeType } from './nodeTools'
import { nativeToolKbds, nodeToolKbds } from './toolKeys'
import { openProperties } from './propertiesTarget'
import { runShapeAction } from './runShapeAction'
import { usePhone } from '../app/usePhone'
import { toggleTracing } from './tracing'

/**
 * Toolbar and shortcut entries for the node types, generated from the registry (§7: "Registry-driven
 * UI — no per-node-type hardcoding in toolbar/menus"). Adding a node type — or, later, installing a
 * plugin that supplies one — puts it in the toolbar with no change here.
 *
 * The keys these advertise come from `toolKeys.ts`, which the command table reads too. tldraw's own
 * dispatch of them is now dead — the app's keymap takes the event in the capture phase before it
 * arrives here (`app/useKeymap.ts`) — but the strings still feed tldraw's tooltips and its ⌘/ dialog,
 * so they have to stay, and they have to stay the same strings.
 */

/**
 * A definition's `icon` is a glyph ("M", "▤", "Σ"), not one of tldraw's built-in icon names — a
 * registry entry (and later a plugin) has no way to know those. Passing the string straight through
 * made tldraw look up a non-existent icon and render three identical "?" buttons, so the glyph is
 * wrapped as JSX instead, which `TLUiIconJsx` explicitly supports.
 */
function glyphIcon(glyph: string) {
	return <div className="lb-tool-icon">{glyph}</div>
}

export const nodeUiOverrides: TLUiOverrides = {
	actions(editor, actions) {
		// `alt+p` is free in tldraw's own set (`cmd+p` is print, `alt+r`/`alt+f`/`alt+t` are taken).
		actions['lifeboard-properties'] = {
			id: 'lifeboard-properties',
			label: 'Properties',
			kbd: 'alt+p',
			onSelect() {
				const selected = editor.getSelectedShapeIds()
				// One shape only: properties are per-shape, and a panel that silently edited several at
				// once would be a different feature with different undo semantics.
				if (selected.length === 1) openProperties(selected[0]!)
			},
		}
		// Source or display for the selected cards. The keymap dispatches from the command table; this
		// entry is what tldraw's menus and ⌘/ dialog read, like the others here.
		actions['lifeboard-property-view'] = {
			id: 'lifeboard-property-view',
			label: 'Show property source or display',
			kbd: 'alt+shift+p',
			onSelect() {
				togglePropertyView(editor)
			},
		}
		/*
		 * The keyboard half of the dock's relation-view button.
		 *
		 * Registered here rather than on the ⌘K command because the command registry's `kbd` is
		 * *display only* — tldraw's action layer is the only thing listening for keystrokes while the
		 * canvas has focus. Both run `cycleRelationView`, so the two doors cannot disagree.
		 *
		 * `alt+shift+r` rather than `alt+r`: plain `alt+r` is tldraw's own rotate, as the note above
		 * records. The R is worth keeping — this is the relations key.
		 */
		actions['lifeboard-relation-view'] = {
			id: 'lifeboard-relation-view',
			label: 'Cycle the relation view',
			kbd: 'alt+shift+r',
			onSelect() {
				cycleRelationView(editor)
			},
		}
		// The tracing lens, on the same terms and for the same reason. `alt+t` is tldraw's own.
		actions['lifeboard-tracing'] = {
			id: 'lifeboard-tracing',
			label: 'Trace relations',
			kbd: 'alt+shift+t',
			onSelect() {
				toggleTracing()
			},
		}
		/*
		 * tldraw's own grid toggle (⌘', and the checkbox in its main menu) is removed.
		 *
		 * It writes `isGridMode`, which the app now owns from Settings → Canvas — and tldraw persists
		 * that flag *per board*, so leaving the shortcut in place is what let one board end up with a grid
		 * the others did not have. It would also read as a lie: the app re-applies its own value whenever a
		 * board mounts, so toggling here would appear to work and then silently revert on reload. Deleting
		 * the action takes the menu item with it — tldraw's menu items render nothing for an action that
		 * does not exist.
		 */
		delete actions['toggle-grid']
		return actions
	},
	tools(editor, tools) {
		// Every non-deprecated type gets an entry — matching createNodeTools — because this map is
		// fixed at mount and a disabled extension can be re-enabled mid-session. The gate is in
		// `onSelect`: entries stay registered, but a disabled extension's shortcut does nothing, and
		// the dock only *shows* enabled types (CanvasToolbar reads the visible list reactively).
		const nodeKbds = nodeToolKbds()
		for (const def of getNodeDefinitions()) {
			if (def.deprecated) continue
			const id = toolIdForNodeType(def.type)
			const kbd = nodeKbds.get(id)
			tools[id] = {
				id,
				label: def.label,
				icon: glyphIcon(def.icon),
				...(kbd ? { kbd } : {}),
				onSelect() {
					if (!isNodeTypeEnabled(def.type)) return
					editor.setCurrentTool(id)
				},
			}
		}
		// tldraw's own tools keep their letters and gain the dock's digits. Written back onto its map
		// so its tooltips agree with the table, not because anything here dispatches them.
		for (const [id, kbd] of nativeToolKbds()) {
			const tool = tools[id]
			if (tool) tool.kbd = kbd
		}
		return tools
	},
}

/**
 * "Properties" on a shape's context menu.
 *
 * Right-click is the primary way in, because **⌘-click is not available**: tldraw's select tool already
 * uses `accelKey` on a shape click (selecting inside a group), so taking it would fight the editor. The
 * plan called for ⌘-click; `alt+p` is the accelerator instead.
 *
 * Deliberately *not* double-click, which keeps meaning "edit the content" — that separation is what
 * lets a note be both prose and a row of data.
 */
function PropertiesMenuItem() {
	const editor = useEditor()
	const selectedIds = useValue('lifeboard:selected', () => editor.getSelectedShapeIds(), [editor])
	// Labelled with what will happen: the toggle shows source unless every selected card already does.
	const next = useValue('lifeboard:next-property-view', () => nextPropertyView(editor.getSelectedShapes()), [
		editor,
	])
	const phone = usePhone()
	const canPaste = useValue('lifeboard:can-paste-layout', () => getCopiedLayout() !== undefined, [])
	const matching = useValue(
		'lifeboard:layout-matching-count',
		() => {
			const shape = editor.getOnlySelectedShape()
			return shape ? matchingCards(shape, editor.getCurrentPageShapes()).length : 0
		},
		[editor]
	)
	if (!selectedIds.length) return null
	return (
		<TldrawUiMenuGroup id="lifeboard-properties-group">
			{selectedIds.length === 1 && (
				<TldrawUiMenuItem
					id="lifeboard-properties"
					label="Properties"
					icon={glyphIcon('◫')}
					kbd="alt+p"
					onSelect={() => openProperties(selectedIds[0]!)}
				/>
			)}
			{!phone && (
				<TldrawUiMenuItem
					id="lifeboard-card-layout"
					label="Edit card layout…"
					onSelect={() => openProperties(rightClickedShape(editor, selectedIds), 'display')}
				/>
			)}
			{selectedIds.length === 1 && (
				<TldrawUiMenuItem
					id="lifeboard-card-layout-copy"
					label="Copy card layout"
					onSelect={() => {
						const shape = editor.getShape(selectedIds[0]!)
						if (shape) copyLayout(readPropertyLayout(shape))
					}}
				/>
			)}
			{matching > 0 && (
				<TldrawUiMenuItem
					id="lifeboard-card-layout-matching"
					label={`Apply layout to ${matching} matching ${matching === 1 ? 'card' : 'cards'}`}
					onSelect={() => {
						const shape = editor.getOnlySelectedShape()
						if (shape) applyLayoutToMatching(editor, shape)
					}}
				/>
			)}
			{canPaste && (
				<TldrawUiMenuItem
					id="lifeboard-card-layout-paste"
					label="Paste card layout"
					onSelect={() => {
						const copied = getCopiedLayout()
						if (copied !== undefined) setPropertyLayouts(editor, editor.getSelectedShapes(), copied)
					}}
				/>
			)}
			<TldrawUiMenuItem
				id="lifeboard-property-view"
				label={next === 'source' ? 'Show property source' : 'Show property display'}
				kbd="alt+shift+p"
				onSelect={() => togglePropertyView(editor)}
			/>
		</TldrawUiMenuGroup>
	)
}

/**
 * The selected shape the menu was opened on, so "Use this card's layout on all" means the card you
 * right-clicked. Falls back to the first selected one when the pointer isn't over any of them.
 */
function rightClickedShape(editor: Editor, selectedIds: readonly TLShapeId[]): TLShapeId {
	const under = editor.getShapeAtPoint(editor.inputs.currentPagePoint, { hitInside: true })
	return under && selectedIds.includes(under.id) ? under.id : selectedIds[0]!
}

/**
 * Whatever the enabled extensions can do to the selected shape (see `ShapeAction`).
 *
 * Registry-driven like everything else here, so an extension's verb — "find this book's details" —
 * appears without the host knowing what it means, and disappears when the extension is switched
 * off. Only for a single selection: these act on one shape, and an action that silently applied to
 * the first of eleven would be worse than no action at all.
 */
function ExtensionActionItems() {
	const editor = useEditor()
	const shape = useValue(
		'lifeboard:action-target',
		() => {
			const ids = editor.getSelectedShapeIds()
			return ids.length === 1 ? (editor.getShape(ids[0]!) ?? null) : null
		},
		[editor]
	)
	if (!shape) return null
	const actions = actionsForShape(shape)
	if (!actions.length) return null

	return (
		<TldrawUiMenuGroup id="lifeboard-extension-actions">
			{actions.map((action) => (
				<TldrawUiMenuItem
					key={action.id}
					id={action.id}
					label={action.label}
					{...(action.icon ? { icon: glyphIcon('✦') } : {})}
					onSelect={() => runShapeAction(action, editor, shape)}
				/>
			))}
		</TldrawUiMenuGroup>
	)
}

/**
 * "Add to board" on the canvas context menu.
 *
 * Double-clicking empty canvas now creates a note outright — which is what makes writing the default
 * action, but it also means nothing surfaces the other node types any more. Right-click keeps them
 * discoverable, and stays registry-driven so a new type (or a plugin's) appears here for free.
 */
function AddToBoardItems() {
	const editor = useEditor()
	// Subscribed to the registry's own store so the menu tracks extension toggles — same seam as
	// the dock (see CanvasToolbar).
	const defs = useSyncExternalStore(subscribeToNodeDefinitions, getVisibleNodeDefinitions)
	return (
		<TldrawUiMenuGroup id="lifeboard-add">
			{defs.map((def) => (
				<TldrawUiMenuItem
					key={def.type}
					id={`lifeboard-add-${def.type}`}
					label={`Add ${def.label.toLowerCase()}`}
					icon={glyphIcon(def.icon)}
					onSelect={() => {
						// The right-click point: where the user was pointing when the menu opened. The
						// palette's "Add …" command runs the same `insertNode` at the viewport centre.
						insertNode(editor, def, editor.inputs.getCurrentPagePoint())
					}}
				/>
			))}
		</TldrawUiMenuGroup>
	)
}

/** What the panels at the right cover, a skill's or the agent's: they lie over the board and its menu. Where they end up, for one still sliding in. */
const coveredByPanels = (): number =>
	Math.max(0, ...[...document.querySelectorAll<HTMLElement>('.lb-window--side:not([hidden]), .lb-side-panel--open')].map((panel) => window.innerWidth - panel.offsetLeft))

export const nodeComponents: TLComponents = {
	ContextMenu: (props) => (
		<DefaultContextMenu {...props} coveredRight={coveredByPanels}>
			<PropertiesMenuItem />
			<ExtensionActionItems />
			<AddToBoardItems />
			<DefaultContextMenuContent />
		</DefaultContextMenu>
	),
	KeyboardShortcutsDialog: (props) => (
		<DefaultKeyboardShortcutsDialog {...props}>
			<DefaultKeyboardShortcutsDialogContent />
		</DefaultKeyboardShortcutsDialog>
	),
}
