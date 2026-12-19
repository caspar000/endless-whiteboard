import { useValue } from '@lifeboard/canvas'
import { ChevronDown, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { JOURNAL_SETTINGS_HASH } from './extension'
import { cycleLabel, cycleOf, weekNumber, type DailySetup, type Day } from './model'
import { dailyWeeks, updateWeek } from './store'

/** A week's cycle, picked by hand. */
export function CyclePicker({ setup, week }: { setup: DailySetup; week: Day }) {
	const plan = useValue('lifeboard:daily-cycle-plan', () => dailyWeeks.get()[week], [week])
	const cycle = cycleOf(setup, plan)
	const [open, setOpen] = useState(false)
	const root = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
		window.addEventListener('pointerdown', onDown, true)
		window.addEventListener('keydown', onKey)
		return () => {
			window.removeEventListener('pointerdown', onDown, true)
			window.removeEventListener('keydown', onKey)
		}
	}, [open])
	const pick = (cycleId: string) => {
		updateWeek(week, (w) => ({ ...w, cycleId }))
		setOpen(false)
	}
	return (
		<div className="lb-nb__cycle" ref={root}>
			<button type="button" className="lb-daily-btn" aria-expanded={open} aria-label={`Week ${weekNumber(week)}, ${cycleLabel(setup, cycle)}. Change the week's cycle`} onClick={() => setOpen(!open)}>
				<span>{cycle ? cycleLabel(setup, cycle) : 'Set the cycle'}</span>
				<ChevronDown size={14} aria-hidden="true" />
			</button>
			{open && (
				<div className="lb-daily-pop" role="dialog" aria-label="Week cycle">
					<p className="lb-daily-faint">Pick this week’s cycle by hand. Its days take its areas in turn.</p>
					{setup.cycles.map((c) => (
						<button key={c.id} type="button" className="lb-daily-pop__item" aria-pressed={plan?.cycleId === c.id} onClick={() => pick(c.id)}>
							{cycleLabel(setup, c)}
						</button>
					))}
					<button type="button" className="lb-daily-pop__item" aria-pressed={!plan?.cycleId} onClick={() => pick('')}>
						No cycle this week
					</button>
					{!setup.cycles.length && <p className="lb-daily-faint">No cycles yet.</p>}
					<a className="lb-daily-pop__item lb-daily-pop__link" href={JOURNAL_SETTINGS_HASH}>
						<Settings2 size={14} aria-hidden="true" /> Edit areas and cycles
					</a>
				</div>
			)}
		</div>
	)
}
