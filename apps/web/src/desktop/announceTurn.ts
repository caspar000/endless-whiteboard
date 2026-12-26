import { getChatState } from '../agent/chat'
import { desktop } from './desktop'

/** A notification shows about this much. */
const MAX_CHARS = 180

/** Says that the agent is done, with how its answer starts. The desktop app shows it only while you are elsewhere. */
export function announceTurn(): void {
	const { rows, turns } = getChatState()
	const turn = turns.at(-1)
	if (!desktop?.notify || !turn || turn.interrupted) return
	const last = rows.findLast((row) => row.turn === turn.id && (row.kind === 'agent' || row.kind === 'error'))
	const failed = last?.kind === 'error'
	const text = last && 'text' in last ? last.text.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim() : ''
	desktop.notify({
		title: failed ? 'The agent stopped' : 'The agent is done',
		body: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}…` : text,
	})
}
