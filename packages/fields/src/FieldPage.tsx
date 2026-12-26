import { useValue } from '@lifeboard/canvas'
import type { ExtensionPageProps } from '@lifeboard/node-kit'
import { nodeName } from '@lifeboard/practice'
import { Check, Plus, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { areaInWork, blankDraft, changePart, draftsByAge, dropPart, fieldDrafts, findPart, isMade, missingAt, movePart, newArea, newSkill, newTier, partsOf, STOPS, type AnyPart, type DraftArea, type FieldDraft, type Said, type Stop } from './draft'
import { areaColor, FieldMap } from './FieldMap'
import { From, PartLine, useAsker, Words, type Edits } from './parts'
import { plant, showOnBoard } from './plant'
import { Sources } from './Sources'
import '@lifeboard/practice/practice.css'
import './fields.css'

const APPROVE = ['', 'Approve areas', 'Approve tests', 'Approve and add']

/** What Claude is asked at each stop, when its part is still to write. */
const ASKS = [
	'',
	'Draft its areas and tiers from its sources.',
	'The areas and tiers are approved. Write the test of every tier.',
	'The tests are approved. Write the skills of the area being drafted, with their tests and drills.',
]

/** A new field: its sources, then a draft approved at three stops (docs/learning-plan.md, feature 30). */
export default function FieldPage({ path, onNavigate }: ExtensionPageProps) {
	const id = decodeURIComponent(path)
	const [blank, setBlank] = useState(blankDraft)
	const kept = useValue('lifeboard:field-draft', () => fieldDrafts.one(id), [id])
	const others = useValue('lifeboard:field-drafts', () => draftsByAge().filter((d) => d.id !== id), [id])
	const [planted, setPlanted] = useState<{ draftId: string; treeId: string; area: string } | null>(null)
	const draft = kept ?? blank
	const send = useAsker()

	const edit = (change: (d: FieldDraft) => FieldDraft) => {
		const next = change(fieldDrafts.one(draft.id) ?? draft)
		// Emptied before anything was made of it, it was never there.
		if (!next.name && !next.sources.length && !next.areas.length) {
			fieldDrafts.remove(next.id)
			setBlank(next)
			if (path) onNavigate('')
			return
		}
		fieldDrafts.put(next)
		if (next.id !== id) onNavigate(encodeURIComponent(next.id))
	}
	const ask = (what: string) => send?.(`About the new field "${draft.name.trim()}": ${what}`)
	const goTo = (stop: Stop) => edit((d) => ({ ...d, stop, reached: Math.max(d.reached, stop) as Stop }))

	if (planted && planted.draftId === id) {
		return (
			<Planted
				{...planted}
				left={kept?.areas.find((a) => !a.planted)?.name ?? ''}
				onNext={() => setPlanted(null)}
				onNew={() => {
					setPlanted(null)
					setBlank(blankDraft())
					onNavigate('')
				}}
			/>
		)
	}
	const grown = draft.areas.some((a) => a.planted)
	const stops = draft.stop === 0 ? null : draft.stop
	return (
		<div className="lb-prac lb-field">
			<header className="lb-field__head">
				<h1>{draft.name.trim() || 'New Field'}</h1>
				<span className="lb-prac-grow" />
				{others.length > 0 && (
					<select className="lb-prac-field" aria-label="Fields being drafted" value="" onChange={(e) => onNavigate(e.target.value === 'new' ? '' : encodeURIComponent(e.target.value))}>
						<option value="">Other drafts</option>
						{others.map((d) => (
							<option key={d.id} value={d.id}>
								{d.name || 'No name yet'}
							</option>
						))}
						{kept && <option value="new">Start another</option>}
					</select>
				)}
				{kept && (
					<button
						type="button"
						className="lb-btn lb-btn--ghost"
						onClick={() => {
							if (!window.confirm(grown ? 'Stop drafting this field? What is in the tree stays.' : `Delete the draft of ${draft.name || 'this field'}?`)) return
							fieldDrafts.remove(draft.id)
							setBlank(blankDraft())
							onNavigate('')
						}}
					>
						Delete the draft
					</button>
				)}
			</header>
			<ol className="lb-field-stops" aria-label="Stops">
				{STOPS.map((name, i) => {
					const open = i <= draft.reached && !(grown && i < 3)
					return (
						<li key={name}>
							<button type="button" disabled={!open} aria-current={i === draft.stop ? 'step' : undefined} onClick={() => goTo(i as Stop)}>
								<i>{i < draft.reached && i !== draft.stop ? <Check size={14} aria-hidden="true" /> : i + 1}</i>
								{grown && i === 3 ? 'Next area' : name}
							</button>
						</li>
					)
				})}
			</ol>
			<div className="lb-field__split">
				<div className="lb-field__lists">
					{stops === null ? (
						<>
							<div className="lb-field__scroll">
								<Sources draft={draft} onName={(name) => edit((d) => ({ ...d, name }))} onSources={(change) => edit((d) => ({ ...d, sources: change(d.sources) }))} />
							</div>
							<footer className="lb-field__foot">
								<span className="lb-prac-grow" />
								{draft.reached > 0 ? (
									<button type="button" className="lb-btn lb-btn--primary lb-prac-big" disabled={!draft.name.trim()} onClick={() => goTo(draft.reached)}>
										Back to the draft
									</button>
								) : (
									<>
										<button type="button" className={`lb-btn lb-prac-big${send ? '' : ' lb-btn--primary'}`} disabled={!draft.name.trim()} onClick={() => goTo(1)}>
											Write it yourself
										</button>
										{send && (
											<button
												type="button"
												className="lb-btn lb-btn--primary lb-btn--icon lb-prac-big"
												disabled={!draft.name.trim()}
												onClick={() => {
													goTo(1)
													ask(ASKS[1]!)
												}}
											>
												<Sparkles size={15} aria-hidden="true" /> Ask the agent to draft it
											</button>
										)}
									</>
								)}
							</footer>
						</>
					) : (
						<Drafting
							key={`${draft.id}${draft.stop}`}
							draft={draft}
							edit={edit}
							ask={send ? ask : null}
							onApprove={() => {
								if (draft.stop < 3) return goTo((draft.stop + 1) as Stop)
								const done = plant(draft)
								if (done) setPlanted({ draftId: draft.id, treeId: done.treeId, area: done.area.name })
							}}
						/>
					)}
				</div>
				<aside className="lb-field__map">
					<FieldMap draft={draft} />
					{partsOf(draft.areas).some(isMade) && (
						<p className="lb-prac-dim">
							<svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
								<polygon points="7,0 3.5,6 -3.5,6 -7,0 -3.5,-6 3.5,-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2.5" />
							</svg>
							Added by the agent, from no source
						</p>
					)}
				</aside>
			</div>
		</div>
	)
}

/** One of the three stops: what is there to approve, and the line under it. */
function Drafting({ draft, edit, ask, onApprove }: { draft: FieldDraft; edit: (change: (d: FieldDraft) => FieldDraft) => void; ask: ((what: string) => void) | null; onApprove: () => void }) {
	const [gone, setGone] = useState<{ name: string; areas: DraftArea[] } | null>(null)
	const [fresh, setFresh] = useState('')
	const [wish, setWish] = useState('')
	const list = useRef<HTMLDivElement>(null)
	const areas = (change: (areas: DraftArea[]) => DraftArea[]) => {
		setGone(null)
		edit((d) => ({ ...d, areas: change(d.areas) }))
	}
	const edits: Edits = {
		change: (id, patch) => areas((all) => changePart(all, id, (p) => ({ ...p, ...patch }) as AnyPart)),
		move: (id, by) => areas((all) => movePart(all, id, by)),
		remove: (id) => {
			setGone({ name: findPart(draft, id)?.name || 'That', areas: draft.areas })
			edit((d) => ({ ...d, areas: dropPart(d.areas, id) }))
		},
	}
	const add = (part: AnyPart, change: (areas: DraftArea[]) => DraftArea[]) => {
		areas(change)
		setFresh(part.id)
	}
	const addTier = (area: DraftArea) => {
		const tier = newTier('New Tier')
		add(tier, (all) => changePart(all, area.id, (a) => ({ ...(a as DraftArea), tiers: [...(a as DraftArea).tiers, tier] })))
	}
	const work = areaInWork(draft)
	const missing = missingAt(draft)
	const notes = partsOf(draft.areas).reduce((n, p) => n + p.notes.length, 0)
	const unwritten = draft.stop === 1 ? !draft.areas.length : draft.stop === 2 ? !draft.areas.some((a) => a.tiers.some((t) => t.test.text)) : !work?.tiers.some((t) => t.skills.length)
	return (
		<>
			<div className="lb-field__scroll" ref={list}>
				{gone && (
					<p className="lb-field-gone" role="status">
						{gone.name} deleted.
						<button
							type="button"
							className="lb-prac-link"
							onClick={() => {
								edit((d) => ({ ...d, areas: gone.areas }))
								setGone(null)
							}}
						>
							Put it back
						</button>
					</p>
				)}
				{unwritten && ask && (
					<button type="button" className="lb-btn lb-btn--icon lb-field__draft" onClick={() => ask(ASKS[draft.stop]!)}>
						<Sparkles size={14} aria-hidden="true" /> {draft.stop === 1 ? 'Ask the agent to draft them' : draft.stop === 2 ? 'Ask the agent for the tests' : 'Ask the agent for the skills'}
					</button>
				)}
				{draft.stop === 1 && (
					<>
						<ol className="lb-field-areas">
							{draft.areas.map((area, i) => (
								<li key={area.id} style={{ '--area': areaColor(i) } as React.CSSProperties}>
									<div className="lb-field-area">
										<PartLine part={area} what="Area" edits={edits} fresh={fresh === area.id} />
									</div>
									<ol>
										{area.tiers.map((tier, k) => (
											<li key={tier.id}>
												<PartLine part={tier} what="Tier" edits={edits} fresh={fresh === tier.id} number={k + 1} />
											</li>
										))}
									</ol>
									<AddOne onClick={() => addTier(area)}>Add a tier</AddOne>
								</li>
							))}
						</ol>
						<AddOne
							onClick={() => {
								const area = newArea('New Area')
								add(area, (all) => [...all, area])
							}}
						>
							Add an area
						</AddOne>
					</>
				)}
				{draft.stop === 2 && (
					<>
						<p className="lb-prac-dim">A tier ends with three of its skills, picked at random and done cold. Its test says what clean means here.</p>
						{draft.areas.map((area, i) => (
							<section key={area.id} className="lb-field-tests" style={{ '--area': areaColor(i) } as React.CSSProperties}>
								<h2>{area.name}</h2>
								{area.tiers.map((tier) => (
									<div key={tier.id}>
										<PartLine part={tier} what="Tier" edits={edits} from={{ by: 'you', from: '' }} />
										<Words label={`Test of ${tier.name}`} placeholder="Test" value={tier.test} onChange={(test) => edits.change(tier.id, { test })} />
									</div>
								))}
							</section>
						))}
					</>
				)}
				{draft.stop === 3 && work && (
					<>
						<label className="lb-field-which">
							{draft.areas.some((a) => a.planted) ? 'Area to add next' : 'Area to finish first'}
							<select value={work.id} onChange={(e) => edit((d) => ({ ...d, area: e.target.value }))}>
								{draft.areas
									.filter((a) => !a.planted)
									.map((a) => (
										<option key={a.id} value={a.id}>
											{a.name}
										</option>
									))}
							</select>
						</label>
						{work.tiers.map((tier, k) => (
							<section key={tier.id} className="lb-field-tests" style={{ '--area': areaColor(draft.areas.indexOf(work)) } as React.CSSProperties}>
								<h2>
									{k + 1}. {tier.name}
								</h2>
								<p className="lb-prac-dim">
									{tier.test.text || 'No test written'} {tier.test.text && <From {...tier.test} />}
								</p>
								{tier.skills.map((skill) => (
									<div key={skill.id}>
										<PartLine part={skill} what="Skill" edits={edits} fresh={fresh === skill.id} />
										<div className="lb-field-skill">
											<Words label={`Test of ${skill.name}`} placeholder="Test" value={skill.test} onChange={(test: Said) => edits.change(skill.id, { test })} />
											<Words label={`Drill for ${skill.name}`} placeholder="Drill, a step on each line" value={skill.drill} onChange={(drill: Said) => edits.change(skill.id, { drill })} />
											<label>
												<span>Comes after</span>
												<select value={skill.after} onChange={(e) => edits.change(skill.id, { after: e.target.value })}>
													<option value="">{k ? `${work.tiers[k - 1]!.name}, the tier before` : 'Nothing'}</option>
													{work.tiers
														.slice(0, k + 1)
														.flatMap((t) => t.skills)
														.filter((s) => s.id !== skill.id && !comesAfter(work, s.id, skill.id))
														.map((s) => (
															<option key={s.id} value={s.id}>
																{s.name}
															</option>
														))}
												</select>
											</label>
											<label className="lb-prac-switch">
												<input type="checkbox" checked={skill.theory} onChange={(e) => edits.change(skill.id, { theory: e.target.checked })} />
												Something to know, not to do
											</label>
										</div>
									</div>
								))}
								<AddOne
									onClick={() => {
										const skill = newSkill('New Skill')
										add(skill, (all) => changePart(all, tier.id, (t) => ({ ...t, skills: [...tier.skills, skill] }) as AnyPart))
									}}
								>
									Add a skill
								</AddOne>
							</section>
						))}
					</>
				)}
			</div>
			<footer className="lb-field__foot">
				{ask && (
					<form
						className="lb-field-say"
						onSubmit={(e) => {
							e.preventDefault()
							const said = wish.trim()
							if (!said && !notes) return
							ask(`${said || 'Go through my comments on it.'}${said && notes ? ' Go through my comments on it too.' : ''}`)
							setWish('')
						}}
					>
						<input aria-label="Ask the agent for changes" placeholder={notes ? `Ask for changes, with your ${notes === 1 ? 'comment' : `${notes} comments`}` : 'Ask for changes'} value={wish} onChange={(e) => setWish(e.target.value)} />
						<button type="submit" className="lb-btn" disabled={!wish.trim() && !notes}>
							Ask
						</button>
					</form>
				)}
				{!ask && <span className="lb-prac-dim lb-prac-grow">{missing}</span>}
				<button type="button" className="lb-btn lb-btn--primary lb-prac-big" disabled={!!missing} title={missing || undefined} onClick={onApprove}>
					{APPROVE[draft.stop]}
				</button>
			</footer>
		</>
	)
}

/** Whether a skill waits for another, however far back. */
function comesAfter(area: DraftArea, id: string, on: string): boolean {
	const skills = new Map(area.tiers.flatMap((t) => t.skills.map((s) => [s.id, s] as const)))
	const seen = new Set<string>()
	for (let at = skills.get(id)?.after; at && !seen.has(at); at = skills.get(at)?.after) {
		if (at === on) return true
		seen.add(at)
	}
	return false
}

const AddOne = ({ onClick, children }: { onClick: () => void; children: string }) => (
	<button type="button" className="lb-field-add" onClick={onClick}>
		<Plus size={15} aria-hidden="true" /> {children}
	</button>
)

function Planted({ treeId, area, left, onNext, onNew }: { treeId: string; area: string; left: string; onNext: () => void; onNew: () => void }) {
	const name = useValue('lifeboard:field-planted', () => nodeName(`${treeId}/root`), [treeId])
	return (
		<div className="lb-prac lb-field lb-field-done">
			<h1>{left ? `${area} is in the tree` : `${name} is whole`}</h1>
			<p>
				{area} is ready to practise. {left ? 'The other areas are in the tree with their tiers and tests, and get their skills one area at a time.' : 'Every area has its skills now.'}
			</p>
			<div className="lb-prac-actions">
				<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={() => void showOnBoard(treeId)}>
					Show it on a new board
				</button>
				<a className="lb-btn lb-prac-big" href="#/practice">
					Practise
				</a>
				<button type="button" className="lb-btn lb-prac-big" onClick={left ? onNext : onNew}>
					{left ? 'Draft the next area' : 'Start another field'}
				</button>
			</div>
		</div>
	)
}
