import { sayDay, today } from '@lifeboard/practice'
import { sayValue, type Measure } from './measures'
import { letterOf } from './model'
import { measure, settings, type Result } from './store'

/** How the page and the agent's tools say things, so they say them alike. */

export const sayLetter = (points: number | null): string => (points === null ? '–' : letterOf(points).name)
export const sayPoints = (points: number | null, empty = 'No data yet'): string => (points === null ? empty : `${Math.floor(points)} of 100`)
export const sayResult = (r: Pick<Result, 'measure' | 'value' | 'reps' | 'label'>): string => {
	const to = measure(r.measure)
	const said = to ? sayValue(to, r.value, r.reps) : String(r.value)
	return r.label ? `${r.label}, ${said}` : said
}
export const nameOf = (to: Measure | undefined): string => to?.name ?? 'A measure that is gone'
export const daySaid = (day: string): string => sayDay(day, today())
/** Who a result is compared with. Someone whose age isn't known is taken for 30 (`measures.ts`). */
export const sayAmong = (among: string): string => (settings().born ? among : among.replace('your age', 'of 30'))
