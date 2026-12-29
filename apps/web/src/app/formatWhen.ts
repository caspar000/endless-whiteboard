/** When something happened, as a person says it: `Today, 14:20`, `Saturday 10:05`, `12 Nov 2026`. */
export function formatWhen(ts: number): string {
	const now = new Date()
	const then = new Date(ts)
	const sameDay = now.toDateString() === then.toDateString()
	const time = then.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

	if (sameDay) return `Today, ${time}`

	const yesterday = new Date(now)
	yesterday.setDate(now.getDate() - 1)
	if (yesterday.toDateString() === then.toDateString()) return `Yesterday, ${time}`

	// Within the last week, the weekday is more readable than a date.
	if (now.getTime() - ts < 6 * 86_400_000) {
		return `${then.toLocaleDateString('en-GB', { weekday: 'long' })} ${time}`
	}

	return then.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
