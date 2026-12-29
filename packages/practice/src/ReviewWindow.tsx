import { useValue } from '@lifeboard/canvas'
import { closeWindow, type ExtensionWindowProps } from '@lifeboard/node-kit'
import type { OnBoard } from '@lifeboard/skill-tree'
import { Replace } from 'lucide-react'
import { useState } from 'react'
import { sayAgo } from './days'
import { Choice, FieldSelect, IconButton, Remove, SkillMark } from './parts'
import { leftLongest, planReview, type ReviewKind } from './plan'
import { boardOf, REVIEW_WINDOW, startSession } from './session'
import { awayFrom, nodeName, skillInfo, skillLabel, skillsInView } from './skills'
import './practice.css'

/** How many skills fit in so many minutes. */
const LENGTHS = { 10: 3, 20: 6, 40: 12 } as const
type ReviewLength = keyof typeof LENGTHS
const KINDS: readonly (readonly [ReviewKind, string])[] = [
	['physical', 'Physical'],
	['theory', 'Theory'],
	['both', 'Both'],
]

/** What to go over again, left longest first: one set of each skill, and what you know said from memory. It opens when you ask for it. */
export default function ReviewWindow({ params }: ExtensionWindowProps) {
	const board = boardOf(params)
	return <Review key={board?.roots ?? ''} {...(board ? { board } : {})} />
}

function Review({ board }: { board?: OnBoard }) {
	const [roots, setRoots] = useState(board?.roots ?? '')
	const [minutes, setMinutes] = useState<ReviewLength>(20)
	const [kind, setKind] = useState<ReviewKind>('both')
	const [ids, setIds] = useState(() => leftLongest(skillsInView(roots), 'both').slice(0, LENGTHS[20]))
	/** Swapped or taken out: not offered again while this window is open. */
	const [out, setOut] = useState<readonly string[]>([])

	const pick = (length: ReviewLength, of: ReviewKind, from = roots) => {
		setRoots(from)
		setMinutes(length)
		setKind(of)
		setOut([])
		setIds(leftLongest(skillsInView(from), of).slice(0, LENGTHS[length]))
	}
	const next = leftLongest(skillsInView(roots), kind).find((id) => !ids.includes(id) && !out.includes(id))
	const none = !leftLongest(skillsInView(roots), 'both').length

	return (
		<div className="lb-prac lb-prac-plan">
			<aside>
				<FieldSelect {...(board ? { board } : {})} roots={roots} onChange={(from) => pick(minutes, kind, from)} />
				<span className="lb-prac-label">Length</span>
				{([10, 20, 40] as const).map((n) => (
					<button key={n} type="button" aria-pressed={n === minutes} onClick={() => pick(n, kind)}>
						{n} minutes
					</button>
				))}
				<span className="lb-prac-label">Skills</span>
				<Choice label="Kind of skill" value={kind} options={KINDS} onChange={(of) => pick(minutes, of)} />
			</aside>
			<div className="lb-prac-plan__main">
				<div className="lb-prac-title">
					<h3>{ids.length ? 'Left longest first' : 'Nothing picked'}</h3>
					{ids.length > 0 && <span className="lb-prac-dim">About {Math.max(1, Math.round(minutes / ids.length))} min each</span>}
				</div>
				{!ids.length && <p className="lb-prac-empty">{none ? 'Skills come here from Bronze on, or once they are known.' : 'No skills of this kind are left to pick.'}</p>}
				<ol className="lb-prac-steps">
					{ids.map((id) => (
						<li key={id}>
							<SkillMark nodeId={id} size={30} />
							<div>
								<b>{nodeName(id)}</b>
								<LastTime nodeId={id} />
							</div>
							<span className="lb-prac-steps__move">
								{next && (
									<IconButton
										label={`Swap ${nodeName(id)} for another skill`}
										onClick={() => {
											setOut([...out, id])
											setIds(ids.map((x) => (x === id ? next : x)))
										}}
									>
										<Replace size={15} aria-hidden="true" />
									</IconButton>
								)}
								<Remove
									label={`Leave ${nodeName(id)} out`}
									onClick={() => {
										setOut([...out, id])
										setIds(ids.filter((x) => x !== id))
									}}
								/>
							</span>
						</li>
					))}
				</ol>
				<footer className="lb-prac-foot">
					{next && (
						<button type="button" className="lb-btn" onClick={() => setIds([...ids, next])}>
							Add another
						</button>
					)}
					<span className="lb-prac-grow" />
					<button
						type="button"
						className="lb-btn lb-btn--primary lb-prac-big"
						disabled={!ids.length}
						onClick={() => {
							startSession(planReview(ids, minutes), 'Review')
							closeWindow(REVIEW_WINDOW)
						}}
					>
						Start
					</button>
				</footer>
			</div>
		</div>
	)
}

function LastTime({ nodeId }: { nodeId: string }) {
	const said = useValue(
		'lifeboard:practice-last-time',
		() => {
			const away = awayFrom(nodeId)
			return [skillInfo(nodeId)?.type === 'theory' ? 'Theory' : skillLabel(nodeId), away === null ? '' : sayAgo(away)].filter(Boolean).join(', ')
		},
		[nodeId]
	)
	return <span>{said}</span>
}
