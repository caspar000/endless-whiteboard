import { Play, Square } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useResolvedTheme } from '../app/useTheme'
import { useDaily } from './context'
import {
	HOUR_MS,
	clockOf,
	colorAt,
	conicGradient,
	formatElapsed,
	goalOf,
	hoursLabel,
	ringLayout,
	shownFast,
	slicePalette,
	startAt,
	zoneAt,
	zonePalette,
	type PaletteStop,
	type Scheme,
	type Zone,
} from './fasting'
import { addDays, dayOf, longDay, today, type Day, type DayPage, type Fast, type Widget } from './model'
import { updatePage } from './store'
import { Block, widgetTitle } from './widgets'

/** The ring's stroke, as a share of its width: the fasting app's 18 on 300. */
const STROKE = 0.075
/** The least of the circle a fast that has just begun shows, so it is seen to have started. */
const MIN_SWEEP = 0.015

/** The time now, a second at a time while `live`. */
function useNow(live: boolean): number {
	const [now, setNow] = useState(() => Date.now())
	useEffect(() => {
		if (!live) return
		setNow(Date.now())
		const timer = window.setInterval(() => setNow(Date.now()), 1000)
		return () => window.clearInterval(timer)
	}, [live])
	return now
}

/**
 * A fast timed on a ring that fills as the fasting app's does (DARK-20): Start fast, End fast, and the
 * start time to put right when Start was pressed late. A fast is kept on the page of the day it was
 * started and shown on later pages while it runs.
 */
export function FastingWidget({ widget }: { widget: Widget }) {
	const { setup, day, pages, updatePage: updateThisPage } = useDaily()
	const scheme = useResolvedTheme()
	const shown = shownFast(pages, day)
	const fast = shown?.fast
	const running = !!fast && fast.end === undefined
	const now = useNow(running)
	const goal = goalOf(widget.config.goalHours)
	const isToday = day === today()
	const elapsed = fast ? (fast.end ?? now) - fast.start : 0
	const reached = elapsed >= goal * HOUR_MS

	/** Changes the shown fast, on the page it is kept on: this one (with what it shows), or an earlier one. */
	const changeFast = (change: (f: Fast) => Fast) => {
		if (!shown) return
		const apply = (p: DayPage): DayPage => (p.fast ? { ...p, fast: change(p.fast) } : p)
		if (shown.date === day) updateThisPage(apply)
		else updatePage(shown.date, apply)
	}
	const start = () => updateThisPage((p) => ({ ...p, fast: { start: Date.now() } }))
	const end = () => changeFast((f) => ({ ...f, end: Date.now() }))
	const moveStart = (time: string) => {
		const at = shown && startAt(time, shown.fast.start, shown.fast.end ?? Date.now())
		if (at && at !== shown.fast.start) changeFast((f) => ({ ...f, start: at }))
	}

	const meta = fast && reached ? 'Goal reached' : `${hoursLabel(goal)} goal`
	return (
		<Block title={widgetTitle(widget, setup.templates)} meta={meta} className="lb-fast">
			<div className="lb-fast__layout">
				<div className="lb-fast__dial">
					<Ring elapsedHours={elapsed / HOUR_MS} goalHours={goal} palette={zonePalette(scheme)} active={!!fast}>
						{fast ? (
							<>
								<span className="lb-fast__time">{formatElapsed(elapsed)}</span>
								<span className="lb-fast__label">{running ? `Fasting · ${hoursLabel(goal)}` : `Fasted · ${hoursLabel(goal)}`}</span>
								<ZonePill zone={zoneAt(elapsed / HOUR_MS)} scheme={scheme} />
							</>
						) : (
							<>
								<span className="lb-fast__time lb-fast__time--idle">00:00:00</span>
								<span className="lb-fast__label">{isToday ? 'Ready to fast' : 'No fast'}</span>
							</>
						)}
					</Ring>
				</div>
				{fast && (
					<div className="lb-fast__times">
						<span className="lb-fast__when">
							<span className="lb-daily-faint">Started{dateOf(fast.start) !== day ? ` ${dayWord(dateOf(fast.start), day)}` : ''}</span>
							<StartClock start={fast.start} onChange={moveStart} />
						</span>
						<span className="lb-fast__when lb-fast__when--end">
							<span className="lb-daily-faint">{running ? 'Goal' : 'Ended'}</span>
							<strong>{clockAndDay(fast.end ?? fast.start + goal * HOUR_MS, day)}</strong>
						</span>
					</div>
				)}
				{running ? (
					<button type="button" className="lb-daily-btn lb-fast__action lb-daily-noprint" onClick={end}>
						<Square size={12} aria-hidden="true" /> End fast
					</button>
				) : (
					isToday && (
						<button type="button" className="lb-daily-btn lb-daily-btn--primary lb-fast__action lb-daily-noprint" onClick={start}>
							<Play size={12} aria-hidden="true" /> {fast ? 'Start a new fast' : 'Start fast'}
						</button>
					)
				)}
			</div>
		</Block>
	)
}

/**
 * The start time, written as the end's is; pressed, it turns into a time field to put it right, so the
 * page never shows the browser's own way of writing a time.
 */
function StartClock({ start, onChange }: { start: number; onChange: (time: string) => void }) {
	const [editing, setEditing] = useState(false)
	if (!editing) {
		return (
			<button type="button" className="lb-fast__clock" title="Change when the fast started" aria-label={`Started at ${clockOf(start)}. Change it`} onClick={() => setEditing(true)}>
				{clockOf(start)}
			</button>
		)
	}
	return (
		<input
			type="time"
			className="lb-fast__clock lb-fast__clock--input"
			aria-label="When the fast started"
			autoFocus
			defaultValue={clockOf(start)}
			onBlur={(e) => {
				onChange(e.target.value)
				setEditing(false)
			}}
			onKeyDown={(e) => {
				if (e.key === 'Enter') e.currentTarget.blur()
				if (e.key === 'Escape') setEditing(false)
			}}
		/>
	)
}

/** "yesterday", or the date. */
function dayWord(date: Day, from: Day): string {
	return date === addDays(from, -1) ? 'yesterday' : longDay(date)
}

/** The day a moment falls on, local time. */
const dateOf = (ms: number): Day => dayOf(new Date(ms))

/** `12:00`, with the weekday when it is not the page's day. */
function clockAndDay(ms: number, day: Day): string {
	return dateOf(ms) === day ? clockOf(ms) : `${new Date(ms).toLocaleDateString(undefined, { weekday: 'short' })} ${clockOf(ms)}`
}

function ZonePill({ zone, scheme }: { zone: Zone; scheme: Scheme }) {
	return (
		<span className="lb-fast__zone">
			<span className="lb-fast__zonedot" style={{ background: zone.color[scheme] }} aria-hidden="true" />
			{zone.label}
		</span>
	)
}

/**
 * The ring: a track, the lap before drawn whole, and the current lap from 12 o'clock with rounded ends
 * and a soft shadow ahead of its tip. Conic gradients masked to a ring, so it scales with its box and
 * prints in colour.
 */
function Ring({ elapsedHours, goalHours, palette, active, children }: { elapsedHours: number; goalHours: number; palette: readonly PaletteStop[]; active: boolean; children: ReactNode }) {
	const layout = ringLayout(elapsedHours, goalHours)
	const sweep = active ? Math.max(layout.currentSweep, MIN_SWEEP) : 0
	const current = slicePalette(layout.currentLap, palette)
	const radius = 0.5 - STROKE / 2
	/** Where on the ring a share of the circle is, as left/top percentages of the box. */
	const at = (share: number): CSSProperties => {
		const angle = share * 2 * Math.PI
		return { left: `${50 + 100 * radius * Math.sin(angle)}%`, top: `${50 - 100 * radius * Math.cos(angle)}%` }
	}
	return (
		<div className="lb-fast-ring" role="img" aria-label={active ? `${Math.floor(elapsedHours)} of ${goalHours} hours fasted` : 'No fast running'} style={{ '--ring-stroke': `${STROKE * 100}%`, '--ring-inner': `${(1 - 2 * STROKE) * 100}%` } as CSSProperties}>
			<span className="lb-fast-ring__arc lb-fast-ring__track" />
			{active && layout.previousLap && <span className="lb-fast-ring__arc" style={{ background: conicGradient(slicePalette(layout.previousLap, palette), 1) }} />}
			{active && <span className="lb-fast-ring__cap lb-fast-ring__shadow" style={at(sweep)} />}
			{active && <span className="lb-fast-ring__arc" style={{ background: conicGradient(current, sweep) }} />}
			{active && <span className="lb-fast-ring__cap" style={{ ...at(0), background: current[0]!.color }} />}
			{active && <span className="lb-fast-ring__cap" style={{ ...at(sweep), background: colorAt(layout.currentLap.endHour, palette) }} />}
			{active && layout.goalSweep !== null && <span className="lb-fast-ring__tick" style={{ transform: `rotate(${layout.goalSweep * 360}deg)` }} />}
			<div className="lb-fast-ring__inside">{children}</div>
		</div>
	)
}
