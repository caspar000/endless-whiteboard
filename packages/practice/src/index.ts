/**
 * `@lifeboard/practice`: practising the skills of a tree, as an extension with a page and windows of its
 * own. It reaches the host only through node-kit's barrel, and the trees through the skill tree's.
 */
import { isExtensionEnabled, minimiseWindow, openWindow } from '@lifeboard/node-kit'
import { registerTreeSource } from '@lifeboard/skill-tree'
import { PRACTICE_EXTENSION_ID } from './extension'
import { getSession, openSkill, SESSION_WINDOW } from './session'
import { areaRing, checkDay, skillInfo, standing } from './skills'

// A practised node shows its rank and how faded it is. At module load, like the syllabus's source, so a
// board shows it whichever loads first.
registerTreeSource({
	id: 'practice',
	standing,
	area: areaRing,
	open: (nodeId) => {
		if (!isExtensionEnabled(PRACTICE_EXTENSION_ID) || !skillInfo(nodeId)) return false
		openSkill(nodeId)
		return true
	},
})

if (typeof window !== 'undefined') {
	setInterval(checkDay, 60_000)
	// A laptop opened in the morning runs no timer overnight.
	document.addEventListener('visibilitychange', checkDay)
}

// A session a reload interrupted waits on its bar, paused.
if (getSession()) {
	openWindow(SESSION_WINDOW)
	minimiseWindow(SESSION_WINDOW)
}

export { practiceExtension } from './extension'
export { dayOf, daysBetween, isDay, sayAgo, sayDay, sayOn, type Day } from './days'
export { findSkill, skillChoices } from './operations'
export { NumberField } from './NumberField'
export { Choice, IconButton, Remove, SkillMark, SkillPicker, SkillRow } from './parts'
export { AREA_RANKS, sayQuiz, type LogEntry, type LogItem, type SkillRecord } from './rules'
export { openSkill } from './session'
export { aboutOf, areasToPick, chooseField, howFar, missingFor, nodeName, practisedSkills, rankedIn, recordOf, skillInfo, skillLabel, skillState, today, type HowFar } from './skills'
export { editSkill, practiceFields, practiceLog, skillNotes, type WrittenBy } from './store'
export { registerTheory, type TheoryPart } from './theory'
