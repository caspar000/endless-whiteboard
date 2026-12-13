import { BOARD_EMBED_TYPE } from '@lifeboard/node-kit'
import { computed, getGpuScene, type Computed, type Editor, type TLShapeId } from '@lifeboard/canvas'

/**
 * Which embeds on a board draw their board live (docs/metaboard-plan.md, "Live budget"): those on
 * screen and wider than `MIN_LIVE_PX`, the largest first, at most `MAX_LIVE`, and always the one being
 * worked inside. The rest show the
 * board's preview picture, with no editor behind it. None on a board that isn't shown (a tab behind
 * the one in front), and none in an embedded board's own editor: past the first level, every embed is
 * a picture, so a board can't draw itself forever.
 */
export const MAX_LIVE = 6
export const MIN_LIVE_PX = 200

const embedded = new WeakSet<Editor>()

/** Marks an editor as an embed's, whose own embeds are never live. */
export function markEmbeddedEditor(editor: Editor): void {
	embedded.add(editor)
}

export function isEmbeddedEditor(editor: Editor): boolean {
	return embedded.has(editor)
}

const budgets = new WeakMap<Editor, Computed<ReadonlySet<TLShapeId>>>()

export function liveEmbeds(editor: Editor): Computed<ReadonlySet<TLShapeId>> {
	let budget = budgets.get(editor)
	if (budget) return budget
	// The page's embeds, worked out again only as shapes come and go, not as the camera moves.
	const embeds = computed('lifeboard:embeds', () =>
		[...editor.getCurrentPageShapeIds()].filter((id) => editor.getShape(id)?.type === BOARD_EMBED_TYPE)
	)
	budget = computed(
		'lifeboard:live-embeds',
		(): ReadonlySet<TLShapeId> => {
			if (embedded.has(editor) || !getGpuScene(editor).shown.get()) return EMPTY
			const ids = embeds.get()
			if (!ids.length) return EMPTY
			const viewport = editor.getViewportPageBounds()
			const zoom = editor.getZoomLevel()
			const candidates: { id: TLShapeId; area: number }[] = []
			for (const id of ids) {
				const bounds = editor.getShapePageBounds(id)
				if (!bounds || bounds.w * zoom < MIN_LIVE_PX || !viewport.collides(bounds)) continue
				candidates.push({ id, area: bounds.w * bounds.h })
			}
			candidates.sort((a, b) => b.area - a.area)
			const live = new Set(candidates.slice(0, MAX_LIVE).map((c) => c.id))
			// The one being worked inside, whatever its size.
			const editing = editor.getEditingShapeId()
			if (editing && ids.includes(editing)) live.add(editing)
			return live
		},
		{ isEqual: (a, b) => a.size === b.size && [...a].every((id) => b.has(id)) }
	)
	budgets.set(editor, budget)
	return budget
}

const EMPTY: ReadonlySet<TLShapeId> = new Set()
