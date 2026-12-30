import { useValue } from '@lifeboard/canvas'
import { closeWindow } from '@lifeboard/node-kit'
import { Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { clock } from './days'
import { EntryFields } from './EntryForm'
import { keepDraft, problemWith } from './entryDraft'
import { free, FREE_WINDOW, freeRep, fresh, minutesIn, secondsIn } from './free'
import { Choice, SkillPicker } from './parts'
import { nodeName, skillInfo } from './skills'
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
	const counts = [...new Set([...now.draft.items.map((i) => i.nodeId).filter((id) => skillInfo(id)?.type === 'physical'), ...(now.skill ? [now.skill] : [])])]
	const last = now.draft.items.at(-1)
	const going = now.open && last?.nodeId === now.skill ? last.count : undefined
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
			<p className="lb-prac-dim">Add the skills you used, now or when you stop. They count as practised, so their fading starts over. Grade one or count its reps if you want it to earn XP. If it fits no skill, a note is enough.</p>
			<section className="lb-prac-now" aria-label="Count reps">
				{counts.length > 1 ? <Choice label="Which skill" value={now.skill} options={counts.map((id) => [id, nodeName(id)] as const)} onChange={(skill) => free.set({ ...now, skill, open: false })} /> : now.skill && <h4>{nodeName(now.skill)}</h4>}
				<SkillPicker label={counts.length ? 'Count another skill' : 'Count the reps of a skill'} skip={counts} onPick={(skill) => skillInfo(skill)?.type === 'physical' && free.set({ ...now, skill, open: false })} />
				{now.skill && (
					<>
						<div className="lb-prac-pads">
							<button type="button" onClick={() => freeRep(false)}>
								Missed
							</button>
							<button type="button" className="good" onClick={() => freeRep(true)}>
								Landed
							</button>
						</div>
						<div className="lb-prac-actions">
							<span className="lb-prac-dim" aria-live="polite">
								{going ? `${going.did} of ${going.did + going.missed} landed in this set` : 'The next rep starts a set'}
							</span>
							{going && (
								<button type="button" className="lb-btn" onClick={() => free.set({ ...now, open: false })}>
									Close the set
								</button>
							)}
						</div>
					</>
				)}
			</section>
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
