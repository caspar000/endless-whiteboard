import { getDisabledExtensions, getExtensionPage, getVisibleExtensionPages, subscribeToNodeDefinitions, type ExtensionPage } from '@lifeboard/node-kit'
import { Suspense, useCallback, useMemo, useSyncExternalStore } from 'react'
import type { BoardMeta } from '../boards/boardIndex'
import { toHash } from './useHashRoute'

/** The pages of the extensions that are switched on, followed as they change. */
export function useExtensionPages(): readonly ExtensionPage[] {
	const disabled = useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions)
	// eslint-disable-next-line react-hooks/exhaustive-deps
	return useMemo(() => getVisibleExtensionPages(), [disabled])
}

/** A page an extension adds, at `path` within it; or, with its extension off, a way to switch it on. */
export function ExtensionPageView({
	page: id,
	path,
	boards,
	onNavigate,
	onOpenBoard,
}: {
	page: string
	path: string
	boards: readonly BoardMeta[]
	onNavigate: (path: string) => void
	onOpenBoard: (boardId: string) => void
}) {
	const disabled = useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions)
	const found = getExtensionPage(id)
	const open = useCallback((boardId: string) => onOpenBoard(boardId), [onOpenBoard])
	if (!found) return <div className="lb-board__loading">There is no such page.</div>
	const { page, extension } = found
	if (disabled.has(extension.id)) {
		return (
			<div className="lb-board__loading">
				<p>
					{page.label} is switched off. <a href={toHash({ view: 'settings', tab: 'extensions', extensionId: extension.id })}>Switch it on in Settings</a>; nothing in it was deleted.
				</p>
			</div>
		)
	}
	return (
		<Suspense fallback={<div className="lb-board__loading">Loading…</div>}>
			<page.Component path={path} boards={boards} onNavigate={onNavigate} onOpenBoard={open} />
		</Suspense>
	)
}
