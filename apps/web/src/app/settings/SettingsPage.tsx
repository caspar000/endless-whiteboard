import { useValue } from '@lifeboard/canvas'
import { useEffect, useRef } from 'react'
import { currentAccount } from '../../server/accounts'
import type { CanvasPrefs } from '../canvasPrefs'
import type { BoardsApi } from '../useBoards'
import type { Theme } from '../useTheme'
import { AccountPanel } from './AccountPanel'
import { AgentSkillPage } from './AgentSkillPage'
import { AgentsPanel } from './AgentsPanel'
import { AppearancePanel } from './AppearancePanel'
import { CanvasPanel } from './CanvasPanel'
import { ExtensionDetail } from './ExtensionDetail'
import { ExtensionsPanel } from './ExtensionsPanel'
import { GeneralPanel } from './GeneralPanel'
import { KeymapPanel } from './KeymapPanel'
import { ServerPanel } from './ServerPanel'
import { StoragePanel } from './StoragePanel'
import { AGENTS_TAB, EXTENSIONS_TAB, SETTINGS_GROUPS, SETTINGS_TABS, tabFor } from './sections'

/**
 * The settings page: a rail of tabs on the left, one tab at a time on the right — the help page's
 * layout, for the same reason it has one, and Obsidian's for anyone who arrives already knowing it.
 *
 * The selected tab lives in the route (see `useHashRoute`), not in state here, so a tab is a link and
 * the back button works between them — including back out of an extension's own page.
 */
export function SettingsPage({
	tab,
	itemId,
	onTab,
	onItem,
	onDraft,
	onChat,
	theme,
	onThemeChange,
	canvas,
	api,
	onImported,
}: {
	tab: string | undefined
	itemId: string | undefined
	onTab: (tab: string) => void
	/** Opens an extension's page or an agent skill's; `null` closes it and returns to the tab. */
	onItem: (tab: string, id: string | null) => void
	/** Puts something in the agent's box for the person to finish. */
	onDraft: (text: string) => void
	/** Opens one of the agent's conversations. */
	onChat: (sessionId: string) => void
	theme: Theme
	onThemeChange: (theme: Theme) => void
	canvas: CanvasPrefs
	api: BoardsApi
	onImported?: () => void
}) {
	const isAdmin = useValue('lifeboard:is-admin', () => currentAccount.get()?.isAdmin === true, [])
	const tabs = SETTINGS_TABS.filter((t) => !t.adminOnly || isAdmin)
	const active = tabFor(tab)
	// Only these tabs have pages of their own beneath them; an id on any other one is a stale link.
	const openId = active.id === EXTENSIONS_TAB || active.id === AGENTS_TAB ? itemId : undefined

	/**
	 * A new tab starts at its top.
	 *
	 * Only this pane scrolls, so without it opening Storage from the foot of the extensions list would
	 * show Storage halfway down — which reads as a page that failed to load its heading.
	 */
	const main = useRef<HTMLElement>(null)
	useEffect(() => {
		main.current?.scrollTo({ top: 0 })
	}, [active.id, openId])

	return (
		<div className="lb-railed">
			<nav className="lb-rail" aria-label="Settings sections">
				{SETTINGS_GROUPS.map((group) => {
					const inGroup = tabs.filter((t) => t.group === group)
					if (!inGroup.length) return null
					return (
						<div className="lb-rail__group" key={group}>
							<div className="lb-rail__title">{group}</div>
							{inGroup.map((t) => (
								<button
									key={t.id}
									className={
										t.id === active.id ? 'lb-rail__item lb-rail__item--active' : 'lb-rail__item'
									}
									aria-current={t.id === active.id ? 'page' : undefined}
									onClick={() => onTab(t.id)}
								>
									<span className="lb-rail__icon" aria-hidden="true">
										{t.icon}
									</span>
									<span>{t.label}</span>
								</button>
							))}
						</div>
					)
				})}
			</nav>

			<main className="lb-railed__main" ref={main}>
				<div className="lb-settings-page">
					{/* Both keyed so switching between two remounts the page rather than swapping its text under
					    a scroll position that belonged to the last one. */}
					{openId && active.id === EXTENSIONS_TAB ? (
						<ExtensionDetail key={openId} id={openId} onBack={() => onItem(EXTENSIONS_TAB, null)} />
					) : openId ? (
						<AgentSkillPage key={openId} id={openId} onOpen={(id) => onItem(AGENTS_TAB, id)} onDraft={onDraft} onChat={onChat} />
					) : (
						<>
							<header className="lb-home__header">
								<h1>{active.label}</h1>
							</header>
							{/* Matched on here rather than carried as a `Component` on the tab, because these
							    panels take genuinely different things — a theme, a boards API, a navigate — and
							    a single props bundle wide enough for all of them would hand every panel
							    capability it has no business having. */}
							{active.id === 'general' && <GeneralPanel />}
							{active.id === 'appearance' && (
								<AppearancePanel theme={theme} onThemeChange={onThemeChange} canvas={canvas} />
							)}
							{active.id === 'canvas' && <CanvasPanel canvas={canvas} />}
							{active.id === 'keyboard' && <KeymapPanel />}
							{active.id === 'storage' && <StoragePanel api={api} onImported={onImported} />}
							{active.id === 'account' && <AccountPanel hasServer={api.hasServer} />}
							{active.id === 'server' && <ServerPanel />}
							{active.id === EXTENSIONS_TAB && <ExtensionsPanel onOpen={(id) => onItem(EXTENSIONS_TAB, id)} />}
							{active.id === AGENTS_TAB && <AgentsPanel onSkill={(id) => onItem(AGENTS_TAB, id)} onChat={onChat} />}
						</>
					)}
				</div>
			</main>
		</div>
	)
}
