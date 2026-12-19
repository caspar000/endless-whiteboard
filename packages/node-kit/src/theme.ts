import { useSyncExternalStore } from 'react'

export type ResolvedTheme = 'light' | 'dark'

/** The theme on screen now: `<html data-theme>`, which the app always resolves. Dark is the default. */
export function getResolvedTheme(): ResolvedTheme {
	return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function subscribeToResolvedTheme(onChange: () => void): () => void {
	const observer = new MutationObserver(onChange)
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
	return () => observer.disconnect()
}

/** The theme on screen, for components that draw or pick something per theme. */
export function useResolvedTheme(): ResolvedTheme {
	return useSyncExternalStore(subscribeToResolvedTheme, getResolvedTheme)
}
