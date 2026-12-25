import { getCommand, type CommandContext } from '@lifeboard/node-kit'
import { useEffect } from 'react'
import type { DesktopApi } from './api'

/** The desktop app around this page, or `undefined` in a browser. */
export const desktop: DesktopApi | undefined = typeof window === 'undefined' ? undefined : window.lifeboardDesktop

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
