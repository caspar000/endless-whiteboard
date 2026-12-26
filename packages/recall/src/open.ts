import { openPanel, openWindow } from '@lifeboard/node-kit'

export const RECALL_PAGE = 'flashcards'
export const RECALL_PANEL = 'recall.board'
export const NEW_WINDOW = 'recall.new'

/** `#/flashcards/skill/<node>` goes through one skill's cards, `#/flashcards/all/<node>` lists them. */
export const pathTo = (view: 'skill' | 'all', nodeId = ''): string => (nodeId ? `${view}/${encodeURIComponent(nodeId)}` : view === 'all' ? 'all' : '')
export const goToCards = (view: 'skill' | 'all', nodeId = ''): void => {
	window.location.hash = `#/${RECALL_PAGE}${pathTo(view, nodeId) && `/${pathTo(view, nodeId)}`}`
}
/** The same beside the board, where the board has flashcards, so a skill opened from it doesn't lead away. */
export const showCards = (view: 'skill' | 'all', nodeId = ''): void => {
	if (!openPanel(RECALL_PANEL, pathTo(view, nodeId))) goToCards(view, nodeId)
}
export const openNewCard = (nodeId = '', text = ''): void => openWindow(NEW_WINDOW, { nodeId, text })
