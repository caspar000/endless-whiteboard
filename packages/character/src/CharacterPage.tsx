import { useState } from 'react'
import { useValue } from '@lifeboard/canvas'
import { Select, type ExtensionPageProps } from '@lifeboard/node-kit'
import { Choice, IconButton } from '@lifeboard/practice'
import '@lifeboard/practice/practice.css'
import { ArrowLeft, Pencil, Plus, Settings2 } from 'lucide-react'
import { AttributePage } from './AttributePage'
import './character.css'
import { Radar, type Spoke } from './charts'
import { MY_PILLARS } from './defaults'
import { EditView } from './EditView'
import { CHARACTER_EXTENSION_ID, openResult } from './ids'
import { Bar, StarButton, Title } from './parts'
import { Needs } from './ResultForm'
import { groupScore, needsIn, scoreOf, standing } from './standing'
import { attribute, currentView, editSettings, settings, views } from './store'
import { sayLetter, sayPoints } from './words'

/** The character: where you stand in each area of your life you want to follow. */
export default function CharacterPage({ path, onNavigate }: ExtensionPageProps) {
	const [first = '', ...rest] = path.split('/')
	const id = decodeURIComponent(rest.join('/'))
	const { view, all, group, known } = useValue('lifeboard:character-page', () => ({ view: currentView(), all: views(), group: currentView().groups.find((g) => g.id === id), known: attribute(id) }), [id])
	const inside = (first === 'a' && !!known) || (first === 'g' && !!group)
	// Back to the group an attribute is in, or to the page.
	const parent = first === 'a' ? view.groups.find((g) => g.attributes.includes(id)) : undefined
	return (
		<div className="lb-prac lb-prac-page lb-char">
			<header className="lb-prac-page__head">
				{inside || first === 'edit' ? (
					<button type="button" className="lb-btn lb-btn--icon" onClick={() => onNavigate(parent ? `g/${encodeURIComponent(parent.id)}` : '')}>
						<ArrowLeft size={15} aria-hidden="true" /> {parent?.name ?? 'Character'}
					</button>
				) : (
					<h1>Character</h1>
				)}
				<span className="lb-prac-grow" />
				{first !== 'a' && (
					<div className="lb-prac-field">
						<Select
							aria-label="View"
							value={view.id}
							onChange={(next) => {
								editSettings({ view: next })
								if (first === 'g') onNavigate('')
							}}
						>
							{all.map((v) => (
								<option key={v.id} value={v.id}>
									{v.name}
								</option>
							))}
						</Select>
					</div>
				)}
				{!inside && first !== 'edit' && (
					<>
						<IconButton label="Change groups and attributes" onClick={() => onNavigate('edit')}>
							<Pencil size={16} aria-hidden="true" />
						</IconButton>
						<IconButton label="About you and how scores count" onClick={() => void (window.location.hash = `#/settings/extensions/${CHARACTER_EXTENSION_ID}`)}>
							<Settings2 size={16} aria-hidden="true" />
						</IconButton>
					</>
				)}
				{first !== 'edit' && !(first === 'a' && known && !known.measures.length && !known.parts.length) && (
					<button type="button" className="lb-btn lb-btn--primary lb-btn--icon" onClick={() => openResult(first === 'a' && known ? { attribute: id } : {})}>
						<Plus size={15} aria-hidden="true" /> Add a result
					</button>
				)}
			</header>
			<div className="lb-prac-page__body">{first === 'edit' ? <EditView key={view.id} /> : first === 'a' && known ? <AttributePage key={id} id={id} /> : first === 'g' && group ? <GroupPage id={group.id} onNavigate={onNavigate} /> : <Overview onNavigate={onNavigate} />}</div>
		</div>
	)
}

const spokeOf = (id: string): Spoke => ({ id, name: attribute(id)?.name ?? id, points: scoreOf(id), estimate: standing(id).estimate, ...(settings().targets ? { target: attribute(id)?.target } : {}) })

function Overview({ onNavigate }: Pick<ExtensionPageProps, 'onNavigate'>) {
	const [whole, setWhole] = useState(false)
	const { view, every, groups, needs, empty } = useValue(
		'lifeboard:character-overview',
		() => {
			const view = currentView()
			const every = view.groups.flatMap((g) => g.attributes.map(spokeOf))
			return { view, every, groups: view.groups.map((g) => ({ id: g.id, name: g.name, points: groupScore(g.attributes), size: g.attributes.length })), needs: needsIn(view), empty: view.groups.every((g) => g.attributes.every((id) => standing(id).points === null)) }
		},
		[]
	)
	// Two groups make a line and not a shape.
	const inGroups = whole && groups.length > 2
	const spokes = inGroups ? groups : every
	const open = (id: string) => onNavigate(`${inGroups ? 'g' : 'a'}/${encodeURIComponent(id)}`)
	return (
		<>
			<Needs needs={needs} />
			{empty && (
				<p className="lb-char-hint">
					Nothing counts yet. Add a result, such as a lift or a 5 km time, or open an attribute and connect one of your skill trees to it.
				</p>
			)}
			<div className="lb-char-top">
				<div className="lb-char-figure">
					<span>Your 3D figure will stand here</span>
				</div>
				<section aria-label="Chart">
					{groups.length > 2 && every.length > 2 && (
						<Choice
							label="What the chart shows"
							value={whole ? 'groups' : 'every'}
							options={[
								['every', 'Every attribute'],
								['groups', view.id === MY_PILLARS ? 'Pillars' : 'Groups'],
							]}
							onChange={(to) => setWhole(to === 'groups')}
						/>
					)}
					{spokes.length > 2 ? <Radar spokes={spokes} onOpen={open} about={inGroups ? 'Your score in each group' : 'Your score in every attribute'} /> : <p className="lb-prac-empty">The chart needs three attributes or more.</p>}
				</section>
			</div>
			<div className="lb-char-cards">
				{groups.map((g) => (
					<button key={g.id} type="button" className="lb-char-card" onClick={() => onNavigate(`g/${encodeURIComponent(g.id)}`)}>
						<span>{g.name}</span>
						<b className="lb-char-big">{sayLetter(g.points)}</b>
						<small>{g.size ? sayPoints(g.points) : 'Empty, yours to fill in'}</small>
					</button>
				))}
			</div>
		</>
	)
}

function GroupPage({ id, onNavigate }: { id: string } & Pick<ExtensionPageProps, 'onNavigate'>) {
	const { group, points, spokes } = useValue(
		'lifeboard:character-group',
		() => {
			const group = currentView().groups.find((g) => g.id === id)!
			return { group, points: groupScore(group.attributes), spokes: group.attributes.map(spokeOf) }
		},
		[id]
	)
	const open = (to: string) => onNavigate(`a/${encodeURIComponent(to)}`)
	return (
		<>
			<Title name={group.name} points={points} empty={spokes.length ? undefined : 'Empty'} />
			{spokes.length > 2 && <Radar spokes={spokes} onOpen={open} about={`Your score in each part of ${group.name}`} />}
			{!spokes.length && (
				<p className="lb-prac-empty">
					What goes here is yours to say.{' '}
					<button type="button" className="lb-prac-link" onClick={() => onNavigate('edit')}>
						Add attributes
					</button>
				</p>
			)}
			<ul className="lb-char-rows">
				{spokes.map((s) => (
					<AttributeRow key={s.id} spoke={s} onOpen={() => open(s.id)} />
				))}
			</ul>
		</>
	)
}

function AttributeRow({ spoke, onOpen }: { spoke: Spoke; onOpen: () => void }) {
	const star = useValue('lifeboard:character-star', () => !!attribute(spoke.id)?.star, [spoke.id])
	return (
		<li className="lb-char-row">
			<StarButton id={spoke.id} name={spoke.name} on={star} />
			<button type="button" className="lb-char-row__open" onClick={onOpen}>
				<span>{spoke.name}</span>
				<Bar points={spoke.points} target={spoke.target} />
				<span className="lb-char-num">{spoke.points === null ? '' : Math.floor(spoke.points)}</span>
				<b>{sayLetter(spoke.points)}</b>
			</button>
		</li>
	)
}
