import { extensionStore, getBoardBridge, type StoreRecord } from '@lifeboard/node-kit'

/** The slides and mind maps made for a skill, by the board they are on, so its window can open them. */
export interface StudyBoard extends StoreRecord {
	/** The board's id. */
	id: string
	kind: 'slides' | 'map'
	name: string
	nodeId: string
	at: number
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
export const studyBoards = extensionStore<StudyBoard>('ext.study-boards.boards', (r) => ({
	id: str(r.id),
	kind: r.kind === 'map' ? 'map' : 'slides',
	name: str(r.name),
	nodeId: str(r.nodeId),
	at: Number(r.at) || 0,
}))

/** Opens one. A board that is gone takes its record along. */
export async function openStudyBoard(board: StudyBoard): Promise<void> {
	if (!(await getBoardBridge()?.open(board.id))) studyBoards.remove(board.id)
}
