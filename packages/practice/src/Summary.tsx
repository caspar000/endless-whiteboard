import { useValue } from '@lifeboard/canvas'
import { RANKS } from '@lifeboard/skill-tree'
import { suggest, type Suggestion } from './assess'
import { Gem } from './Gem'
import { AreaBar, Choice, SkillRow, Some } from './parts'
import { GRADE_NAMES, rankOf } from './rules'
import { areasIn, gains, gradesOf, leaveSession, moveDown, opened, setNote, setsOf, type Session } from './session'
import { nodeName, rankedIn } from './skills'
import { settings } from './store'

/** What came of a session: the XP and ranks, the areas it was in, and for an assessment what it suggests. */
export function Summary({ session }: { session: Session }) {
	const { won, areas, now, rules } = useValue('lifeboard:practice-summary', () => ({ won: gains(session), areas: areasIn(session), now: opened(session), rules: settings().rules }), [session])
	const recalled = session.done.filter((d) => d.item.kind === 'recall').map((d) => d.item)
	const lifted = session.done.reduce((sum, { item }) => sum + (item.warmup || item.count?.unit !== 'reps' ? 0 : Math.max(0, item.values?.weight ?? 0) * item.count.did), 0)
	const used = [...new Set(session.done.flatMap((d) => d.item.uses ?? []))].filter((id) => !won.some((g) => g.nodeId === id))
	const minutes = Math.round(session.spent.reduce((a, b) => a + b, 0) / 60)
	const nothing = !session.done.length && !session.note.trim()
	return (
		<div className="lb-prac lb-prac-end">
			<h3>{nothing ? 'Nothing to log' : `${minutes || 'Under a'} ${minutes > 1 ? 'minutes' : 'minute'} practised`}</h3>
			{nothing && <p className="lb-prac-dim">No set was graded.</p>}
			{session.check?.area ? <Assessed session={session} /> : session.check && <Checked session={session} />}
			{!session.check && won.length > 0 && (
				<ul className="lb-prac-won">
					{won.map((g) => {
						const [was, is] = [rankOf(g.from, rules), rankOf(g.to, rules)]
						return (
							<li key={g.nodeId}>
								<SkillRow nodeId={g.nodeId} note={is > was ? `${RANKS[was]} to ${RANKS[is]}` : RANKS[is]}>
									<b>+{Math.round(g.to) - Math.round(g.from)} XP</b>
								</SkillRow>
							</li>
						)
					})}
				</ul>
			)}
			{lifted > 0 && <p className="lb-prac-dim">{Math.round(lifted).toLocaleString()} kg lifted in all</p>}
			{recalled.map((item) => (
				<SkillRow key={item.nodeId} nodeId={item.nodeId} note={item.how === 'fine' ? 'Known' : 'Not all of it'} />
			))}
			{used.length > 0 && <p className="lb-prac-dim">Also practised: {used.map(nodeName).join(', ')}</p>}
			{now.length > 0 && <h4>Now in reach</h4>}
			<Some ids={now} />
			{!session.check && areas.map(({ area, before }) => <AreaBar key={area} name={nodeName(area)} nodeIds={rankedIn(area)} before={before} />)}
			<label className="lb-prac-form">
				Note
				<textarea rows={3} value={session.note} onChange={(e) => setNote(e.target.value)} />
			</label>
			<footer className="lb-prac-foot">
				<a className="lb-btn lb-btn--ghost" href="#/practice/log" onClick={leaveSession}>
					Open the log
				</a>
				<span className="lb-prac-grow" />
				<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={leaveSession}>
					Done
				</button>
			</footer>
		</div>
	)
}

/** What a check-up did to how fast each skill fades. */
function Checked({ session }: { session: Session }) {
	const said = useValue(
		'lifeboard:practice-checked',
		() =>
			gains(session).map(({ nodeId }) => {
				const held = setsOf(session, nodeId).at(-1)?.held
				return { nodeId, note: held ? 'Still holds, so it fades slower' : held === false ? 'It slipped, so it fades faster' : 'Practised too lately to tell' }
			}),
		[session]
	)
	return said.map(({ nodeId, note }) => <SkillRow key={nodeId} nodeId={nodeId} note={note} />)
}

/** An assessment's suggestions. Nothing moves until you say so, skill by skill. */
function Assessed({ session }: { session: Session }) {
	const { skills, baseline } = session.check!
	const recovery = useValue('lifeboard:practice-recovery', () => settings().rules.recovery, [])
	if (baseline === null) return <p>The assessment stopped before it found the rank you still hold, so it suggests nothing.</p>
	const all = suggest(skills, gradesOf(session), baseline)
	const down = all.filter((s) => s.to !== null)
	return (
		<>
			<p>
				You still hold {RANKS[baseline]} here.{' '}
				{down.length ? `Skills you move down earn ${recovery} times the XP until they are back. Nothing moves unless you say so.` : 'Nothing needs to move.'}
			</p>
			<table className="lb-prac-assessed">
				<thead>
					<tr>
						<th>Skill</th>
						<th>Rank</th>
						<th>Today</th>
						<th>Suggestion</th>
					</tr>
				</thead>
				<tbody>
					{all.map((s) => (
						<SuggestionRow key={s.nodeId} suggestion={s} moved={s.nodeId in session.moves} />
					))}
				</tbody>
			</table>
			{down.length > 1 && (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn" onClick={() => down.forEach((s) => moveDown(s.nodeId, s.to))}>
						Accept all {down.length}
					</button>
				</div>
			)}
		</>
	)
}

function SuggestionRow({ suggestion: { nodeId, rank, grade, to }, moved }: { suggestion: Suggestion; moved: boolean }) {
	const shows = moved && to !== null ? to : rank
	return (
		<tr>
			<td>{nodeName(nodeId)}</td>
			<td>
				<span className="lb-prac-rank">
					<Gem rank={shows} size={20} /> {RANKS[shows]}
				</span>
			</td>
			<td>{grade ? GRADE_NAMES[grade] : 'Not tested'}</td>
			<td>
				{to === null ? (
					<span className="lb-prac-dim">Stays</span>
				) : (
					<Choice
						label={nodeName(nodeId)}
						value={moved ? 'down' : 'keep'}
						options={[
							['keep', `Keep ${RANKS[rank]}`],
							['down', `Go to ${RANKS[to]}`],
						]}
						onChange={(pick) => moveDown(nodeId, pick === 'down' ? to : null)}
					/>
				)}
			</td>
		</tr>
	)
}
