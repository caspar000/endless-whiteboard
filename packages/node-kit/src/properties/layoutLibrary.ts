import { atom, type Editor, type JsonValue, type TLShape } from '@lifeboard/canvas'
import { parseStoredLayout, readPropertyLayout, setPropertyLayout, type PropertyLayout } from './layout'
import { propertyIdsOf } from './layoutEdit'

/**
 * Saved card layouts, and the layout clipboard (docs/property-display-plan.md).
 *
 * Saved layouts belong to a board: they live in its document meta beside the property registry, so
 * they sync, export and import with it, and the Display tab never lists another board's. Saving
 * snapshots a layout and applying copies it, so a card never refers to an entry and editing one card
 * never changes another.
 *
 * An entry remembers the properties of the card it was saved from. Marked `auto`, it is copied onto
 * every card on the board with exactly those properties: the ones there when it is turned on, and
 * every card that comes to have them later (created, pasted, or given or stripped of a property).
 */

export interface SavedLayout {
	name: string
	layout: PropertyLayout
	/** The property ids of the card it was saved from, sorted. What `auto` matches on. */
	properties: string[]
	auto: boolean
}

const META_KEY = 'lifeboard:cardLayouts'

export function readSavedLayouts(editor: Editor): SavedLayout[] {
	return parseSavedLayouts(editor.getDocumentSettings().meta[META_KEY])
}

function parseSavedLayouts(raw: unknown): SavedLayout[] {
	if (!Array.isArray(raw)) return []
	return raw.flatMap((entry): SavedLayout[] => {
		if (!entry || typeof entry !== 'object') return []
		const { name, layout, properties, auto } = entry as Record<string, unknown>
		const parsed = parseStoredLayout(layout)
		if (typeof name !== 'string' || !name.trim() || !parsed) return []
		const ids = Array.isArray(properties) ? properties.filter((id): id is string => typeof id === 'string') : []
		return [{ name: name.trim(), layout: parsed, properties: [...ids].sort(), auto: auto === true && ids.length > 0 }]
	})
}

function writeSavedLayouts(editor: Editor, list: readonly SavedLayout[]): void {
	editor.updateDocumentSettings({
		meta: {
			...editor.getDocumentSettings().meta,
			[META_KEY]: JSON.parse(JSON.stringify(list)) as JsonValue,
		},
	})
}

/**
 * Saves under a name, replacing a layout already saved under it (ignoring case). A replaced entry
 * keeps its `auto`, and an automatic one is copied onto its cards again.
 */
export function saveLayout(editor: Editor, name: string, layout: PropertyLayout, properties: readonly string[]): void {
	const trimmed = name.trim()
	if (!trimmed) return
	const key = trimmed.toLowerCase()
	const current = readSavedLayouts(editor)
	const index = current.findIndex((saved) => saved.name.toLowerCase() === key)
	const entry: SavedLayout = {
		name: trimmed,
		layout: JSON.parse(JSON.stringify(layout)) as PropertyLayout,
		properties: [...properties].sort(),
		auto: index !== -1 && current[index]!.auto && properties.length > 0,
	}
	const next = index === -1 ? [...current, entry] : current.map((saved, i) => (i === index ? entry : saved))
	editor.run(() => {
		writeSavedLayouts(editor, entry.auto ? onlyAutoFor(next, entry) : next)
		if (entry.auto) applyEverywhere(editor, entry)
	})
}

export function removeSavedLayout(editor: Editor, name: string): void {
	editor.run(() =>
		writeSavedLayouts(
			editor,
			readSavedLayouts(editor).filter((saved) => saved.name !== name)
		)
	)
}

/**
 * Turns automatic applying on or off. On copies the layout onto every card already on the board with
 * exactly its properties, and turns off any other entry for the same properties (two can't both win).
 * Off leaves the cards as they are.
 */
export function setSavedLayoutAuto(editor: Editor, name: string, auto: boolean): void {
	const current = readSavedLayouts(editor)
	const entry = current.find((saved) => saved.name === name)
	if (!entry || (auto && !entry.properties.length)) return
	const next = current.map((saved) => (saved === entry ? { ...saved, auto } : saved))
	editor.run(() => {
		writeSavedLayouts(editor, auto ? onlyAutoFor(next, { ...entry, auto }) : next)
		if (auto) applyEverywhere(editor, entry)
	})
}

/** Turns `auto` off on every entry for the same properties as `winner`, other than it. */
function onlyAutoFor(list: readonly SavedLayout[], winner: SavedLayout): SavedLayout[] {
	const key = winner.properties.join('\u0000')
	return list.map((saved) =>
		saved.name !== winner.name && saved.auto && saved.properties.join('\u0000') === key ? { ...saved, auto: false } : saved
	)
}

/** The automatic entry a card with these properties gets, if any. */
export function autoLayoutFor(list: readonly SavedLayout[], properties: readonly string[]): SavedLayout | undefined {
	if (!properties.length) return undefined
	const key = properties.join('\u0000')
	return list.find((saved) => saved.auto && saved.properties.join('\u0000') === key)
}

function applyIfDifferent(editor: Editor, shape: TLShape, layout: PropertyLayout): void {
	if (JSON.stringify(readPropertyLayout(shape)) !== JSON.stringify(layout)) setPropertyLayout(editor, shape, layout)
}

function applyEverywhere(editor: Editor, entry: SavedLayout): void {
	const key = entry.properties.join('\u0000')
	for (const shape of editor.getCurrentPageShapes()) {
		if (propertyIdsOf(shape).join('\u0000') === key) applyIfDifferent(editor, shape, entry.layout)
	}
}

/**
 * Keeps automatic layouts applied for as long as the editor lives: a card that is created with, or
 * comes to have, exactly an automatic entry's properties gets its layout. Only this device's own
 * changes are acted on; another device applies the rule to its own. Changing a card's layout by hand
 * afterwards sticks until its properties change again.
 */
export function installAutoLayouts(editor: Editor): () => void {
	adoptVaultLayouts(editor)
	const apply = (shape: TLShape) => {
		const entry = autoLayoutFor(readSavedLayouts(editor), propertyIdsOf(shape))
		if (entry) applyIfDifferent(editor, shape, entry.layout)
	}
	const stopCreate = editor.sideEffects.registerAfterCreateHandler('shape', (shape, source) => {
		if (source === 'user') apply(shape)
	})
	const stopChange = editor.sideEffects.registerAfterChangeHandler('shape', (prev, next, source) => {
		if (source !== 'user' || prev.meta === next.meta) return
		if (propertyIdsOf(prev).join('\u0000') === propertyIdsOf(next).join('\u0000')) return
		apply(next)
	})
	return () => {
		stopCreate()
		stopChange()
	}
}

/**
 * Saved layouts used to be one list for the whole vault. A board that has never had its own list takes
 * the old entries some card on it still carries (saving snapshots a card's layout, so the board it was
 * saved on has one), and leaves the rest to the boards they came from.
 */
const vaultLibrary = atom<readonly { name: string; layout: PropertyLayout }[]>('lifeboard:layout-library', [])

/** The old vault-wide list, as stored or synced. Read only to hand entries to their boards. */
export function replaceLayoutLibrary(raw: unknown): void {
	if (!Array.isArray(raw)) return
	vaultLibrary.set(
		raw.flatMap((entry) => {
			if (!entry || typeof entry !== 'object') return []
			const { name, layout } = entry as { name?: unknown; layout?: unknown }
			const parsed = parseStoredLayout(layout)
			return typeof name === 'string' && name.trim() && parsed ? [{ name: name.trim(), layout: parsed }] : []
		})
	)
}

export function adoptVaultLayouts(editor: Editor): void {
	if (editor.getInstanceState().isReadonly || editor.getDocumentSettings().meta[META_KEY] !== undefined) return
	const shapes = editor.getCurrentPageShapes()
	const adopted = vaultLibrary.get().flatMap((saved): SavedLayout[] => {
		const json = JSON.stringify(saved.layout)
		const card = shapes.find((shape) => JSON.stringify(readPropertyLayout(shape)) === json)
		return card ? [{ ...saved, properties: propertyIdsOf(card), auto: false }] : []
	})
	if (adopted.length) editor.run(() => writeSavedLayouts(editor, adopted), { history: 'ignore' })
}

/**
 * The layout clipboard: `undefined` until something is copied, `null` when what was copied is the
 * automatic layout (pasting that removes a card's own layout).
 */
const copied = atom<PropertyLayout | null | undefined>('lifeboard:layout-clipboard', undefined)

export function copyLayout(layout: PropertyLayout | null): void {
	copied.set(layout)
}

export function getCopiedLayout(): PropertyLayout | null | undefined {
	return copied.get()
}
