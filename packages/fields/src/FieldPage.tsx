import { useValue } from '@lifeboard/canvas'
import { Select, type ExtensionPageProps } from '@lifeboard/node-kit'
import { nodeName } from '@lifeboard/practice'
import { Check, Plus, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { areaInWork, blankDraft, byStep, changePart, draftsByAge, dropPart, fieldDrafts, findPart, isMade, missingAt, movePart, newArea, newSkill, partsOf, STEPS, STOPS, type AnyPart, type DraftArea, type FieldDraft, type Said, type Stop } from './draft'
import { areaColor, FieldMap } from './FieldMap'
import { PartLine, useAsker, Words, type Edits } from './parts'
import { plant, showOnBoard } from './plant'
import { Sources } from './Sources'
import '@lifeboard/practice/practice.css'
import './fields.css'

const APPROVE = ['', 'Approve areas', 'Approve and add']

/** What Claude is asked at each stop, when its part is still to write. */
const ASKS = [
	'',
	'Draft its areas from its sources, by the guide to making a skill tree.',
	'The areas are approved. Write the skills of the area being drafted, by the guide, from the first step to the last.',
]

/** A new field: its sources, then a draft approved in stops: the areas, and the skills of one area after another. */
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
					<Select className="lb-prac-field" aria-label="Fields being drafted" value="" onChange={(value) => onNavigate(value === 'new' ? '' : encodeURIComponent(value))}>
						<option value="">Other drafts</option>
						{others.map((d) => (
							<option key={d.id} value={d.id}>
								{d.name || 'No name yet'}
							</option>
						))}
						{kept && <option value="new">Start another</option>}
					</Select>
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
					const open = i <= draft.reached && !(grown && i < 2)
					return (
						<li key={name}>
							<button type="button" disabled={!open} aria-current={i === draft.stop ? 'step' : undefined} onClick={() => goTo(i as Stop)}>
								<i>{i < draft.reached && i !== draft.stop ? <Check size={14} aria-hidden="true" /> : i + 1}</i>
								{grown && i === 2 ? 'Next area' : name}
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
								if (draft.stop < 2) return goTo((draft.stop + 1) as Stop)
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

/** The areas, or the skills of one: what is there to approve, and the line under it. */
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
	const work = areaInWork(draft)
	const missing = missingAt(draft)
	const notes = partsOf(draft.areas).reduce((n, p) => n + p.notes.length, 0)
	const unwritten = draft.stop === 1 ? !draft.areas.length : !work?.skills.length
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
						<Sparkles size={14} aria-hidden="true" /> {draft.stop === 1 ? 'Ask the agent to draft them' : 'Ask the agent for the skills'}
					</button>
				)}
				{draft.stop === 1 && (
					<>
						<p className="lb-prac-dim">An area is one part of the ability, one you could be strong in while another is weak. Each has a rank of its own, from Novice to Master.</p>
						<ol className="lb-field-areas">
							{draft.areas.map((area, i) => (
								<li key={area.id} style={{ '--area': areaColor(i) } as React.CSSProperties}>
									<div className="lb-field-area">
										<PartLine part={area} what="Area" edits={edits} fresh={fresh === area.id} />
									</div>
									<Words label={`What ${area.name} holds`} placeholder="What it holds, and what belongs to another area" value={yours(area.about)} onChange={({ text }) => edits.change(area.id, { about: text })} />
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
				{draft.stop === 2 && work && (
					<>
						<label className="lb-field-which">
							{draft.areas.some((a) => a.planted) ? 'Area to add next' : 'Area to finish first'}
							<Select value={work.id} onChange={(value) => edit((d) => ({ ...d, area: value }))}>
								{draft.areas
									.filter((a) => !a.planted)
									.map((a) => (
										<option key={a.id} value={a.id}>
											{a.name}
										</option>
									))}
							</Select>
						</label>
						<p className="lb-prac-dim">Each skill is something you get better at with practice, from Iron to Diamond. Drills and tests are what you do for a skill, not skills.</p>
						{STEPS.map((step, k) => (
							<section key={step.name} className="lb-field-tests" style={{ '--area': areaColor(draft.areas.indexOf(work)) } as React.CSSProperties}>
								<h2>{step.name}</h2>
								<p className="lb-prac-dim">{step.about}</p>
								{work.skills
									.filter((s) => s.step === k)
									.map((skill) => (
										<div key={skill.id}>
											<PartLine part={skill} what="Skill" edits={edits} fresh={fresh === skill.id} />
											<div className="lb-field-skill">
												<Words label={`What ${skill.name} is`} placeholder="What it is" value={yours(skill.about)} onChange={({ text }) => edits.change(skill.id, { about: text })} />
												<Words label={`Test of ${skill.name}`} placeholder="What one set asks for" value={skill.test} onChange={(test: Said) => edits.change(skill.id, { test })} />
												<Words label={`Drill for ${skill.name}`} placeholder="Drill, a step on each line" value={skill.drill} onChange={(drill: Said) => edits.change(skill.id, { drill })} />
												<label>
													<span>Comes after</span>
													<Select value={skill.after} onChange={(value) => edits.change(skill.id, { after: value })}>
														<option value="">Nothing, it is open from the start</option>
														{work.skills
															.filter((s) => s.step <= k && s.id !== skill.id && !comesAfter(work, s.id, skill.id))
															.map((s) => (
																<option key={s.id} value={s.id}>
																	{s.name}
																</option>
															))}
													</Select>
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
										const skill = newSkill('New Skill', { step: k })
										add(skill, (all) => changePart(all, work.id, (a) => ({ ...(a as DraftArea), skills: byStep([...(a as DraftArea).skills, skill]) })))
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

/** Words shown without who wrote them, which the line above says. */
const yours = (text: string): Said => ({ text, by: 'you', from: '' })

/** Whether a skill waits for another, however far back. */
function comesAfter(area: DraftArea, id: string, on: string): boolean {
	const skills = new Map(area.skills.map((s) => [s.id, s]))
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
				{area} is ready to practise. {left ? 'The other areas are in the tree, and get their skills one area at a time.' : 'Every area has its skills now.'}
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
