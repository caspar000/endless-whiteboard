import { useValue } from '@lifeboard/canvas'
import { Select, openPanel, type BoardPanelProps, type ExtensionPageProps } from '@lifeboard/node-kit'
import { Choice, IconButton, nodeName, openSkill, sayAgo, daysBetween, SkillMark, SkillPicker, skillLabel, today } from '@lifeboard/practice'
import { readLink, SourcePeek } from '@lifeboard/library'
import { useOnBoard, type OnBoard } from '@lifeboard/skill-tree'
import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Asking } from './Asking'
import { CardForm } from './CardForm'
import { pathTo } from './open'
import { AskClaude, CardSource, draftPrompt } from './parts'
import { isTheory, openQuiz } from './quiz'
import { backNow, cardNow, getRun, gradeNow, skipNow, startRun, type Run } from './run'
import { answerTo } from './sheet'
import { cardsFor, cardsOf, GRADE_NAMES, recallCards, skillsWithCards, type Card } from './store'
import '@lifeboard/practice/practice.css'
import './recall.css'

const byName = (ids: readonly string[]): string[] => [...ids].sort((a, b) => nodeName(a).localeCompare(nodeName(b)))

/** Flashcards' page: going through them, and all of them by skill. */
export default function FlashcardsPage({ path, onNavigate }: ExtensionPageProps) {
	return <Flashcards path={path} onNavigate={onNavigate} />
}

/** The same beside a board, with the cards of the skills on it alone. */
export function FlashcardsPanel({ board, path, onNavigate }: BoardPanelProps) {
	return <Flashcards path={path} onNavigate={onNavigate} board={useOnBoard(board)} />
}

function Flashcards({ path, onNavigate, board }: Pick<ExtensionPageProps, 'path' | 'onNavigate'> & { board?: OnBoard }) {
	const roots = board?.roots ?? ''
	const [first = '', ...rest] = path.split('/')
	const nodeId = decodeURIComponent(rest.join('/'))
	const all = first === 'all'
	const skills = useValue('lifeboard:recall-skills', () => byName(skillsWithCards(roots)), [roots])
	return (
		<div className="lb-prac lb-recall">
			<header className="lb-recall__head">
				{!board && <h1 className="lb-sr-only">Flashcards</h1>}
				{!all && skills.length > 1 && (
					<Select className="lb-prac-field" aria-label="Which cards" value={nodeId} onChange={(value) => onNavigate(pathTo('skill', value))}>
						<option value="">Every skill with cards</option>
						{skills.map((id) => (
							<option key={id} value={id}>
								{nodeName(id)}
							</option>
						))}
					</Select>
				)}
				<Choice
					label="View"
					value={all ? 'all' : 'skill'}
					options={[
						['skill', 'Go through them'],
						['all', 'All cards'],
					]}
					onChange={(view) => onNavigate(pathTo(view, nodeId))}
				/>
			</header>
			{all ? <AllCards nodeId={nodeId || (skills[0] ?? '')} roots={roots} skills={skills} onPick={(id) => onNavigate(pathTo('all', id))} /> : <Through key={nodeId} nodeId={nodeId} roots={roots} onAll={(id) => onNavigate(pathTo('all', id))} />}
		</div>
	)
}

/* --------------------------------------------------------------------------------- going through them */

function Through({ nodeId, roots, onAll }: { nodeId: string; roots: string; onAll: (nodeId: string) => void }) {
	const run = useValue('lifeboard:recall-run', getRun, [])
	const any = useValue('lifeboard:recall-any', () => cardsFor(nodeId, roots).length > 0, [nodeId, roots])
	// A run left for a board is where it was. One of another skill's cards, or one that is over, starts again.
	useEffect(() => {
		const now = getRun()
		if (now?.nodeId !== nodeId || (!nodeId && now.roots !== roots) || !cardNow(now)) startRun(nodeId, roots)
	}, [nodeId, roots, any])
	const card = useValue('lifeboard:recall-card', () => cardNow(getRun()), [])
	const checked = useValue('lifeboard:recall-is-checked', () => !!card && !!answerTo(card.id).covered, [card])
	if (!any) return <NoCards nodeId={nodeId} here={!!roots} onAll={onAll} />
	if (!run) return null
	if (!card) return <End run={run} />
	const peek = checked && !!readLink(card.link)?.from
	return (
		<div className={`lb-recall__through${peek ? ' lb-recall__through--peek' : ''}`}>
			<div className="lb-recall__card">
				<button type="button" className="lb-prac-link" onClick={() => openSkill(card.nodeId)}>
					{nodeName(card.nodeId)}
				</button>
				<Asking key={`${card.id}-${run.at}`} card={card} onGrade={gradeNow}>
					<button type="button" className="lb-btn lb-prac-big" onClick={skipNow}>
						Later
					</button>
				</Asking>
				<div className="lb-prac-under">
					{run.done.length > 0 && (
						<button type="button" className="lb-prac-link" onClick={backNow}>
							Take back the last grade
						</button>
					)}
					<button type="button" className="lb-prac-link" onClick={() => onAll(card.nodeId)}>
						Edit this card
					</button>
				</div>
			</div>
			{peek && (
				<aside className="lb-recall__peek">
					<SourcePeek link={card.link} />
				</aside>
			)}
		</div>
	)
}

function NoCards({ nodeId, here, onAll }: { nodeId: string; here: boolean; onAll: (nodeId: string) => void }) {
	return (
		<div className="lb-recall__none">
			<h3>{nodeId ? `No cards for ${nodeName(nodeId)}` : here ? 'No flashcards for this board’s skills yet' : 'No flashcards yet'}</h3>
			<p>A card has a question and the ideas a good answer covers. You write your answer, and it is checked against them one by one.</p>
			<div className="lb-prac-actions">
				<button type="button" className="lb-btn lb-btn--primary" onClick={() => onAll(nodeId)}>
					Write a card
				</button>
				{nodeId && <AskClaude ask={() => draftPrompt(nodeId)}>Ask the agent for some</AskClaude>}
			</div>
		</div>
	)
}

function End({ run }: { run: Run }) {
	const last = new Map(run.done.map((d) => [d.before.id, d.grade]))
	return (
		<div className="lb-recall__none">
			<h3>That was the last card</h3>
			<ol className="lb-recall__done">
				{[...last].map(([id, grade]) => {
					const card = recallCards.one(id)
					return (
						card && (
							<li key={id}>
								<b>{GRADE_NAMES[grade]}</b>
								<span>{card.q}</span>
								<CardSource card={card} />
							</li>
						)
					)
				})}
			</ol>
			<div className="lb-prac-actions">
				<button type="button" className="lb-btn lb-btn--primary" onClick={() => startRun(run.nodeId, run.roots)}>
					Go through them again
				</button>
				<a className="lb-btn lb-btn--ghost" href="#/practice/log" onClick={(e) => run.roots && openPanel('practice.board', 'log') && e.preventDefault()}>
					Open the practice log
				</a>
				{run.done.length > 0 && (
					<button type="button" className="lb-btn lb-btn--ghost" onClick={backNow}>
						Take back the last grade
					</button>
				)}
			</div>
		</div>
	)
}

/* ---------------------------------------------------------------------------------------- all of them */

function AllCards({ nodeId, roots, skills, onPick }: { nodeId: string; roots: string; skills: readonly string[]; onPick: (nodeId: string) => void }) {
	const shown = nodeId && !skills.includes(nodeId) ? [nodeId, ...skills] : skills
	return (
		<div className="lb-recall__all">
			<nav aria-label="Skills with cards">
				{shown.map((id) => (
					<button key={id} type="button" aria-current={id === nodeId ? 'true' : undefined} onClick={() => onPick(id)}>
						<SkillMark nodeId={id} size={22} />
						<span>{nodeName(id) === id ? 'A skill no longer on a tree' : nodeName(id)}</span>
					</button>
				))}
				<SkillPicker label="Cards for another skill" roots={roots} skip={shown} onPick={onPick} />
			</nav>
			{nodeId ? <Deck key={nodeId} nodeId={nodeId} /> : <p className="lb-prac-empty">Find a skill you practise to write its first card.</p>}
		</div>
	)
}

function Deck({ nodeId }: { nodeId: string }) {
	const { cards, label, waits } = useValue('lifeboard:recall-deck', () => ({ cards: cardsOf(nodeId), label: skillLabel(nodeId), waits: isTheory(nodeId) && skillLabel(nodeId) !== 'Known' }), [nodeId])
	const [editing, setEditing] = useState(cards.length ? '' : 'new')
	const [gone, setGone] = useState<Card | null>(null)
	return (
		<div className="lb-recall__deck">
			<div className="lb-prac-title">
				<div>
					<h3>{nodeName(nodeId)}</h3>
					<p className="lb-prac-dim">{waits ? 'These cards join your reviews once the quiz is passed.' : label}</p>
				</div>
				{cards.length > 0 && isTheory(nodeId) && (
					<button type="button" className="lb-btn" onClick={() => openQuiz(nodeId)}>
						Take the quiz
					</button>
				)}
				<button type="button" className="lb-btn" onClick={() => openSkill(nodeId)}>
					Open skill
				</button>
			</div>
			{editing === 'new' ? (
				<CardForm nodeId={nodeId} onDone={() => setEditing('')} {...(cards.length ? { onCancel: () => setEditing('') } : {})} />
			) : (
				<div className="lb-prac-actions">
					<button type="button" className="lb-btn" onClick={() => setEditing('new')}>
						Add a card
					</button>
					<AskClaude ask={() => draftPrompt(nodeId)}>Ask the agent for more</AskClaude>
				</div>
			)}
			{gone && (
				<p className="lb-prac-actions" role="status">
					Card deleted.
					<button
						type="button"
						className="lb-prac-link"
						onClick={() => {
							recallCards.put(gone)
							setGone(null)
						}}
					>
						Put it back
					</button>
				</p>
			)}
			<ol className="lb-recall__cards">
				{cards.map((card) => (
					<li key={card.id}>
						{editing === card.id ? (
							<CardForm nodeId={nodeId} card={card} onDone={() => setEditing('')} onCancel={() => setEditing('')} />
						) : (
							<>
								<div>
									<h4>{card.q}</h4>
									<ul>
										{card.ideas.map((idea, i) => (
											<li key={i}>{idea}</li>
										))}
									</ul>
									<p className="lb-prac-under">
										<CardSource card={card} />
										{card.grade && card.day && (
											<span className="lb-prac-dim">
												{GRADE_NAMES[card.grade]}, {sayAgo(daysBetween(card.day, today()))}
											</span>
										)}
									</p>
								</div>
								<IconButton label="Edit card" onClick={() => setEditing(card.id)}>
									<Pencil size={15} aria-hidden="true" />
								</IconButton>
								<IconButton
									label="Delete card"
									onClick={() => {
										recallCards.remove(card.id)
										setGone(card)
									}}
								>
									<Trash2 size={15} aria-hidden="true" />
								</IconButton>
							</>
						)}
					</li>
				))}
			</ol>
		</div>
	)
}
