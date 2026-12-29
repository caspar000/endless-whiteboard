import { useValue } from '@lifeboard/canvas'
import { closeWindow } from '@lifeboard/node-kit'
import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { clock } from './days'
import { EntryFields } from './EntryForm'
import { keepDraft, problemWith } from './entryDraft'
import { free, FREE_WINDOW, fresh, minutesIn, secondsIn } from './free'
import './practice.css'

function FreeClock() {
	const now = useValue('lifeboard:practice-free-now', () => free.get(), [])
	const [, tick] = useState(0)
	useEffect(() => {
		const timer = setInterval(() => tick((n) => n + 1), 500)
		return () => clearInterval(timer)
	}, [])
	return <>{now ? clock(secondsIn(now)) : ''}</>
}

export const FreeBar = () => (
	<time className="lb-prac-dim">
		<FreeClock />
	</time>
)

/** Practice without a plan: play, and say afterwards what it was, if anything on the tree. */
export default function FreeWindow() {
	const now = useValue('lifeboard:practice-free-now', () => free.get(), [])
	const [problem, setProblem] = useState('')
	useEffect(() => {
		if (!free.get()) free.set(fresh())
	}, [])
	if (!now) return null
	const paused = now.since === null
	return (
		<div className="lb-prac lb-prac-free">
			<p className="lb-prac-run__clock" role="timer">
				<FreeClock />
			</p>
			<div className="lb-prac-actions">
				<button type="button" className="lb-btn lb-btn--icon" onClick={() => free.set(paused ? { ...now, since: Date.now() } : { ...now, spent: secondsIn(now), since: null })}>
					{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />} {paused ? 'Go on' : 'Pause'}
				</button>
			</div>
			<p className="lb-prac-dim">Add the skills you used, now or when you stop. They count as practised, so their fading starts over. Grade one if you want it to earn XP. If it fits no skill, a note is enough.</p>
			<EntryFields
				draft={now.draft}
				withTime={false}
				onChange={(draft) => {
					free.set({ ...now, draft })
					setProblem('')
				}}
			/>
			{problem && (
				<p className="lb-prac-problem" role="alert">
					{problem}
				</p>
			)}
			<div className="lb-prac-actions">
				<button
					type="button"
					className="lb-btn lb-btn--primary lb-prac-big"
					onClick={() => {
						const draft = { ...now.draft, minutes: String(minutesIn(now)) }
						const wrong = problemWith(draft)
						if (wrong) return setProblem(wrong)
						keepDraft(draft)
						free.set(null)
						closeWindow(FREE_WINDOW)
					}}
				>
					Stop and log
				</button>
			</div>
		</div>
	)
}
