import { today } from './skills'
import { newRecordId, practicePauses, type PracticePause } from './store'

/** Holidays: nothing fades between their days. The one going on has no end yet. */
export const pauseNow = (): PracticePause | undefined => practicePauses.all().find((p) => !p.to)

export const startPause = (): void => {
	if (!pauseNow()) practicePauses.put({ id: newRecordId(), from: today(), to: '' })
}

export function endPause(): void {
	const pause = pauseNow()
	if (!pause) return
	if (pause.from >= today()) practicePauses.remove(pause.id)
	else practicePauses.put({ ...pause, to: today() })
}
