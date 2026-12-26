import { closePanel, getOpenPanel, openPanel, openPanelGroup, panelsHere, type ExtensionGroup } from '@lifeboard/node-kit'
import { useValue } from '@lifeboard/canvas'
import { Maximize2, X } from 'lucide-react'
import { Suspense, useCallback } from 'react'
import { AgentResizeDivider, type AgentDivider } from './agentPanelWidth'
import { useDisabledExtensions } from './ExtensionPage'
import { toHash } from './useHashRoute'

/** The groups of panels the board in front has a use for, each a round button beside the agent's. */
export function usePanelGroups(): ExtensionGroup[] {
	const disabled = useDisabledExtensions()
	// Compared as text: what a board shows is asked again on every change of it.
	const ids = useValue('lifeboard:panel-groups', () => [...new Set(panelsHere().map((p) => p.group.id))].join(' '), [disabled])
	return ids ? ids.split(' ').flatMap((id) => panelsHere().find((p) => p.group.id === id)?.group ?? []) : []
}

/** Whether a panel is open for the board in front. The agent's, opened over it, hides it without closing it. */
export function usePanelOpen(): boolean {
	const disabled = useDisabledExtensions()
	return useValue('lifeboard:panel-open', () => !!getOpenPanel(), [disabled])
}

/** An extension's panels beside the board in front, in the agent panel's place (`Extension.panels`). */
export function BoardSidePanel({ divider, onClose }: { divider: AgentDivider; onClose: () => void }) {
	const disabled = useDisabledExtensions()
	const ids = useValue('lifeboard:panels-here', () => panelsHere().map((p) => p.id).join(' '), [disabled])
	const id = useValue('lifeboard:panel-shown', () => getOpenPanel()?.panel.id ?? '', [disabled])
	const path = useValue('lifeboard:panel-path', () => getOpenPanel()?.path ?? '', [disabled])
	const board = useValue('lifeboard:panel-board', () => getOpenPanel()?.board ?? null, [disabled])
	const onNavigate = useCallback((to: string) => void openPanel(id, to), [id])
	const here = panelsHere().filter((p) => ids.split(' ').includes(p.id))
	const panel = here.find((p) => p.id === id)
	if (!panel || !board) return null
	const { group, page } = panel
	const tabs = here.filter((p) => p.group.id === group.id)
	return (
		<aside className="lb-side-panel lb-side-panel--open lb-board-panel lb-float" aria-label={group.label}>
			<AgentResizeDivider {...divider} label={`Resize ${group.label} panel`} />
			<header className="lb-side-panel__header">
				<span className="lb-side-panel__mark" aria-hidden="true">
					<group.icon size={18} strokeWidth={1.75} />
				</span>
				<span className="lb-side-panel__heading">
					<span className="lb-side-panel__title">{group.label}</span>
					<span className="lb-side-panel__subline">{board.name}</span>
				</span>
				<span className="lb-side-panel__spacer" />
				{page && (
					<a className="lb-side-panel__icon" href={toHash({ view: 'page', page, path: '' })} title={`${panel.label} for every board`} aria-label={`${panel.label} for every board`}>
						<Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />
					</a>
				)}
				<button type="button" className="lb-side-panel__icon" onClick={onClose} title={`Close ${group.label} panel`} aria-label={`Close ${group.label} panel`}>
					<X size={18} strokeWidth={1.75} aria-hidden="true" />
				</button>
			</header>
			{tabs.length > 1 && (
				<nav className="lb-board-panel__tabs" aria-label={group.label}>
					{tabs.map((tab) => (
						<button key={tab.id} type="button" aria-current={tab === panel ? 'page' : undefined} onClick={() => openPanel(tab.id)}>
							<tab.icon size={16} strokeWidth={1.75} aria-hidden="true" />
							{tab.label}
						</button>
					))}
				</nav>
			)}
			<div className="lb-board-panel__body">
				<Suspense fallback={<div className="lb-window__loading">Loading…</div>}>
					<panel.Component key={`${board.id} ${panel.id}`} board={board} path={path} onNavigate={onNavigate} />
				</Suspense>
			</div>
		</aside>
	)
}

/** Shows a group's panels, or puts them away if they are what is on screen. */
export function togglePanelGroup(id: string, onScreen: boolean): void {
	if (onScreen && getOpenPanel()?.panel.group.id === id) closePanel()
	else openPanelGroup(id)
}
