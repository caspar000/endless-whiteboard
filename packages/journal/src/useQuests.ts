import { useValue } from '@lifeboard/canvas'
import { useMemo } from 'react'
import { journalErrands, journalQuests, questsInOrder } from './quests'

/** The quests, all of them in the notebook's order too, and the errands. */
export function useQuests() {
	const quests = useValue('lifeboard:journal-quests-value', () => journalQuests.get(), [])
	const errands = useValue('lifeboard:journal-errands-value', () => journalErrands.get(), [])
	return { quests, errands, all: useMemo(() => questsInOrder(quests), [quests]) }
}
