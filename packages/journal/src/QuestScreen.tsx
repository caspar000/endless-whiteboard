import { useValue } from '@lifeboard/canvas'
import { Select, type BoardSummary } from '@lifeboard/node-kit'
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Book } from './Book'
import { EditorBody, useLayoutEditor, useSelectedInView } from './layoutEditor'
import { PAGE_GRID, shortDay } from './model'
import { Paper, PaperButtons, PaperProvider } from './Paper'
import { QuestContext, QuestWidget } from './questWidgets'
import { QUEST_STATES, deleteQuest, questName, questProgress, setQuestState, trackQuest, updateQuest, type Quest, type QuestState } from './quests'
import type { JournalTarget, SheetNav } from './route'
import { SheetPage } from './SheetPage'
import { questSheet } from './sheets'
import { getSetup } from './store'
import { questTabs } from './tabs'
import { useQuests } from './useQuests'

const STATE_NAMES: Record<QuestState, string> = { active: 'Active', done: 'Done', failed: 'Failed', abandoned: 'Abandoned' }

/** One quest's spread. Turning the page goes to the next quest. */
export function QuestScreen({ questId, ...rest }: SheetNav & { questId: string; boards: readonly BoardSummary[] }) {
	const { all } = useQuests()
	const index = all.findIndex((q) => q.questId === questId)
	const quest = all[index]
	if (quest) return <QuestSpread {...rest} quest={quest} all={all} index={index} />
	return (
		<div className="lb-journal lb-daily lb-quest">
			<div className="lb-daily__body">
				<Book at="quests" onGo={rest.onNavigate} pages={2} page={rest.at} onPage={rest.onAt} numberOf={() => ''} head={<header className="lb-daily__top" />} index={questTabs(all)}>
					{(page) =>
						page === 0 && (
							<div className="lb-week-page">
								<h2 className="lb-nb__title">This quest isn’t here</h2>
								<p>It was deleted, or it hasn’t reached this device yet.</p>
								<button type="button" className="lb-daily-btn" onClick={() => rest.onNavigate({ page: 'quests' })}>
									All quests
								</button>
							</div>
						)
					}
				</Book>
			</div>
		</div>
	)
}

function QuestSpread({ quest, all, index, boards, at, onAt, onNavigate }: SheetNav & { quest: Quest; all: readonly Quest[]; index: number; boards: readonly BoardSummary[] }) {
	const { questId } = quest
	const setup = useValue('lifeboard:journal-quest-setup', () => getSetup(), [])
	const [deleting, setDeleting] = useState(false)
	// Deleted as its spread is left, so the page that turns still shows it.
	const condemned = useRef(false)
	useEffect(() => () => {
		if (condemned.current) deleteQuest(questId)
	}, [questId])
	// A quest's layout is its own, so it is saved as it is changed.
	const editor = useLayoutEditor({ setup, widgets: quest.widgets, setWidgets: (widgets) => updateQuest(questId, (q) => ({ ...q, widgets })), grid: PAGE_GRID.quest, page: at, onPage: onAt })
	const { editing, setEditing } = editor
	const root = useSelectedInView(editor)
	const value = useMemo(() => ({ quest, editing, update: (change: (q: Quest) => Quest) => updateQuest(questId, change) }), [quest, editing, questId])
	const progress = questProgress(quest)

	const beside = (direction: 1 | -1): JournalTarget | null => {
		const next = all[index + direction]
		return next ? { page: 'quest', quest: next.questId } : direction < 0 ? { page: 'archive' } : null
	}
	const go = (direction: 1 | -1) => {
		const to = beside(direction)
		if (to) onNavigate(to, direction < 0)
	}
	const finish = () => setEditing(!editing)
	const head = (
		<header className="lb-daily__top">
			<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label={index ? 'Previous quest' : 'Archive'} onClick={() => go(-1)}>
				<ChevronLeft size={16} aria-hidden="true" />
			</button>
			<div className="lb-daily__when">
				<strong>{questName(quest)}</strong>
				<span className="lb-daily-faint">
					Started {shortDay(quest.started)}
					{progress && ` · ${progress.done} of ${progress.of} done`}
				</span>
			</div>
			<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label="Next quest" disabled={!beside(1)} onClick={() => go(1)}>
				<ChevronRight size={16} aria-hidden="true" />
			</button>
			<button type="button" className="lb-daily-linkbtn" onClick={() => onNavigate({ page: 'quests' })}>
				All quests
			</button>
			{editing && <span className="lb-daily-pill">Editing this quest</span>}
			{editor.notice && (
				<span className="lb-daily-notice" role="status">
					{editor.notice}
				</span>
			)}
			<div className="lb-daily__actions">
				{quest.state === 'active' && (
					<button type="button" className="lb-daily-btn lb-nb__tool" aria-pressed={!!quest.tracked} aria-label={quest.tracked ? 'Tracked' : 'Track'} title={quest.tracked ? 'This quest’s tab comes first, with a red ribbon' : 'Put this quest’s tab first, with a red ribbon'} onClick={() => trackQuest(quest.tracked ? null : questId)}>
						{quest.tracked ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />} <span>{quest.tracked ? 'Tracked' : 'Track'}</span>
					</button>
				)}
				<Select className="lb-daily-btn lb-quest-state" aria-label="Where the quest stands" value={quest.state} onChange={(value) => setQuestState(questId, value as QuestState)}>
					{QUEST_STATES.map((state) => (
						<option key={state} value={state}>
							{STATE_NAMES[state]}
						</option>
					))}
				</Select>
				<PaperButtons />
				<button type="button" className={editing ? 'lb-daily-btn lb-daily-btn--primary lb-daily-btn--save' : 'lb-daily-btn lb-nb__tool'} aria-label={editing ? undefined : 'Edit layout'} onClick={finish}>
					{editing ? (
						'Done'
					) : (
						<>
							<Pencil size={13} aria-hidden="true" /> <span>Edit layout</span>
						</>
					)}
				</button>
				<button type="button" className="lb-daily-iconbtn lb-daily-iconbtn--box" aria-label="Delete quest" title="Delete quest" onClick={() => setDeleting(true)}>
					<Trash2 size={15} aria-hidden="true" />
				</button>
			</div>
		</header>
	)
	return (
		<QuestContext.Provider value={value}>
			<PaperProvider sheet={questSheet(questId)} page={at} pages={2} locked={editing}>
				<div className={`lb-journal lb-daily lb-quest ${editing ? 'lb-daily--editing' : 'lb-daily--clean'}`} data-panel={editor.panel} data-sheet={editing && editor.sheet ? '' : undefined} ref={root}>
					{editing && head}
					<EditorBody editor={editor} mode="quest" setup={setup} focus="" boards={boards} changed={false} onDone={finish} onDiscard={() => {}}>
						<Book at="quests" onGo={onNavigate} pages={2} page={at} onPage={onAt} onPast={go} canPast={(direction) => !!beside(direction)} numberOf={(p) => 5 + index * 2 + p} head={head} index={questTabs(all, questId)} editing={editing}>
							{(p) => (
								<Paper page={p}>
									<SheetPage page={p} {...editor.pageProps} render={(w) => <QuestWidget widget={w} />} />
								</Paper>
							)}
						</Book>
					</EditorBody>
					{deleting && (
						<DeleteDialog
							quest={quest}
							onCancel={() => setDeleting(false)}
							onDelete={() => {
								condemned.current = true
								setDeleting(false)
								onNavigate({ page: 'quests' })
							}}
						/>
					)}
				</div>
			</PaperProvider>
		</QuestContext.Provider>
	)
}

function DeleteDialog({ quest, onCancel, onDelete }: { quest: Quest; onCancel: () => void; onDelete: () => void }) {
	const first = useRef<HTMLButtonElement>(null)
	useEffect(() => first.current?.focus(), [])
	return (
		<div
			className="lb-daily-modal"
			onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
			onKeyDown={(e) => {
				if (e.key === 'Escape') onCancel()
			}}
		>
			<div className="lb-daily-modal__card" role="dialog" aria-modal="true" aria-labelledby="lb-quest-delete-title">
				<h2 id="lb-quest-delete-title">Delete “{questName(quest)}”?</h2>
				<p className="lb-daily-faint">Its objectives go with it, and everything written, taped and drawn on its pages. This can’t be undone. To keep a quest you are done with, set it to Done, Failed or Abandoned.</p>
				<div className="lb-daily-modal__foot">
					<button type="button" className="lb-daily-btn" ref={first} onClick={onCancel}>
						Cancel
					</button>
					<button type="button" className="lb-daily-btn lb-quest-delete" onClick={onDelete}>
						<Trash2 size={14} aria-hidden="true" /> Delete quest
					</button>
				</div>
			</div>
		</div>
	)
}
