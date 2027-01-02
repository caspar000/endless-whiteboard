import { useValue } from '@lifeboard/canvas'
import { Select } from '@lifeboard/node-kit'
import { AREA_RANKS, Choice, daysBetween, howFar, IconButton, nodeName, openSkill, Remove, SkillMark, SkillPicker, today } from '@lifeboard/practice'
import { RANKS } from '@lifeboard/skill-tree'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { Bell, Columns, History, type Moment } from './charts'
import { CHARACTER_EXTENSION_ID, openResult } from './ids'
import { sayValue, type Measure } from './measures'
import { FRESH_DAYS, LETTERS, oneRepMax, sayShare, zOfPoints } from './model'
import { Bar, StarButton, Title } from './parts'
import { Needs } from './ResultForm'
import { resultsOf, standing, type Scored, type Standing } from './standing'
import { attribute, editAttribute, measure, measures, settings, type Attribute } from './store'
import { daySaid, nameOf, sayAmong, sayLetter, sayResult } from './words'

/** One attribute: where you stand, what that comes from, and the results behind it. */
export function AttributePage({ id }: { id: string }) {
	const { a, stands, targets } = useValue('lifeboard:character-attribute', () => ({ a: attribute(id)!, stands: standing(id), targets: settings().targets }), [id])
	const [chosen, setChosen] = useState('')
	const best = [...stands.parts].sort((x, y) => (y.standing.points ?? -1) - (x.standing.points ?? -1))[0]
	const part = stands.parts.find((p) => p.id === chosen) ?? best
	return (
		<div className="lb-char-attribute">
			<Title name={a.name} points={stands.points} estimate={stands.estimate}>
				<StarButton id={a.id} name={a.name} on={a.star} />
			</Title>
			{a.about && <p className="lb-prac-dim">{a.about}</p>}
			<Needs needs={stands.needs} />
			{stands.parts.length > 0 && (
				<section aria-label="Made Of">
					<h3>Made Of</h3>
					<ul className="lb-char-rows">
						{stands.parts.map((p) => (
							<li key={p.id} className="lb-char-row">
								<button type="button" className="lb-char-row__open" aria-pressed={p.id === part?.id} onClick={() => setChosen(p.id)}>
									<span>{p.name}</span>
									<Bar points={p.standing.points} />
									<span className="lb-char-num">{p.standing.points === null ? '' : Math.floor(p.standing.points)}</span>
									<b>{sayLetter(p.standing.points)}</b>
								</button>
							</li>
						))}
					</ul>
				</section>
			)}
			<section aria-label="Where you stand">
				{part && <h3>{part.name}</h3>}
				<Where key={part?.id} stands={part?.standing ?? stands} attribute={a} />
			</section>
			{targets && <Target attribute={a} />}
			<Feeds attribute={a} stands={stands} />
			<Results attribute={a} />
		</div>
	)
}

/** The chart for one score: the bell curve of a result, or the ranks of a tree. */
function Where({ stands, attribute: a }: { stands: Standing; attribute: Attribute }) {
	const { points, best, also, links } = stands
	const { bestEver, born } = useValue('lifeboard:character-how', settings, [])
	const used = links.filter((l) => l.points !== null)
	const far = useValue('lifeboard:character-far', () => howFar(...used.map((l) => l.node)), [used.map((l) => l.node).join('\n')])
	if (points === null) return <p className="lb-prac-empty">{stands.needs.length ? 'Its results count once the page knows what it asks for above.' : `Nothing counts here yet. ${a.measures.length || a.parts.length ? 'Add a result, or connect' : 'Connect'} a skill tree below.`}</p>
	if (best) {
		const to = measure(best.measure)!
		const shown = (bestEver ? best.was : best.now)!
		const lost = Math.floor(best.was!) - Math.floor(shown)
		return (
			<>
				{to.among && <Bell z={zOfPoints(shown)} among={sayAmong(to.among)} />}
				<p>
					{to.among && (
						<>
							Better than <b>{sayShare(zOfPoints(shown))}%</b> of {sayAmong(to.among)}.{' '}
						</>
					)}
					{to.named ? '' : `${to.name}: `}
					{sayResult(best)}, {daySaid(best.day)}.
				</p>
				{also.length > 0 && <p className="lb-prac-dim">{also.map(sayResult).join('. ')}. Each adds a tenth of its own score.</p>}
				{lost > 0 && <p className="lb-prac-dim">It was {Math.floor(best.was!)} on the day. A result fades after {FRESH_DAYS} days, and a new one brings it back.</p>}
				<Source of={to} />
				{!born && to.among?.includes('your age') && (
					<p className="lb-prac-dim">
						Say when you were born in <a href={`#/settings/extensions/${CHARACTER_EXTENSION_ID}`}>the settings</a> to be compared with people your age.
					</p>
				)}
			</>
		)
	}
	if (!far) return null
	const bars = far.theory
		? [{ name: 'Not known', count: far.counts[0]! }, { name: 'Known', count: far.counts[1]! }]
		: [{ name: 'Not begun', count: far.untouched }, ...RANKS.map((name, i) => ({ name, count: far.counts[i]! - (i ? 0 : far.untouched) }))]
	return (
		<>
			<Columns bars={bars} about="Skills at each rank" />
			<p className="lb-prac-dim">
				The skills of {new Intl.ListFormat('en').format(used.map((l) => nodeName(l.node)))}, by rank. It is an estimate: a tree shows how far you are in it, not how you compare with others, so it goes no higher than S.
				{a.measures.length > 0 && ' A result replaces it.'}
			</p>
		</>
	)
}

const Source = ({ of: to }: { of: Measure }) =>
	to.source ? (
		<p className="lb-prac-dim">
			{to.z ? 'Compared by' : 'Levels by'}{' '}
			<a href={to.source.url} target="_blank" rel="noreferrer">
				{to.source.name}
			</a>
			. {to.note}
		</p>
	) : null

function Target({ attribute: a }: { attribute: Attribute }) {
	return (
		<section aria-label="Target">
			<h3>Target</h3>
			<div className="lb-prac-field">
				<Select aria-label="Target" value={a.target} onChange={(to) => editAttribute(a.id, { target: Number(to) })}>
					<option value={0}>None</option>
					{LETTERS.slice(1).map((l) => (
						<option key={l.name} value={l.from}>
							{l.name}, from {l.from}
						</option>
					))}
				</Select>
			</div>
		</section>
	)
}

/* ------------------------------------------------------------------------------------- what feeds it */

function Feeds({ attribute: a, stands }: { attribute: Attribute; stands: Standing }) {
	const [editing, setEditing] = useState(false)
	const change = (at: number, patch: Partial<Attribute['links'][number]> | null) => editAttribute(a.id, { links: a.links.flatMap((l, i) => (i !== at ? [l] : patch ? [{ ...l, ...patch }] : [])) })
	const measured = [...a.measures, ...a.parts.flatMap((p) => p.measures)]
	return (
		<section aria-label="What Feeds It">
			<div className="lb-prac-title">
				<h3>What Feeds It</h3>
				<IconButton label="Change this attribute" onClick={() => setEditing(!editing)}>
					<Pencil size={15} aria-hidden="true" />
				</IconButton>
			</div>
			{editing && <Details attribute={a} />}
			{measured.length > 0 && <p>Results: {measured.map((m) => nameOf(measure(m))).join(', ')}.</p>}
			{measured.length > 0 && (
				<label className="lb-prac-switch">
					<input type="checkbox" className="lb-switch" role="switch" checked={a.log} onChange={(e) => editAttribute(a.id, { log: e.target.checked })} />
					<span>
						Count sets logged in Practice
						<small>For exercises that say what they measure, such as a back squat with its weight.</small>
					</span>
				</label>
			)}
			<ul className="lb-char-links">
				{a.links.map((link, at) => {
					const fed = stands.links[at]
					return (
						<li key={`${link.node} ${link.part}`}>
							<button type="button" className="lb-prac-row__open" onClick={() => openSkill(link.node)}>
								<SkillMark nodeId={link.node} />
								<span>
									{nodeName(link.node)}
									<small>{!fed?.far ? 'Not in a tree you practise' : !fed.far.begun ? 'Not begun' : `${AREA_RANKS[fed.far.rank]}, worth ${sayLetter(fed.points)}`}</small>
								</span>
							</button>
							{a.parts.length > 0 && (
								<div className="lb-prac-field">
									<Select aria-label={`Part ${nodeName(link.node)} is for`} value={link.part} onChange={(part) => change(at, { part })}>
										<option value="">Parts with nothing</option>
										{a.parts.map((p) => (
											<option key={p.id} value={p.id}>
												{p.name}
											</option>
										))}
									</Select>
								</div>
							)}
							<Choice
								label={`How much ${nodeName(link.node)} counts`}
								value={link.small ? 'small' : 'main'}
								options={[
									['main', 'Mainly'],
									['small', 'A little'],
								]}
								onChange={(to) => change(at, { small: to === 'small' })}
							/>
							<Remove label={`Disconnect ${nodeName(link.node)}`} onClick={() => change(at, null)} />
						</li>
					)
				})}
			</ul>
			<SkillPicker areas label="Connect a tree, an area or a skill" onPick={(node) => editAttribute(a.id, { links: [...a.links, { node, small: false, part: '' }] })} />
			{stands.best && a.links.length > 0 && <p className="lb-prac-dim">While it has a result, its trees don’t count.</p>}
			{a.links.length > 1 && !stands.best && <p className="lb-prac-dim">The best main source sets the score. Each other main one adds a tenth of its own, each small one a twentieth, up to the start of S.</p>}
		</section>
	)
}

/** Its name, what it is, and for one without parts which measures it takes. */
function Details({ attribute: a }: { attribute: Attribute }) {
	const all = useValue('lifeboard:character-measures', measures, [])
	return (
		<div className="lb-prac-form lb-char-details">
			<label>
				Name
				<input defaultValue={a.name} onBlur={(e) => (e.target.value.trim() ? editAttribute(a.id, { name: e.target.value.trim() }) : (e.target.value = a.name))} />
			</label>
			<label>
				What it is
				<input defaultValue={a.about} onBlur={(e) => editAttribute(a.id, { about: e.target.value.trim() })} />
			</label>
			{!a.parts.length && (
				<div>
					<span className="lb-prac-label">Measured by</span>
					<Select multiple aria-label="Measured by" placeholder="Nothing, so by its trees" value={a.measures} onChange={(ids) => editAttribute(a.id, { measures: ids })}>
						{all.map((m) => (
							<option key={m.id} value={m.id}>
								{m.name}
							</option>
						))}
					</Select>
				</div>
			)}
		</div>
	)
}

/* ------------------------------------------------------------------------------------------- results */

const SHOWN = 8

function Results({ attribute: a }: { attribute: Attribute }) {
	const ids = [...a.measures, ...a.parts.flatMap((p) => p.measures)]
	const kept = useValue('lifeboard:character-results', () => ids.flatMap((id) => (resultsOf(id, a.log).length ? [{ to: measure(id)!, results: resultsOf(id, a.log) }] : [])), [ids.join(), a.log])
	const [chosen, setChosen] = useState('')
	const [all, setAll] = useState(false)
	if (!kept.length) return null
	const { to, results } = kept.find((k) => k.to.id === chosen) ?? kept[0]!
	const newest = [...results].reverse()
	return (
		<section aria-label="Results">
			<div className="lb-prac-title">
				<h3>Results</h3>
				{kept.length > 1 && (
					<div className="lb-prac-field">
						<Select aria-label="Results of" value={to.id} onChange={setChosen}>
							{kept.map((k) => (
								<option key={k.to.id} value={k.to.id}>
									{k.to.name}
								</option>
							))}
						</Select>
					</div>
				)}
			</div>
			{results[0]!.day !== results.at(-1)!.day && !to.named && <HistoryOf to={to} results={results} />}
			<ul className="lb-char-results">
				{(all ? newest : newest.slice(0, SHOWN)).map((r) => (
					<li key={r.id}>
						<b>{sayResult(r)}</b>
						<span className="lb-prac-dim">
							{daySaid(r.day)}
							{r.logged ? ', from the practice log' : r.by === 'claude' ? ', written down by the agent' : ''}
							{r.note && `. ${r.note}`}
						</span>
						<span className="lb-char-num">{r.was === null ? '' : sayLetter(r.was)}</span>
						{r.logged ? (
							<span />
						) : (
							<IconButton label={`Correct ${sayResult(r)}, ${daySaid(r.day)}`} onClick={() => openResult({ result: r.id })}>
								<Pencil size={14} aria-hidden="true" />
							</IconButton>
						)}
					</li>
				))}
			</ul>
			{newest.length > SHOWN && (
				<button type="button" className="lb-prac-link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `Show all ${newest.length}`}
				</button>
			)}
		</section>
	)
}

/** Lifts of several reps are drawn as the one rep they come to, so the line compares like with like. */
function HistoryOf({ to, results }: { to: Measure; results: readonly Scored[] }) {
	const moments: Moment[] = results.map((r) => ({ id: r.id, at: -daysBetween(r.day, today()), value: to.reps && !to.hung ? oneRepMax(r.value, r.reps ?? 1) : r.value, says: sayResult(r), when: daySaid(r.day) }))
	return (
		<>
			<History moments={moments} say={(value) => sayValue(to, to.written === 'time' ? value : Math.round(value * 10) / 10)} about={`${to.name} over time`} />
			{(to.lower || (to.reps && !to.hung)) && <p className="lb-prac-dim">{to.lower ? 'Lower is better.' : 'Sets of several reps are drawn as the one-rep max they come to.'}</p>}
		</>
	)
}
