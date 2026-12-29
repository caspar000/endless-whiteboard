import { useValue } from '@lifeboard/canvas'
import { newRecordId } from '@lifeboard/node-kit'
import { openPlace, placesOf, sayWhere } from '@lifeboard/library'
import { dayOf, nodeName, practiceLog, recordOf, sayOn, sayQuiz, skillInfo, today } from '@lifeboard/practice'
import { setTicked } from '@lifeboard/skill-tree'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { showCards, openNewCard } from './open'
import { AskClaude, CardSource, draftPrompt } from './parts'
import { openQuiz, quizWaits } from './quiz'
import { cardsOf } from './store'
import './recall.css'

/** How a theory skill becomes known: read it, take the quiz on a later day, then keep it with its cards. */
export function TheorySteps({ nodeId }: { nodeId: string }) {
	const { read, readEntry, known, waits, places, last, before } = useValue(
		'lifeboard:recall-steps',
		() => {
			const record = recordOf(nodeId)
			return {
				read: record?.read ?? '',
				readEntry: practiceLog.all().find((e) => e.day === today() && e.items.length === 1 && e.items[0]!.kind === 'read' && e.items[0]!.nodeId === nodeId)?.id,
				known: !!record?.open,
				waits: quizWaits(nodeId),
				places: placesOf(nodeId).slice(0, 3),
				last: record?.quizzes[0],
				before: record?.before,
			}
		},
		[nodeId]
	)
	const step = known ? 3 : read ? 2 : 1
	const markRead = () => practiceLog.put({ id: newRecordId(), day: dayOf(), at: Date.now(), minutes: 0, kind: 'free', items: [{ nodeId, name: nodeName(nodeId), kind: 'read' }], note: '' })
	return (
		<ol className="lb-recall-steps">
			<Step n={1} now={step} name="Read">
				<p>{read ? `Read ${sayOn(read, today())}.` : before ? 'You knew it before you logged it.' : places.length ? 'Read what teaches it, then say so here.' : 'Read about it, then say so here.'}</p>
				{places.length > 0 && (
					<p className="lb-prac-under">
						{places.map((place) => (
							<button key={place.id} type="button" className="lb-prac-link" onClick={() => openPlace(place)}>
								{[place.name, sayWhere(place)].filter(Boolean).join(', ')}
							</button>
						))}
					</p>
				)}
				{(!read || readEntry) && (
					<div className="lb-prac-actions">
						{read ? (
							<button key="undo" type="button" className="lb-btn lb-btn--ghost" onClick={() => practiceLog.remove(readEntry!)}>
								Not read after all
							</button>
						) : (
							<button key="read" type="button" className={`lb-btn${known ? '' : ' lb-btn--primary'}`} onClick={markRead}>
								I have read it
							</button>
						)}
					</div>
				)}
			</Step>
			<Step n={2} now={step} name="Quiz on a later day">
				{waits === 'cards' ? (
					<>
						<p>It asks this skill’s flashcards, and there are none yet.</p>
						<div className="lb-prac-actions">
							<button type="button" className="lb-btn" onClick={() => openNewCard(nodeId)}>
								Write one
							</button>
							<AskClaude ask={() => draftPrompt(nodeId)}>Ask the agent for some</AskClaude>
						</div>
					</>
				) : (
					<>
						<p>{known && last ? `${sayOn(last.day, today()).replace(/^./, (c) => c.toUpperCase())}: ${sayQuiz(last)}.` : before ? 'You can still take it, to see what stayed.' : waits === 'tomorrow' ? 'It counts from tomorrow.' : read ? 'It can be taken today.' : 'If you know it already, a pass counts now.'}</p>
						<div className="lb-prac-actions">
							<button type="button" className={`lb-btn${step === 2 && !waits ? ' lb-btn--primary' : ''}`} onClick={() => openQuiz(nodeId)}>
								{known && last ? 'Take it again' : known ? 'Take the quiz' : waits ? 'Try it now' : 'Take the quiz'}
							</button>
						</div>
					</>
				)}
			</Step>
			<Step n={3} now={step} name="Flashcards">
				<p>{known ? 'They are part of your reviews.' : 'They join your reviews once the quiz is passed.'}</p>
				{!known && (
					<p>
						<button type="button" className="lb-prac-link" onClick={() => setTicked(skillInfo(nodeId)?.treeId ?? '', nodeId, dayOf())}>
							Mark it known without the quiz
						</button>
					</p>
				)}
			</Step>
		</ol>
	)
}

function Step({ n, now, name, children }: { n: number; now: number; name: string; children: ReactNode }) {
	const done = n < now
	return (
		<li className={done ? 'lb-recall-steps__done' : n === now ? 'lb-recall-steps__now' : undefined} aria-current={n === now ? 'step' : undefined}>
			<i aria-hidden="true">{done ? <Check size={15} /> : n}</i>
			<div>
				<h4>{name}</h4>
				{children}
			</div>
		</li>
	)
}

/** A skill's cards, in its window. */
export function SkillCards({ nodeId }: { nodeId: string }) {
	const cards = useValue('lifeboard:recall-skill-cards', () => cardsOf(nodeId), [nodeId])
	const practised = useValue('lifeboard:recall-practised', () => !!skillInfo(nodeId), [nodeId])
	if (!practised) return null
	return (
		<section>
			<h4>Flashcards</h4>
			{cards.length > 0 && (
				<ul className="lb-recall-list">
					{cards.slice(0, 4).map((card) => (
						<li key={card.id}>
							<span>{card.q}</span>
							<CardSource card={card} />
						</li>
					))}
				</ul>
			)}
			<div className="lb-prac-actions">
				{cards.length > 0 && (
					<button type="button" className="lb-btn" onClick={() => showCards('skill', nodeId)}>
						Go through them
					</button>
				)}
				<button type="button" className="lb-btn" onClick={() => openNewCard(nodeId)}>
					Add a card
				</button>
				{cards.length > 0 ? (
					<button type="button" className="lb-prac-link" onClick={() => showCards('all', nodeId)}>
						All its cards
					</button>
				) : (
					<AskClaude ask={() => draftPrompt(nodeId)}>Ask the agent for some</AskClaude>
				)}
			</div>
		</section>
	)
}
