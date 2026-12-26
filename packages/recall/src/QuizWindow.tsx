import { useValue } from '@lifeboard/canvas'
import { closeWindow, type ExtensionWindowProps } from '@lifeboard/node-kit'
import { nodeName, openSkill, SkillRow } from '@lifeboard/practice'
import { useEffect, useRef } from 'react'
import { openNewCard } from './open'
import { AskClaude, CardSource, CHECK_PROMPT, draftPrompt, Question } from './parts'
import { changeAnswers, checkQuiz, finishQuiz, getQuiz, quizTries, quizWaits, QUIZ_WINDOW, startQuiz, type Quiz } from './quiz'
import { cardsOf, recallCards } from './store'
import '@lifeboard/practice/practice.css'
import './recall.css'

/** The quiz of a theory skill: every question at once, the answers checked together. */
export default function QuizWindow({ params }: ExtensionWindowProps) {
	const nodeId = params.nodeId ?? ''
	const { quiz, waits } = useValue('lifeboard:recall-quiz-now', () => ({ quiz: getQuiz(), waits: quizWaits(nodeId) }), [nodeId])
	const any = useValue('lifeboard:recall-quiz-any', () => cardsOf(nodeId).length > 0, [nodeId])
	// Opened before there was a card, it begins once there is one.
	useEffect(() => {
		if (any && getQuiz()?.nodeId !== nodeId) startQuiz(nodeId)
		if (any && !getQuiz()?.cards.length) startQuiz(nodeId)
	}, [any, nodeId])
	return (
		<div className="lb-prac lb-recall-quiz">
			{quiz?.result ? (
				<Result quiz={quiz} />
			) : waits === 'cards' ? (
				<div className="lb-recall__none">
					<h3>No questions yet</h3>
					<p>The quiz asks this skill’s flashcards, and there are none.</p>
					<div className="lb-prac-actions">
						<button type="button" className="lb-btn lb-btn--primary" onClick={() => openNewCard(nodeId)}>
							Write the first one
						</button>
						<AskClaude ask={() => draftPrompt(nodeId)}>Ask the agent for some</AskClaude>
					</div>
				</div>
			) : (
				quiz && <Sheet quiz={quiz} early={waits === 'tomorrow'} />
			)}
		</div>
	)
}

function Sheet({ quiz, early }: { quiz: Quiz; early: boolean }) {
	const { cards, tries } = useValue('lifeboard:recall-quiz-sheet', () => ({ cards: quiz.cards.flatMap((id) => recallCards.one(id) ?? []), tries: quizTries(quiz) }), [quiz])
	const passed = tries.length > 0 && !tries.includes(false)
	const short = tries.flatMap((t, i) => (t ? [] : [i + 1]))
	const list = useRef<HTMLOListElement>(null)
	const submit = () => {
		checkQuiz()
		list.current?.parentElement?.scrollTo({ top: 0 })
	}
	return (
		<>
			<div className="lb-recall-quiz__body">
				{early && <p className="lb-recall-note">You read this today. The quiz counts from tomorrow, when it asks what has stayed.</p>}
				<ol ref={list}>
					{cards.map((card, i) => (
						<li key={card.id}>
							<span aria-hidden="true">{i + 1}</span>
							<div>
								<h3>{card.q}</h3>
								<Question card={card} autoFocus={i === 0} onSubmit={submit} />
							</div>
						</li>
					))}
				</ol>
			</div>
			<footer className="lb-prac-foot">
				{quiz.checked ? (
					<>
						<p className="lb-prac-grow" role="status">
							<b>{passed ? 'This is a pass.' : 'Not a pass yet.'}</b> {passed ? 'No question misses more than one idea.' : `Too much is missing in ${short.length === 1 ? 'question' : 'questions'} ${short.join(', ')}.`}
						</p>
						<AskClaude ask={() => CHECK_PROMPT}>Ask the agent to check</AskClaude>
						<button type="button" className="lb-btn lb-btn--ghost" onClick={changeAnswers}>
							Change my answers
						</button>
						<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={finishQuiz}>
							Finish
						</button>
					</>
				) : (
					<>
						<p className="lb-prac-grow lb-prac-dim">A pass misses no more than one idea in any question.</p>
						<button type="button" className="lb-btn lb-btn--primary lb-prac-big" onClick={submit}>
							Check answers
						</button>
					</>
				)}
			</footer>
		</>
	)
}

function Result({ quiz }: { quiz: Quiz }) {
	const { passed, early, opened } = quiz.result!
	const name = nodeName(quiz.nodeId)
	const tries = useValue('lifeboard:recall-quiz-result', () => quizTries(quiz), [quiz])
	const missed = quiz.cards.flatMap((id) => recallCards.one(id) ?? []).filter((_, i) => !tries[i])
	return (
		<div className="lb-recall__none">
			<h3>{passed && !early ? `${name} is known` : passed ? 'All of it, on the day you read it' : 'Not passed'}</h3>
			<p>{passed && !early ? 'Its flashcards are part of your reviews from now on.' : passed ? 'Take it again on a later day and it counts.' : 'You can take it again when you like. The questions that missed too much:'}</p>
			{missed.length > 0 && (
				<ul className="lb-recall__done">
					{missed.map((card) => (
						<li key={card.id}>
							<span>{card.q}</span>
							<CardSource card={card} />
						</li>
					))}
				</ul>
			)}
			{opened.length > 0 && <h4>Now in reach</h4>}
			{opened.map((id) => (
				<SkillRow key={id} nodeId={id} />
			))}
			<div className="lb-prac-actions">
				{!(passed && !early) && (
					<button type="button" className="lb-btn" onClick={() => startQuiz(quiz.nodeId)}>
						Take it again
					</button>
				)}
				<button
					type="button"
					className="lb-btn lb-btn--primary"
					onClick={() => {
						closeWindow(QUIZ_WINDOW)
						openSkill(quiz.nodeId)
					}}
				>
					Open the skill
				</button>
			</div>
		</div>
	)
}
