import { openWindow } from '@lifeboard/node-kit'

export const RECALL_PAGE = 'flashcards'
export const NEW_WINDOW = 'recall.new'

/** `#/flashcards/skill/<node>` goes through one skill's cards, `#/flashcards/all/<node>` lists them. */
export const pathTo = (view: 'skill' | 'all', nodeId = ''): string => (nodeId ? `${view}/${encodeURIComponent(nodeId)}` : view === 'all' ? 'all' : '')
export const goToCards = (view: 'skill' | 'all', nodeId = ''): void => {
	window.location.hash = `#/${RECALL_PAGE}${pathTo(view, nodeId) && `/${pathTo(view, nodeId)}`}`
}
export const openNewCard = (nodeId = '', text = ''): void => openWindow(NEW_WINDOW, { nodeId, text })
