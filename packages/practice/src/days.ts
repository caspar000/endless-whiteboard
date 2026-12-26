/** A day in local time, `YYYY-MM-DD`: practice counts by the day you did it on, wherever you are. */
export type Day = string

export function dayOf(date: Date | number = new Date()): Day {
	const d = new Date(date)
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isDay = (value: unknown): value is Day =>
	typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))

/** Days from `from` to `to`, negative when `to` is earlier. Counted in UTC, so a clock change costs no day. */
export const daysBetween = (from: Day, to: Day): number => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)

/** `Today`, `Yesterday`, or the date, with its year when that isn't this one. */
export function sayDay(day: Day, today: Day = dayOf()): string {
	const ago = daysBetween(day, today)
	if (ago === 0) return 'Today'
	if (ago === 1) return 'Yesterday'
	return new Date(`${day}T12:00`).toLocaleDateString(undefined, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
	})
}

/** `sayDay` inside a sentence: `today`, `yesterday`, `on Mon 3 Mar`. */
export function sayOn(day: Day, today: Day = dayOf()): string {
	const said = sayDay(day, today)
	return daysBetween(day, today) >= 0 && daysBetween(day, today) < 2 ? said.toLowerCase() : `on ${said}`
}

export const sayAgo = (days: number): string => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`)
export const sayIn = (days: number): string => (days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`)

/** `m:ss`. */
export const clock = (seconds: number): string => {
	const s = Math.max(0, Math.round(seconds))
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
