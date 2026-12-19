import { addDays, type Day, type DayPage } from './model'

/**
 * The fasting widget's plain parts (DARK-20): the zones a fast passes through, the ring's laps and
 * colours, and which fast a page shows. The ring follows the fasting app's (github.com/caspar000/fasting-app,
 * `progress-ring.tsx`, `ring.ts`, `zones.ts`): a gradient through the zones' colours by the hour.
 */

export const HOUR_MS = 3_600_000

/** A widget's goal when it has none of its own. */
export const DEFAULT_GOAL_HOURS = 16
/** The longest goal a widget takes: where the ring's gradient reaches its darkest. */
export const MAX_GOAL_HOURS = 120

export type Scheme = 'light' | 'dark'

export interface Zone {
	id: string
	label: string
	/** The hour of the fast it starts at. Real ones vary by hours, so the ring blends between them. */
	startHour: number
	color: Record<Scheme, string>
}

export const ZONES: readonly Zone[] = [
	{ id: 'fed', label: 'Fed', startHour: 0, color: { light: '#93C5FD', dark: '#93C5FD' } },
	{ id: 'early-fast', label: 'Early fast', startHour: 5, color: { light: '#60A5FA', dark: '#60A5FA' } },
	{ id: 'fat-mobilization', label: 'Fat mobilization', startHour: 12, color: { light: '#3B82F6', dark: '#3B82F6' } },
	{ id: 'ketones-rising', label: 'Ketones rising', startHour: 24, color: { light: '#6366F1', dark: '#6366F1' } },
	{ id: 'ketosis', label: 'Ketosis', startHour: 40, color: { light: '#7C3AED', dark: '#8B5CF6' } },
	{ id: 'deep-ketosis', label: 'Deep ketosis', startHour: 64, color: { light: '#5B21B6', dark: '#7C3AED' } },
]

/** Where the gradient reaches its darkest colour, which it keeps from then on. */
const TIMELINE_END: { hour: number; color: Record<Scheme, string> } = { hour: 120, color: { light: '#2E1065', dark: '#6D28D9' } }

export interface PaletteStop {
	hour: number
	color: string
}

export function zonePalette(scheme: Scheme): PaletteStop[] {
	return [...ZONES.map((z) => ({ hour: z.startHour, color: z.color[scheme] })), { hour: TIMELINE_END.hour, color: TIMELINE_END.color[scheme] }]
}

export function zoneAt(hours: number): Zone {
	let current = ZONES[0]!
	for (const zone of ZONES) if (hours >= zone.startHour) current = zone
	return current
}

/** A lap is the goal for a goal under a day, a day otherwise. */
const MAX_LAP_HOURS = 24

export interface LapSpan {
	startHour: number
	endHour: number
}

export interface RingLayout {
	currentLap: LapSpan
	/** How much of the circle the current lap covers, 0 to 1. */
	currentSweep: number
	/** The lap before, drawn whole under the current one. */
	previousLap: LapSpan | null
	/** Where the goal sits on the current lap, 0 to 1: only for goals over a day, on the lap it falls in. */
	goalSweep: number | null
}

export function ringLayout(elapsedHours: number, goalHours: number): RingLayout {
	const elapsed = Math.max(0, elapsedHours)
	const lapHours = Math.min(Math.max(goalHours, 0.001), MAX_LAP_HOURS)
	const lap = Math.floor(elapsed / lapHours)
	const lapStart = lap * lapHours
	const goalLap = Math.ceil(goalHours / lapHours) - 1
	return {
		currentLap: { startHour: lapStart, endHour: elapsed },
		currentSweep: (elapsed - lapStart) / lapHours,
		previousLap: lap > 0 ? { startHour: lapStart - lapHours, endHour: lapStart } : null,
		goalSweep: goalHours > MAX_LAP_HOURS && lap === goalLap ? (goalHours - goalLap * lapHours) / lapHours : null,
	}
}

/** The palette's colour at an hour, blended between the stops either side. */
export function colorAt(hour: number, palette: readonly PaletteStop[]): string {
	const first = palette[0]
	const last = palette[palette.length - 1]
	if (!first || !last) return '#000000'
	if (hour <= first.hour) return first.color
	if (hour >= last.hour) return last.color
	for (let i = 0; i < palette.length - 1; i++) {
		const a = palette[i]!
		const b = palette[i + 1]!
		if (hour >= a.hour && hour <= b.hour) return mix(a.color, b.color, b.hour === a.hour ? 0 : (hour - a.hour) / (b.hour - a.hour))
	}
	return last.color
}

export interface GradientStop {
	/** 0 to 1 along the span. */
	pos: number
	color: string
}

/** The gradient between two hours of a fast: its ends, and every palette stop between them. */
export function slicePalette(span: LapSpan, palette: readonly PaletteStop[]): GradientStop[] {
	const start = colorAt(span.startHour, palette)
	if (span.endHour <= span.startHour) return [{ pos: 0, color: start }]
	const length = span.endHour - span.startHour
	return [
		{ pos: 0, color: start },
		...palette.filter((p) => p.hour > span.startHour && p.hour < span.endHour).map((p) => ({ pos: (p.hour - span.startHour) / length, color: p.color })),
		{ pos: 1, color: colorAt(span.endHour, palette) },
	]
}

/** A CSS conic gradient drawing `stops` clockwise from 12 o'clock over `sweep` of the circle, clear after. */
export function conicGradient(stops: readonly GradientStop[], sweep: number): string {
	const deg = (pos: number) => `${round(pos * sweep * 360)}deg`
	const parts = stops.map((s) => `${s.color} ${deg(s.pos)}`)
	if (sweep < 1) parts.push(`transparent ${deg(1)}`)
	return `conic-gradient(from 0deg, ${parts.join(', ')})`
}

const round = (n: number) => Math.round(n * 100) / 100

function mix(a: string, b: string, k: number): string {
	const ca = rgb(a)
	const cb = rgb(b)
	return `#${[0, 1, 2].map((i) => Math.round(ca[i]! + (cb[i]! - ca[i]!) * k).toString(16).padStart(2, '0')).join('')}`
}

function rgb(hex: string): [number, number, number] {
	const n = parseInt(hex.replace('#', ''), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/* -------------------------------------------------------------------------------- the stored fast */

/** How far back a page looks for a fast still running into it: the longest goal and a little more. */
export const FAST_LOOKBACK_DAYS = 7

/**
 * Which fast a day's widget shows, and the page it is stored on: the day's own, else one started on an
 * earlier page that was still running on this day (an overnight fast, shown the next morning too).
 */
export function shownFast(pages: Readonly<Record<string, DayPage>>, day: Day): { date: Day; fast: NonNullable<DayPage['fast']> } | null {
	const own = pages[day]?.fast
	if (own) return { date: day, fast: own }
	const dayStart = new Date(`${day}T00:00`).getTime()
	for (let i = 1; i <= FAST_LOOKBACK_DAYS; i++) {
		const date = addDays(day, -i)
		const fast = pages[date]?.fast
		if (!fast) continue
		// The nearest earlier fast is the only one that can still be running: a fast starts only when none is.
		return fast.end === undefined || fast.end >= dayStart ? { date, fast } : null
	}
	return null
}

/**
 * A fast's start moved to a time of day (`HH:MM`), on the day it started, so a fast of several days keeps
 * them. A time that would put the start after the fast's end (`latest`: its end, or now while it runs)
 * means the day before: 20:00 typed the morning after pressing Start late means last night. The time the
 * start already shows leaves it as it is, seconds and all.
 */
export function startAt(time: string, start: number, latest: number): number | null {
	const match = /^(\d{2}):(\d{2})$/.exec(time)
	if (!match) return null
	if (time === clockOf(start)) return start
	const at = new Date(start)
	at.setHours(Number(match[1]), Number(match[2]), 0, 0)
	if (at.getTime() > latest) at.setDate(at.getDate() - 1)
	return at.getTime()
}

/** `13:04:59`; hours go past 24 (`36:00:00`). */
export function formatElapsed(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000))
	const pad = (n: number) => String(n).padStart(2, '0')
	return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

/** `HH:MM` of a moment, local time. */
export function clockOf(ms: number): string {
	const d = new Date(ms)
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** `16h`, `1.5h`. */
export function hoursLabel(hours: number): string {
	return `${Math.round(hours * 10) / 10}h`
}

/** A widget's goal, kept to what the ring can draw. */
export function goalOf(goalHours: number | undefined): number {
	return goalHours && goalHours > 0 ? Math.min(MAX_GOAL_HOURS, goalHours) : DEFAULT_GOAL_HOURS
}
