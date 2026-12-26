import { useSyncExternalStore } from 'react'
import type { UpdateState } from './api'
import { desktop } from './desktop'

/** Whether there is a newer desktop app, and how far getting it is. `off` in a browser. */
let state: UpdateState = { state: 'off' }
const listeners = new Set<() => void>()

desktop?.updates?.onState((next) => {
	state = next
	for (const listener of listeners) listener()
})

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => void listeners.delete(listener)
}

export const useDesktopUpdate = (): UpdateState => useSyncExternalStore(subscribe, () => state)
