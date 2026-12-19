import { useSyncExternalStore } from 'react'

/** Where the phone layout starts (docs/mobile-plan.md); the app's styles.css uses the same width. */
export const PHONE_QUERY = '(max-width: 767px)'

/** Whether the window is phone-sized, live. */
export function usePhone(): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const query = window.matchMedia(PHONE_QUERY)
			query.addEventListener('change', onChange)
			return () => query.removeEventListener('change', onChange)
		},
		() => window.matchMedia(PHONE_QUERY).matches
	)
}
