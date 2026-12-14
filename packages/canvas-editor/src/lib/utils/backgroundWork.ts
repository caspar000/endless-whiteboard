/**
 * Work done behind the user: a board's preview drawn while they are on another board, the shapes off
 * screen coming onto the page after a board opens. It runs a few milliseconds at a time, a task each,
 * and stops while they are doing something. Done in one go, a preview kept the page from answering for
 * half a second or more and a board's shapes for a third of a second per 400, which is the pause felt
 * when typing, panning or switching boards.
 */

const INPUTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove'] as const

/** Loading counts as doing something: nothing starts behind a page still opening. */
let lastInputAt = performance.now()
let listening = false

function listen(): void {
	if (listening || typeof window === 'undefined') return
	listening = true
	const onInput = () => {
		lastInputAt = performance.now()
	}
	for (const type of INPUTS) window.addEventListener(type, onInput, { capture: true, passive: true })
}

/**
 * How long since the user pressed, typed, moved the pointer or turned the wheel.
 *
 * @public
 */
export function msSinceInput(): number {
	listen()
	return performance.now() - lastInputAt
}

/** Nobody is looking at a page in a tab behind another, or in a minimised window. */
const unseen = () => typeof document !== 'undefined' && document.hidden

function aborted(signal: AbortSignal | undefined): void {
	if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
}

/** @internal */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			clearTimeout(timer)
			reject(signal!.reason ?? new DOMException('Aborted', 'AbortError'))
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort)
			resolve()
		}, ms)
		signal?.addEventListener('abort', onAbort, { once: true })
	})
}

type TurnPriority = 'background' | 'user-visible'

interface Scheduler {
	postTask(run: () => void, options: { priority: TurnPriority; signal?: AbortSignal }): Promise<void>
}

/**
 * Resolves in a task of its own, so the page can draw a frame and answer input first. `background`
 * waits for everything else the page has to do; `user-visible` only takes its turn.
 *
 * @internal
 */
export function nextTurn(signal?: AbortSignal, priority: TurnPriority = 'background'): Promise<void> {
	const scheduler = (globalThis as { scheduler?: Partial<Scheduler> }).scheduler
	if (typeof scheduler?.postTask === 'function') {
		return scheduler.postTask(() => {}, { priority, ...(signal ? { signal } : {}) })
	}
	return sleep(0, signal)
}

/**
 * Resolves once the page has drawn a frame, or shortly if none is coming (a page out of sight draws
 * none). Between turns of work that each change the page, so every turn is seen before the next: tasks
 * one straight after another, however short, kept frames from being drawn at all.
 *
 * @internal
 */
export function afterFrame(): Promise<void> {
	return new Promise((resolve) => {
		let done = false
		const finish = () => {
			if (done) return
			done = true
			clearTimeout(timer)
			resolve()
		}
		const timer = setTimeout(finish, 100)
		// A task after the frame's callbacks, so past its paint too.
		if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => setTimeout(finish, 0))
	})
}

/**
 * Resolves once the user has done nothing for `ms`, or at once when the page can't be seen. Rejects
 * with the signal's reason when it aborts.
 *
 * @public
 */
export async function whenQuiet(ms: number, signal?: AbortSignal): Promise<void> {
	for (;;) {
		aborted(signal)
		if (unseen()) return
		const left = ms - msSinceInput()
		if (left <= 0) return
		await sleep(Math.max(left, 50), signal)
	}
}

/** How long a slice of background work runs before the page gets its turn. A frame is 16 ms. */
const SLICE_MS = 4
/** How long after the user's last input background work stays out of the way. */
const QUIET_MS = 600

/**
 * A pace for work that can stop between its steps (`TLSvgOptions.pace`): awaited before each step, it
 * returns at once while the slice has time left, and otherwise gives the page a turn and waits for the
 * user to have stopped. A page nobody can see runs flat out.
 *
 * @public
 */
export function backgroundPace(signal?: AbortSignal): () => Promise<void> {
	let sliceStart = performance.now()
	return async () => {
		aborted(signal)
		if (unseen()) return
		if (performance.now() - sliceStart < SLICE_MS && msSinceInput() >= QUIET_MS) return
		await nextTurn(signal)
		await whenQuiet(QUIET_MS, signal)
		sliceStart = performance.now()
	}
}
