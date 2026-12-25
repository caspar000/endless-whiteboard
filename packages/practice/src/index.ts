/**
 * `@lifeboard/practice`: practising the skills of a tree, as an extension with a page and windows of its
 * own. It reaches the host only through node-kit's barrel, and the trees through the skill tree's.
 */
import { minimiseWindow, openWindow } from '@lifeboard/node-kit'
import { registerTreeSource } from '@lifeboard/skill-tree'
import { getSession, SESSION_WINDOW } from './session'
import { checkDay, standing } from './skills'

// A practised node shows its passes and how faded it is. At module load, like the syllabus's source, so a
// board shows it whichever loads first.
registerTreeSource({ id: 'practice', standing })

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
