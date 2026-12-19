import { useValue } from '@lifeboard/canvas'
import { useMemo } from 'react'
import { journalErrands, journalQuests, questName, questsInOrder, trackedQuest } from './quests'
import type { SheetNav } from './route'

/** The quests, all of them in the notebook's order too, and the errands. */
export function useQuests() {
	const quests = useValue('lifeboard:journal-quests-value', () => journalQuests.get(), [])
	const errands = useValue('lifeboard:journal-errands-value', () => journalErrands.get(), [])
	return { quests, errands, all: useMemo(() => questsInOrder(quests), [quests]) }
}

/** The ribbon to the tracked quest, when there is one. At the quest itself (`here`) it only marks it. */
export function useRibbon(onNavigate: SheetNav['onNavigate'], here?: string) {
	const { quests } = useQuests()
	const tracked = trackedQuest(quests)
	return tracked && { label: `Tracked: ${questName(tracked)}`, go: () => tracked.questId !== here && onNavigate({ page: 'quest', quest: tracked.questId }) }
}
