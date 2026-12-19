import { useValue } from '@lifeboard/canvas'
import { Archive, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Book } from './Book'
import { longDay } from './model'
import { Paper, PaperButtons, PaperProvider } from './Paper'
import { Line, NewLine, Stamp } from './questWidgets'
import { activeQuests, addErrand, addQuest, doneErrands, endedQuests, errandAsked, journalErrands, nextObjective, openErrands, questName, questProgress, tickErrand, type Errand, type Quest, type QuestKind } from './quests'
import type { SheetNav } from './route'
import { QUESTS_SHEET } from './sheets'
import { useQuests, useRibbon } from './useQuests'

/** How many finished quests the contents names before the archive has the rest. */
const FINISHED_SHOWN = 6

/**
 * The quests' contents: the ones going on on the left, the errands and the finished quests on the right.
 * Turned over, it is the archive: every errand done, with its date, and every finished quest.
 */
export function QuestsScreen({ archive, at, onAt, onNavigate }: SheetNav & { archive: boolean }) {
	const { quests, errands, all } = useQuests()
	/** Errands ticked while the contents is open: crossed out there until it is left. */
	const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
	const asked = useValue(errandAsked)
	useEffect(() => {
		if (asked && !archive) errandAsked.set(false)
	}, [asked, archive])
	const ribbon = useRibbon(onNavigate)
	const ended = endedQuests(quests)
	const done = doneErrands(errands)
	const going = all.length - ended.length

	const open = (questId: string) => onNavigate({ page: 'quest', quest: questId })
	const start = (kind: QuestKind) => open(addQuest(kind))
	const line = (errand: Errand, onTick: () => void, date?: boolean) => (
		<Line
			key={errand.errandId}
			text={errand.text}
			done={!!errand.done}
			label="Errand"
			onTick={onTick}
			onText={(text) => journalErrands.put(errand.errandId, { ...errand, text })}
			onRemove={() => journalErrands.put(errand.errandId, null)}
		>
			{date && errand.done && <span className="lb-quest-line__note">{longDay(errand.done)}</span>}
		</Line>
	)
	const active = (kind: QuestKind) => (
		<>
			<h3 className="lb-quest-heading">{kind === 'main' ? 'Main quests' : 'Side quests'}</h3>
			<ul className="lb-quest-list">
				{activeQuests(quests, kind).map((q) => (
					<li key={q.questId}>
						<QuestRow quest={q} onOpen={() => open(q.questId)} />
					</li>
				))}
			</ul>
			<button type="button" className="lb-quest-add" onClick={() => start(kind)}>
				<span aria-hidden="true">+</span> New {kind} quest
			</button>
		</>
	)
	const finished = (list: readonly Quest[]) => (
		<ul className="lb-quest-list">
			{list.map((q) => (
				<li key={q.questId}>
					<button type="button" className="lb-quest-over" onClick={() => open(q.questId)}>
						<span>{questName(q)}</span>
						<Stamp quest={q} />
					</button>
				</li>
			))}
		</ul>
	)

	const contents = [
		<>
			<h2 className="lb-nb__title">Quests</h2>
			{active('main')}
			{active('side')}
		</>,
		<>
			<h3 className="lb-quest-heading">Errands</h3>
			<ul className="lb-quest-lines">
				{openErrands(errands, ticked).map((e) =>
					line(e, () => {
						tickErrand(e.errandId)
						setTicked((was) => new Set(was).add(e.errandId))
					})
				)}
			</ul>
			<NewLine label="New errand" onAdd={addErrand} focused={asked} />
			{ended.length > 0 && (
				<>
					<h3 className="lb-quest-heading">Finished</h3>
					{finished(ended.slice(0, FINISHED_SHOWN))}
					{ended.length > FINISHED_SHOWN && (
						<button type="button" className="lb-quest-add" onClick={() => onNavigate({ page: 'archive' })}>
							All {ended.length} finished quests
						</button>
					)}
				</>
			)}
		</>,
	]
	const archived = [
		<>
			<h2 className="lb-nb__title">Archive</h2>
			<h3 className="lb-quest-heading">Errands done</h3>
			{done.length ? <ul className="lb-quest-lines">{done.map((e) => line(e, () => tickErrand(e.errandId), true))}</ul> : <p className="lb-quest-none">An errand comes here once it is ticked, with the day it was done.</p>}
		</>,
		<>
			<h3 className="lb-quest-heading">Finished quests</h3>
			{ended.length ? finished(ended) : <p className="lb-quest-none">A quest comes here once it is done, failed or abandoned.</p>}
		</>,
	]

	const first = all[0]
	const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
	const book = (
		<Book
			at="quests"
			onGo={onNavigate}
			pages={2}
			page={at}
			onPage={onAt}
			onPast={(direction) => (direction < 0 ? onNavigate({ page: 'quests' }, true) : archive ? first && open(first.questId) : onNavigate({ page: 'archive' }))}
			canPast={(direction) => (direction < 0 ? archive : !archive || !!first)}
			numberOf={(p) => p + (archive ? 3 : 1)}
			ribbon={ribbon}
		>
			{(page) =>
				archive ? (
					<div className="lb-quest-page">{archived[page]}</div>
				) : (
					<Paper page={page}>
						<div className="lb-quest-page" data-paper="">
							{contents[page]}
						</div>
					</Paper>
				)
			}
		</Book>
	)
	return (
		<PaperProvider sheet={QUESTS_SHEET} page={at} pages={2} locked={archive}>
			<div className="lb-journal lb-daily lb-quest lb-daily--clean">
				<header className="lb-daily__top">
					<div className="lb-daily__when">
						<strong>{archive ? 'Archive' : 'Quests'}</strong>
						<span className="lb-daily-faint">{archive ? `${count(done.length, 'errand')} done · ${count(ended.length, 'quest')} finished` : `${going} going on`}</span>
					</div>
					<div className="lb-daily__actions">
						<PaperButtons />
						<button type="button" className="lb-daily-btn" onClick={() => onNavigate({ page: archive ? 'quests' : 'archive' })}>
							{archive ? (
								'All quests'
							) : (
								<>
									<Archive size={14} aria-hidden="true" /> Archive
								</>
							)}
						</button>
						{!archive && (
							<button type="button" className="lb-daily-btn lb-daily-btn--primary" onClick={() => start('main')}>
								<Plus size={14} aria-hidden="true" /> New quest
							</button>
						)}
					</div>
				</header>
				<div className="lb-daily__body">{book}</div>
			</div>
		</PaperProvider>
	)
}

/** A quest in the contents: its name, how far it is, and what comes next. */
function QuestRow({ quest, onOpen }: { quest: Quest; onOpen: () => void }) {
	const progress = questProgress(quest)
	const next = nextObjective(quest)
	return (
		<button type="button" className="lb-quest-row" data-tracked={quest.tracked || undefined} onClick={onOpen}>
			<span className="lb-quest-row__top">
				<strong>{questName(quest)}</strong>
				{progress && (
					<span>
						{progress.done} of {progress.of}
					</span>
				)}
			</span>
			<span className="lb-quest-row__next">{next ? `Next: ${next.text}` : quest.objectives.length ? 'Every objective is done' : 'No objectives yet'}</span>
		</button>
	)
}
