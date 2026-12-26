import { getDisabledExtensions, getExtensionPage, getVisibleExtensionPages, subscribeToNodeDefinitions, type ExtensionPage } from '@lifeboard/node-kit'
import { Suspense, useCallback, useMemo, useSyncExternalStore } from 'react'
import type { BoardMeta } from '../boards/boardIndex'
import { toHash } from './useHashRoute'

export const useDisabledExtensions = (): ReadonlySet<string> => useSyncExternalStore(subscribeToNodeDefinitions, getDisabledExtensions)

/** The pages of the extensions that are switched on, followed as they change. */
export function useExtensionPages(): readonly ExtensionPage[] {
	const disabled = useDisabledExtensions()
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
	onPage,
}: {
	page: string
	path: string
	boards: readonly BoardMeta[]
	onNavigate: (path: string) => void
	onOpenBoard: (boardId: string) => void
	/** Goes to another page of its group. */
	onPage: (page: string) => void
}) {
	const disabled = useDisabledExtensions()
	const pages = useExtensionPages()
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
	const shown = (
		<Suspense fallback={<div className="lb-board__loading">Loading…</div>}>
			<page.Component path={path} boards={boards} onNavigate={onNavigate} onOpenBoard={open} />
		</Suspense>
	)
	if (!page.group) return shown
	return (
		<div className="lb-page-group">
			<nav className="lb-page-group__nav" aria-label={page.group.label}>
				{pages
					.filter((p) => p.group?.id === page.group!.id)
					.map((p) => (
						<button key={p.id} type="button" aria-current={p === page ? 'page' : undefined} onClick={() => onPage(p.id)}>
							{p.label}
						</button>
					))}
			</nav>
			<div className="lb-page-group__page">{shown}</div>
		</div>
	)
}
