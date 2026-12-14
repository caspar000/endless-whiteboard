import { atom, computed, react, type Atom, type Computed } from '@tldraw/state'
import type { TLShapeId } from '@tldraw/tlschema'
import type { Editor } from '../editor/Editor'
import { getGpuScene } from '../gpu/gpuScene'
import { afterFrame, nextTurn, sleep, whenQuiet } from '../utils/backgroundWork'

/**
 * Each mounted shape's container element, by id, kept by `Shape` as it mounts and unmounts. Finding
 * one with `querySelector` walks the whole page; on a big board, doing that for every shape cost more
 * than everything else opening it did.
 *
 * And which shapes are mounted at all (docs/gpu-renderer-plan.md, phase 8): on a big board, a shape
 * whose util says it `canLeavePage` is unmounted while it's off screen or drawn by the GPU layer, as
 * each mounted one costs some fifty kilobytes and eight elements. Whatever needs one of those
 * elements (an export) asks for it with `requestShapeElement`, which mounts it until released.
 *
 * A board that isn't big ends up with every shape mounted, as before, but gets there a few at a time
 * (`Pacing`): what is on screen first, the rest behind the user.
 */

/** Boards with more shapes than this unmount the ones that can leave the page. */
export const LEAVE_PAGE_ABOVE = 2000
/** For tests: a smaller board that does the same. */
const LEAVE_PAGE_ABOVE_KEY = 'lifeboard:leave-page-above'

interface EditorElements {
	readonly elements: Map<TLShapeId, HTMLElement>
	readonly listeners: Set<(id: TLShapeId) => void>
	readonly waiting: Map<TLShapeId, Set<(el: HTMLElement) => void>>
	/** How many asked for each shape to be mounted. */
	readonly pinCounts: Map<TLShapeId, number>
	readonly pinned: Atom<ReadonlySet<TLShapeId>>
	mounted?: Computed<MountedShapes>
	/**
	 * Each shape's `canLeavePage`, until its record changes. Asked of every shape off screen or drawn
	 * whenever what has left the page is worked out again, which is every turn of the GPU's reading on
	 * a big board: looking 20,000 records up each time cost more than the rest of it.
	 */
	canLeave?: Map<TLShapeId, boolean>
	/** How a board that isn't big mounts its shapes; `null` with pacing switched off. */
	pacing?: Pacing | null
	/** Whether a canvas has asked for the shapes to mount: without one, none ever will. */
	drawn?: boolean
}

/**
 * A board that isn't big mounts every shape, on screen or off, so a pan finds them there. Mounted
 * all at once that was one task of a third of a second per 400 shapes each time a board opened, which
 * is what switching to a board not opened yet in the session waited for. They are let onto the page
 * in turns instead:
 *
 * - **On screen**, at once: up to `FIRST_AT_ONCE` as the board opens and `LATER_AT_ONCE` after (a zoom
 *   out before the rest had arrived), and whatever is over that in the next turns, a frame's worth each.
 * - **Off screen**, behind the user: a few milliseconds at a time, and none while they are doing
 *   something. A shape is on the page from then on, as it was before.
 * - **A board hidden behind another** for `RELEASE_AFTER_HIDDEN_MS` lets go of the shapes off screen
 *   that can leave the page (`canLeavePage`), a few at a time too, and takes them back once it is shown.
 *   What was on screen stays, so switching back draws at once. Eight boards open kept every shape of
 *   each mounted: 317 MB of heap for eight of 1,000 shapes, and a collection of it stopped a pan for 190 ms.
 */
interface Pacing {
	/** The shapes let onto the page. */
	readonly admitted: Set<TLShapeId>
	/** Moved with every change to `admitted`. */
	readonly version: Atom<number>
	/** Has a hidden board let go of its shapes off screen now, not after a while. Resolves once it has. */
	letGo(): Promise<void>
}

/** Shapes on screen mounted in one task as a board opens: about 60 ms of mounting. */
const FIRST_AT_ONCE = 80
/** And in one task later, when more come on screen than have been let in. */
const LATER_AT_ONCE = 32
/** What a turn of mounting aims to take. A frame is 16 ms. */
const TURN_MS = 6
/** How long after the user's last input shapes off screen wait. */
const QUIET_MS = 200
/** How long a board is hidden before its shapes off screen leave the page. */
const RELEASE_AFTER_HIDDEN_MS = 20_000
/** `localStorage['lifeboard:paced-mount'] = 'off'` mounts every shape at once, as before. */
const PACED_MOUNT_KEY = 'lifeboard:paced-mount'

function pacedMounting(): boolean {
	try {
		return globalThis.localStorage?.getItem(PACED_MOUNT_KEY) !== 'off'
	} catch {
		return true
	}
}

function pacingOf(editor: Editor, e: EditorElements): Pacing | null {
	if (e.pacing !== undefined) return e.pacing
	if (!pacedMounting()) return (e.pacing = null)
	/** Waiting for a hidden board to have let go of its shapes (`letGo`). */
	const waiting: (() => void)[] = []
	const admitted = new Set<TLShapeId>()
	const version = atom('paced mounting', 0)
	const pacing: Pacing = (e.pacing = {
		admitted,
		version,
		letGo: () =>
			new Promise<void>((resolve) => {
				if (disposed || scene.shown.__unsafe__getWithoutCapture()) return resolve()
				// Hidden long enough, as far as letting go goes.
				hiddenSince = -Infinity
				waiting.push(resolve)
				wake?.()
				kick()
			}),
	})
	const scene = getGpuScene(editor)
	const changed = () => version.set(version.__unsafe__getWithoutCapture() + 1)
	let disposed = false
	let running = false
	/** Since when the board has been hidden behind another. */
	let hiddenSince: number | null = null
	/** Ends the wait for a hidden board's shapes to leave: something has changed. */
	let wake: (() => void) | null = null
	/** The rendering list every shape of which is on the page: nothing to do until it changes. */
	let settledFor: unknown = null

	const hiddenLong = () => hiddenSince !== null && performance.now() - hiddenSince >= RELEASE_AFTER_HIDDEN_MS

	/** What to do next and to which shapes, `limit` of them at most. */
	const work = (limit: number): { kind: 'screen' | 'rest' | 'release'; ids: TLShapeId[] } | null => {
		const list = scene.renderingList.__unsafe__getWithoutCapture()
		if (list.length > leavePageAbove()) return null
		const culled = scene.culled.__unsafe__getWithoutCapture()
		const shown = scene.shown.__unsafe__getWithoutCapture()
		const screen: TLShapeId[] = []
		const rest: TLShapeId[] = []
		for (const { id } of list) {
			if (admitted.has(id)) continue
			if (!culled.has(id)) {
				screen.push(id)
				if (screen.length >= limit) break
			} else if (shown && rest.length < limit) rest.push(id)
		}
		if (screen.length) return { kind: 'screen', ids: screen }
		if (rest.length) return { kind: 'rest', ids: rest }
		if (shown) {
			settledFor = list
			return null
		}
		const pinned = e.pinned.__unsafe__getWithoutCapture()
		const canLeave = canLeaveAnswers(editor, e)
		const going: TLShapeId[] = []
		for (const { id, util } of list) {
			if (!admitted.has(id) || !culled.has(id) || pinned.has(id)) continue
			let can = canLeave.get(id)
			if (can === undefined) {
				const shape = editor.store.unsafeGetWithoutCapture(id)
				can = !!shape && util.canLeavePage(shape)
				if (shape) canLeave.set(id, can)
			}
			if (!can) continue
			going.push(id)
			if (going.length >= limit) break
		}
		return going.length ? { kind: 'release', ids: going } : null
	}

	/** Resolves, with the time, once these shapes are on the page, or after a while if they never are. */
	const whenMounted = (ids: TLShapeId[]) =>
		new Promise<number>((resolve) => {
			const waiting = new Set(ids.filter((id) => !e.elements.has(id)))
			const done = () => {
				clearTimeout(timer)
				e.listeners.delete(heard)
				resolve(performance.now())
			}
			const heard = (id: TLShapeId) => {
				if (waiting.delete(id) && !waiting.size) done()
			}
			const timer = setTimeout(done, 400)
			if (waiting.size) e.listeners.add(heard)
			else done()
		})

	const run = async () => {
		let batch = 8
		for (;;) {
			if (disposed) return
			const next = work(1)
			if (!next) return
			if (next.kind === 'release' && !hiddenLong()) {
				const wait = RELEASE_AFTER_HIDDEN_MS - (performance.now() - hiddenSince!)
				await Promise.race([sleep(wait), new Promise<void>((resolve) => (wake = resolve))])
				wake = null
				continue
			}
			// A turn a frame, so each is drawn before the next; and what is off screen behind the user.
			await afterFrame()
			if (next.kind !== 'screen') {
				await nextTurn()
				await whenQuiet(QUIET_MS)
			}
			if (disposed) return
			// What there is to do may have changed while waiting.
			const now = work(batch)
			if (!now) return
			if (now.kind === 'release') {
				if (!hiddenLong()) continue
				for (const id of now.ids) admitted.delete(id)
				settledFor = null
				changed()
				continue
			}
			for (const id of now.ids) admitted.add(id)
			const started = performance.now()
			const mounted = whenMounted(now.ids)
			changed()
			// React renders them in a task of its own. The next turn is sized by how long this one took.
			const took = Math.max((await mounted) - started, 0.5)
			batch = Math.max(2, Math.min(64, Math.round((batch * TURN_MS) / took)))
		}
	}

	/**
	 * Asked while a run was ending: what it last looked at may have changed since. A run that found
	 * nothing to do clears `running` a moment after it returns, and a camera set in the same task (an
	 * embed's, as it mounts) would otherwise have its shapes wait for the next change.
	 */
	let again = false
	const kick = () => {
		if (disposed) return
		if (running) {
			again = true
			return
		}
		running = true
		again = false
		void run()
			.catch((error) => console.error(error))
			.finally(() => {
				running = false
				if (again) return kick()
				// Nothing left to do: whoever waited for shapes to leave has what there was to have.
				for (const resolve of waiting.splice(0)) resolve()
			})
	}

	let started = false
	const start = () => {
		if (disposed || started) return
		started = true
		const stop = react('paced mounting', () => {
			const list = scene.renderingList.get()
			const culled = scene.culled.get()
			const shown = scene.shown.get()
			if (list.length > leavePageAbove()) return
			hiddenSince = shown ? null : (hiddenSince ?? performance.now())
			if (settledFor === list && shown) return
			// Shapes deleted since are forgotten, now and then.
			if (admitted.size > list.length + 256) {
				const there = new Set(list.map((entry) => entry.id))
				for (const id of admitted) if (!there.has(id)) admitted.delete(id)
			}
			let room = admitted.size ? LATER_AT_ONCE : FIRST_AT_ONCE
			let letIn = false
			let more = false
			for (const { id } of list) {
				if (admitted.has(id)) continue
				if (!culled.has(id) && room > 0) {
					admitted.add(id)
					room--
					letIn = true
				} else more = true
			}
			if (letIn) changed()
			if (!more && shown) settledFor = list
			wake?.()
			// Shown again: nothing leaves now.
			if (shown) for (const resolve of waiting.splice(0)) resolve()
			if (more || !shown) kick()
		})
		editor.disposables.add(stop)
	}
	// From the editor's mount on, so what is on screen is worked out with the camera where the app
	// put it (a server board's is set as it mounts). A canvas drawn outside one starts straight away.
	editor.once('mount', start)
	setTimeout(start, 100)
	editor.disposables.add(() => {
		disposed = true
		wake?.()
		for (const resolve of waiting.splice(0)) resolve()
	})
	return pacing
}

type TLRenderingShape = ReturnType<Editor['getRenderingShapeList']>[number]

interface MountedShapes {
	list: TLRenderingShape[]
	/** What has left the page. */
	left: ReadonlySet<TLShapeId>
	/** Whether the board is big enough for shapes to leave the page. */
	big: boolean
}

const byEditor = new WeakMap<Editor, EditorElements>()

function of(editor: Editor): EditorElements {
	let e = byEditor.get(editor)
	if (!e) {
		e = {
			elements: new Map(),
			listeners: new Set(),
			waiting: new Map(),
			pinCounts: new Map(),
			pinned: atom('pinned shape elements', new Set<TLShapeId>()),
		}
		byEditor.set(editor, e)
	}
	return e
}

/** A mounted shape's container (not its background's), or undefined if it isn't mounted. */
export function getShapeElement(editor: Editor, id: TLShapeId): HTMLElement | undefined {
	return byEditor.get(editor)?.elements.get(id)
}

/** @internal */
export function setShapeElement(editor: Editor, id: TLShapeId, el: HTMLElement | null) {
	const e = of(editor)
	if (!el) {
		e.elements.delete(id)
		return
	}
	e.elements.set(id, el)
	for (const listener of e.listeners) listener(id)
	const waiting = e.waiting.get(id)
	if (waiting) {
		e.waiting.delete(id)
		for (const resolve of waiting) resolve(el)
	}
}

/** Calls `listener` with each shape that mounts. Returns the way to stop. @internal */
export function onShapeMounted(editor: Editor, listener: (id: TLShapeId) => void): () => void {
	const e = of(editor)
	e.listeners.add(listener)
	return () => e.listeners.delete(listener)
}

/**
 * A shape's element, mounted for as long as it's needed: `release` lets it leave the page again.
 * `el` is undefined if the shape didn't mount within `timeoutMs` (it was deleted, or the board is
 * hidden and doesn't render).
 *
 * @public
 */
export async function requestShapeElement(
	editor: Editor,
	id: TLShapeId,
	timeoutMs = 3000
): Promise<{ el: HTMLElement | undefined; release(): void }> {
	const e = of(editor)
	// Asked before pinning it, which brings it back. Not mounted, but not because it left the page
	// (the board isn't rendered, as in tests): nothing is coming.
	const left = hasLeftPage(editor, id)
	const release = pinShapeElement(editor, id)
	let el = e.elements.get(id)
	if (!el && !left) return { el: undefined, release }
	if (!el) {
		el = await new Promise<HTMLElement | undefined>((resolve) => {
			let waiting = e.waiting.get(id)
			if (!waiting) e.waiting.set(id, (waiting = new Set()))
			const done = (found: HTMLElement | undefined) => {
				clearTimeout(timer)
				waiting!.delete(done)
				resolve(found)
			}
			const timer = setTimeout(() => done(undefined), timeoutMs)
			waiting.add(done)
		})
		// Mounted in a layout effect: let what it renders after that (its own effects) settle.
		if (el) await new Promise((resolve) => setTimeout(resolve, 0))
	}
	return { el, release }
}

/**
 * Keeps a shape mounted, or mounts it, until the returned function is called. `requestShapeElement`
 * for when the element itself is wanted.
 *
 * @internal
 */
export function pinShapeElement(editor: Editor, id: TLShapeId): () => void {
	const e = of(editor)
	e.pinCounts.set(id, (e.pinCounts.get(id) ?? 0) + 1)
	if (e.pinCounts.get(id) === 1) e.pinned.set(new Set(e.pinCounts.keys()))
	let released = false
	return () => {
		if (released) return
		released = true
		const n = (e.pinCounts.get(id) ?? 1) - 1
		if (n > 0) e.pinCounts.set(id, n)
		else {
			e.pinCounts.delete(id)
			e.pinned.set(new Set(e.pinCounts.keys()))
		}
	}
}

/**
 * Has a board hidden behind another let go of the shapes off screen that can leave the page, now and a
 * few at a time, where it would after `RELEASE_AFTER_HIDDEN_MS`. Resolves once they have left, at once
 * for a board that is shown, is big, or doesn't pace its mounting. For work on a hidden board that
 * costs by the shape mounted: drawn in the other theme for a preview, every mounted shape draws again.
 *
 * @public
 */
export function releaseHiddenShapes(editor: Editor): Promise<void> {
	const e = of(editor)
	// Made by the canvas as it first draws; a board never drawn has nothing mounted.
	return e.pacing ? e.pacing.letGo() : Promise.resolve()
}

/** Whether a shape has left the page (see `getMountedShapeList`). @internal */
export function hasLeftPage(editor: Editor, id: TLShapeId): boolean {
	const mounted = mountedShapes(editor)
	// On a board that isn't big, a shape not mounted is on its way only if a canvas draws the board.
	return mounted.left.has(id) && (mounted.big || !!of(editor).drawn)
}

function leavePageAbove(): number {
	try {
		const raw = globalThis.localStorage?.getItem(LEAVE_PAGE_ABOVE_KEY)
		if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw))) return Number(raw)
	} catch {
		// No storage: the default.
	}
	return LEAVE_PAGE_ABOVE
}

/**
 * The shapes to mount, in the order to mount them: the rendering list, less the shapes that have
 * left the page or have yet to come onto it. Changes when a shape goes off screen or comes back, or
 * the GPU layer starts or stops drawing it, not when the camera moves.
 *
 * @public
 */
export function getMountedShapeList(editor: Editor): TLRenderingShape[] {
	of(editor).drawn = true
	return mountedShapes(editor).list
}

function canLeaveAnswers(editor: Editor, e: EditorElements): Map<TLShapeId, boolean> {
	if (e.canLeave) return e.canLeave
	const answers = (e.canLeave = new Map())
	const forget = (shape: { id: TLShapeId }) => void answers.delete(shape.id)
	editor.disposables.add(editor.sideEffects.registerAfterChangeHandler('shape', (_prev, next) => forget(next)))
	editor.disposables.add(editor.sideEffects.registerAfterDeleteHandler('shape', forget))
	return answers
}

const sameList = (a: TLRenderingShape[], b: TLRenderingShape[]) => a.length === b.length && a.every((x, i) => x === b[i])

function mountedShapes(editor: Editor) {
	const e = of(editor)
	e.mounted ??= computed(
		'mounted shapes',
		() => {
			// The scene's latched copies, set only when they change: the editor's own computeds have a
			// parent for every shape, which each change here (a pin, a release) made them all check again.
			const scene = getGpuScene(editor)
			const list = scene.renderingList.get()
			const left = new Set<TLShapeId>()
			if (list.length <= leavePageAbove()) {
				const pacing = pacingOf(editor, e)
				if (!pacing) return { list, left, big: false }
				pacing.version.get()
				const pinned = e.pinned.get()
				const out: TLRenderingShape[] = []
				for (const entry of list) {
					if (pacing.admitted.has(entry.id) || pinned.has(entry.id)) out.push(entry)
					else left.add(entry.id)
				}
				return { list: left.size ? out : list, left, big: false }
			}
			const culled = scene.culled.get()
			const drawn = scene.hiddenNow.get()
			const pinned = e.pinned.get()
			const canLeave = canLeaveAnswers(editor, e)
			const out: TLRenderingShape[] = []
			for (const entry of list) {
				if ((culled.has(entry.id) || drawn.has(entry.id)) && !pinned.has(entry.id)) {
					// Untracked: a change that could make it stay (new text with an expression) changes its
					// props, which the GPU layer reads it again for, or brings it back on screen.
					let can = canLeave.get(entry.id)
					if (can === undefined) {
						const shape = editor.store.unsafeGetWithoutCapture(entry.id)
						can = !!shape && entry.util.canLeavePage(shape)
						if (shape) canLeave.set(entry.id, can)
					}
					if (can) {
						left.add(entry.id)
						continue
					}
				}
				out.push(entry)
			}
			return { list: out, left, big: true }
		},
		{
			isEqual: (a: MountedShapes, b: MountedShapes) => a.big === b.big && a.left.size === b.left.size && sameList(a.list, b.list),
		}
	)
	return e.mounted.get()
}
