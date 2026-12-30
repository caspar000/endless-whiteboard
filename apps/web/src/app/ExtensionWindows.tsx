import { useValue } from '@lifeboard/canvas'
import {
	closeWindow,
	getDisabledExtensions,
	getExtensionWindow as windowOfExtension,
	getOpenWindows,
	minimiseWindow,
	proposals,
	subscribeToNodeDefinitions,
	type ExtensionWindow,
	type OpenWindow,
} from '@lifeboard/node-kit'
import { Maximize2, Minus, Sparkles, X } from 'lucide-react'
import { Suspense, useEffect, useRef, useSyncExternalStore, type KeyboardEvent } from 'react'
import { AgentResizeDivider, type AgentDivider } from './agentPanelWidth'
import { ProposalsBar, proposalsWindow } from './Proposals'

/** The app's own windows, in the same frames. */
const getExtensionWindow = (id: string): ExtensionWindow | undefined => (id === proposalsWindow.id ? proposalsWindow : windowOfExtension(id))

/** Closes a window unless it asks to stay (a session that would lose its place). */
function close(window: ExtensionWindow, open: OpenWindow): void {
	if (window.mayClose?.(open.params) === false) return
	closeWindow(open.id)
}

/** Whether the window in front is a panel at the right, which the board and the chrome make room for. */
export function useSideWindow(): boolean {
	const disabled = useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions)
	return useValue('lifeboard:side-window', () => frontOf(getOpenWindows())?.size === 'side', [disabled])
}

const frontOf = (open: readonly OpenWindow[]): ExtensionWindow | undefined => open.flatMap((o) => (o.minimised ? [] : (getExtensionWindow(o.id) ?? []))).at(-1)

/**
 * The windows extensions have open (`Extension.windows`), floating over whatever is on screen. They are
 * the shell's, not a board's, so moving between boards and pages leaves them where they were. A minimised
 * one stays mounted, so what it was showing is as it was left; its bar sits at the bottom of the window.
 */
export function ExtensionWindows({ onAsk, divider }: { /** Opens the agent beside a window it is told about. */ onAsk?: () => void; /** Drags the width of a panel at the right, when it is the only one there. */ divider?: AgentDivider }) {
	const open = useValue('lifeboard:open-windows', () => getOpenWindows(), [])
	// Switching an extension off takes its windows off screen.
	useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions)
	const shown = open.flatMap((o) => {
		const window = getExtensionWindow(o.id)
		return window ? [{ open: o, window }] : []
	})
	// The window that lists them says it already.
	const proposed = useValue('lifeboard:any-proposals', () => proposals.all().length > 0, []) && !open.some((o) => o.id === proposalsWindow.id)
	const wideInFront = frontOf(open)?.size === 'wide'
	const minimised = shown.filter(({ open: o }) => o.minimised)
	return (
		<>
			{/* In a fixed order, whichever is in front: moving one in the page would start its content again. */}
			{[...shown]
				.sort((a, b) => a.open.id.localeCompare(b.open.id))
				.map(({ open: o, window }) => (
					<Frame key={o.id} open={o} window={window} depth={shown.findIndex((s) => s.open.id === o.id)} onAsk={window.agentContext && onAsk} divider={divider} behind={wideInFront && window.size === 'side'} />
				))}
			{(minimised.length > 0 || proposed) && (
				<div className="lb-window-bars">
					{proposed && <ProposalsBar floating />}
					{minimised.map(({ open: o, window }) => (
						<div key={o.id} className="lb-window-bar lb-float">
							<button type="button" className="lb-window-bar__open" onClick={() => minimiseWindow(o.id, false)} title="Open the window again">
								<Maximize2 size={15} aria-hidden="true" />
								<span className="lb-window-bar__title">
									<WindowTitle window={window} open={o} />
								</span>
								{window.Minimised && <window.Minimised params={o.params} />}
							</button>
							<button type="button" className="lb-icon-btn" onClick={() => close(window, o)} aria-label="Close" title="Close">
								<X size={16} aria-hidden="true" />
							</button>
						</div>
					))}
				</div>
			)}
		</>
	)
}

function WindowTitle({ window, open }: { window: ExtensionWindow; open: OpenWindow }) {
	return <>{useValue('lifeboard:window-title', () => window.title(open.params), [window, open.params])}</>
}

interface FrameProps {
	open: OpenWindow
	window: ExtensionWindow
	depth: number
	/** A panel with a wide window over it, which is not as tall. */
	behind: boolean
	onAsk?: (() => void) | undefined
	divider?: AgentDivider | undefined
}

function Frame({ open, window, depth, behind, onAsk, divider }: FrameProps) {
	const frame = useRef<HTMLElement>(null)
	const body = useRef<HTMLDivElement>(null)
	const { id, params, minimised } = open
	// Focus comes along, so Escape and the keys inside work at once and the board's don't.
	useEffect(() => {
		if (!minimised) frame.current?.focus({ preventScroll: true })
	}, [id, params, minimised])

	// Opened on something else, it starts from the top again.
	useEffect(() => {
		if (body.current) body.current.scrollTop = 0
	}, [params])

	/*
	 * The canvas listens for its keys on the document, so a letter typed here would pick a tool on the
	 * board behind. Chords with ⌘ or Ctrl go on: ⌘K works from anywhere.
	 */
	const onKeyDown = (e: KeyboardEvent) => {
		if (!e.metaKey && !e.ctrlKey) e.stopPropagation()
		if (e.key !== 'Escape' || e.defaultPrevented) return
		const field = e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')
		if (field) (field as HTMLElement).blur()
		else close(window, open)
	}

	return (
		<section
			ref={frame}
			tabIndex={-1}
			role="dialog"
			aria-label={window.title(params)}
			className={`lb-window lb-window--${window.size} lb-float${behind ? ' lb-window--behind' : ''}`}
			style={{ zIndex: 200 + depth }}
			hidden={minimised}
			onKeyDown={onKeyDown}
		>
			{window.size === 'side' && divider && <AgentResizeDivider {...divider} label="Resize panel" />}
			<header className="lb-window__head">
				<h2>
					<WindowTitle window={window} open={open} />
				</h2>
				{onAsk && (
					<button type="button" className="lb-icon-btn" onClick={onAsk} aria-label="Ask the agent" title="Ask the agent about this">
						<Sparkles size={16} aria-hidden="true" />
					</button>
				)}
				<button type="button" className="lb-icon-btn" onClick={() => minimiseWindow(id)} aria-label="Minimise" title="Minimise">
					<Minus size={16} aria-hidden="true" />
				</button>
				<button type="button" className="lb-icon-btn" onClick={() => close(window, open)} aria-label="Close" title="Close">
					<X size={16} aria-hidden="true" />
				</button>
			</header>
			<div ref={body} className="lb-window__body">
				<Suspense fallback={<p className="lb-window__loading">Loading…</p>}>
					<window.Component params={params} close={() => closeWindow(id)} minimise={() => minimiseWindow(id)} />
				</Suspense>
			</div>
		</section>
	)
}
