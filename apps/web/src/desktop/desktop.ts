import { getCommand, type CommandContext } from '@lifeboard/node-kit'
import { useEffect } from 'react'
import type { DesktopApi } from './api'

/** The desktop app around this page, or `undefined` in a browser. */
export const desktop: DesktopApi | undefined = typeof window === 'undefined' ? undefined : window.lifeboardDesktop

/**
 * The oldest desktop app this page is made for. Raise it when the page needs something only a newer one
 * has, and it asks for that one. A missing feature the page can do without is no reason to.
 */
export const MIN_DESKTOP_VERSION = '0.2.0'

/** The newest desktop app, on the repo's Releases page (.github/workflows/desktop.yml). */
export const DESKTOP_DOWNLOAD = 'https://github.com/caspar000/endless-whiteboard/releases/latest/download/Lifeboard-mac.zip'

/** Whether `version` comes before `minimum`, number by number: 0.9.0 is before 0.10.0. */
export function isOlder(version: string, minimum: string): boolean {
	return version.localeCompare(minimum, 'en', { numeric: true }) < 0
}

export const desktopIsTooOld = desktop !== undefined && isOlder(desktop.version, MIN_DESKTOP_VERSION)

/** Marks the page for the styles that leave room for the Mac's window buttons. Before the first render. */
export function startDesktop(): void {
	if (!desktop) return
	const root = document.documentElement
	root.dataset.lbDesktop = ''
	desktop.onFullScreen((fullScreen) => root.toggleAttribute('data-lb-fullscreen', fullScreen))
}

/** Runs what is chosen in the Mac's menu bar, which are commands the app has anyway. */
export function useDesktopCommands(getContext: () => CommandContext): void {
	useEffect(
		() =>
			desktop?.onCommand((id) => {
				const command = getCommand(id)
				const ctx = getContext()
				if (command && command.when?.(ctx) !== false) void command.run(ctx)
				// ⌘W with no tab left to close closes the window, as in a browser.
				else if (id === 'tab.close') desktop.closeWindow()
			}),
		[getContext]
	)
}
