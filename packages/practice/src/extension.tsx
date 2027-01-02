import { commandFromOperation, getOpenWindows, openWindow, panelCommand, type BoardPanel, type Command, type Extension } from '@lifeboard/node-kit'
import { LEARNING, rootsOn } from '@lifeboard/skill-tree'
import { Dumbbell, NotebookPen } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { startFree, FREE_WINDOW, freeMayClose } from './free'
import { openOperation, practiceOperations, skillContext } from './operations'
import { longAway, toCheck } from './assess'
import { leftLongest } from './plan'
import { endPause, pauseNow, startPause } from './pauses'
import { finish, getSession, leaveSession, openSkill, NOTE_WINDOW, REVIEW_WINDOW, SESSION_WINDOW, SKILL_WINDOW, startAssessment, startCheckUp } from './session'
import { areaOf, fields, nodeName, skillInfo, skillsInView } from './skills'
import { practiceCounts, practiceFields, practiceLog, practiceNotes, practicePauses, practiceRoutines, practiceSettings, practiceSkills } from './store'

export const PRACTICE_EXTENSION_ID = 'lifeboard.practice'
export const PRACTICE_PAGE_ID = 'practice'

const go = (path = '') => {
	window.location.hash = `#/${PRACTICE_PAGE_ID}${path && `/${path}`}`
}
const practises = () => fields().length > 0

const panel: BoardPanel = {
	id: 'practice.board',
	label: 'Practice',
	icon: Dumbbell,
	group: LEARNING,
	page: PRACTICE_PAGE_ID,
	shows: ({ editor }) => !!rootsOn(editor),
	Component: lazy(() => import('./PracticePage').then((m) => ({ default: m.PracticePanel }))),
	agentContext: () => 'beside the board: Practice, for the skills of the trees on it',
}

/** The area left longest, if one has been left long enough to assess. */
const areaToAssess = (): string =>
	[...new Set(skillsInView().map((s) => areaOf(s.nodeId)))]
		.map((area) => ({ area, away: longAway(area) ?? 0 }))
		.filter((a) => a.away > 0)
		.sort((a, b) => b.away - a.away)[0]?.area ?? ''

const commands: Command[] = [
	{ id: 'view.practice', title: 'Open Practice', group: 'Navigate', run: () => go() },
	{ id: 'view.practice-log', title: 'Open the practice log', group: 'Navigate', run: () => go('log') },
	panelCommand(panel),
	{ id: 'view.practice-skills', title: 'Open the skills you practise', group: 'Navigate', run: () => go('skills') },
	{ id: 'view.practice-before', title: 'Set what you already know', group: 'Practice', when: practises, run: () => go('skills/before') },
	{ id: 'practice.session', title: 'Practise', group: 'Practice', when: practises, run: () => openWindow(SESSION_WINDOW) },
	{ id: 'practice.review', title: 'Review what you left longest', group: 'Practice', when: practises, run: () => openWindow(REVIEW_WINDOW) },
	{ id: 'practice.free', title: 'Start free practice', group: 'Practice', when: practises, run: startFree },
	{ id: 'practice.add', title: 'Add practice to the log', group: 'Practice', when: practises, run: () => go('log/add') },
	{ id: 'practice.check-up', title: 'Start the practice check-up', group: 'Practice', when: () => practises() && toCheck(leftLongest(skillsInView())).length > 0, run: () => startCheckUp(toCheck(leftLongest(skillsInView()))) },
	{
		id: 'practice.assess',
		title: 'Assess an area you left for a while',
		group: 'Practice',
		when: () => !!areaToAssess(),
		run: () => startAssessment(areaToAssess()),
	},
	commandFromOperation(openOperation, { group: 'Practice', when: practises }),
	{ id: 'practice.pause', title: 'Start a holiday from practice', group: 'Practice', when: () => practises() && !pauseNow(), run: startPause },
	{ id: 'practice.unpause', title: 'End the holiday from practice', group: 'Practice', when: () => practises() && !!pauseNow(), run: endPause },
	{
		id: 'practice.settings',
		title: 'Change how XP counts',
		group: 'Practice',
		run: () => {
			window.location.hash = `#/settings/extensions/${PRACTICE_EXTENSION_ID}`
		},
	},
]

// Loaded when first shown: a board needs none of them.
const Page = lazy(() => import('./PracticePage'))
const SkillWindow = lazy(() => import('./SkillPanel'))
const SessionWindow = lazy(() => import('./SessionWindow'))
const ReviewWindow = lazy(() => import('./ReviewWindow'))
const FreeWindow = lazy(() => import('./FreeWindow'))
const NoteWindow = lazy(() => import('./NoteWindow'))
const Settings = lazy(() => import('./PracticeSettings'))
const SessionBar = lazy(() => import('./SessionWindow').then((m) => ({ default: m.SessionBar })))
const FreeBar = lazy(() => import('./FreeWindow').then((m) => ({ default: m.FreeBar })))

/**
 * Practice: your skill trees as things to do (docs/learning-plan.md). It has a page, windows and no node
 * types, so the server needs no part of it. The tree on a board stays the map: Practice tells it how each
 * skill stands (`TreeSource.standing`).
 */
export const practiceExtension: Extension = {
	id: PRACTICE_EXTENSION_ID,
	name: 'Practice',
	icon: Dumbbell,
	version: '0.1.0',
	author: 'Lifeboard',
	description: 'Practise the skills on your trees: graded sets that earn XP and ranks, ready-made routines, one log, and notes and recordings for each skill.',
	details: [
		'Choose a skill tree and Practice keeps a log for it. After each set you say how it went, from Missed to Effortless, and it earns XP that carries the skill from Iron to Diamond. Bronze opens the skills that grow from it. Each branch of the tree is an area with a rank of its own, from Novice to Master.',
		'An exercise can be counted in reps, seconds or metres. Then you say how many were good after each set, or give every rep one of the four answers, and each good one earns XP. A set can also hold a weight or anything else you want to keep. Warm-ups earn nothing, a max set goes on as long as you can, and several exercises can be done in turn as a circuit.',
		'A syllabus can bring exercises, with what to do and what to watch, and routines made of them. Start one as it is, or save it as your own and change every set of it. Free practice needs no routine: count reps as you go, or say afterwards which skills you used.',
		'Where a skill stands is worked out from the log, so correcting an entry corrects the skill. After a month without practice a skill begins to lose XP, never below Bronze, and it comes back faster than it was earned. A monthly check-up finds out which skills still hold. Nothing here sends reminders, and a missed day costs nothing.',
		'A tree you are already in the middle of doesn’t start from nothing. Set what you know, in the Skills list or a skill’s window, or tell the agent. The log keeps it as learnt before.',
		'A board with a skill tree has a Learning button at its top right. It opens Practice beside the board for the skills of that tree alone, and the sessions and reviews started there pick from those. The log is one log, whichever board you practise from.',
		'Switching Practice off hides its page and windows. The log and your notes stay in your vault, and the trees keep showing how each skill stands.',
	],
	nodes: [],
	pages: [{ id: PRACTICE_PAGE_ID, label: 'Practice', icon: Dumbbell, group: LEARNING, Component: Page, agentContext: () => 'page: Practice' }],
	panels: [panel],
	stores: [practiceLog, practiceSkills, practiceNotes, practiceRoutines, practiceFields, practiceSettings, practicePauses, practiceCounts],
	windows: [
		{ id: SKILL_WINDOW, title: ({ nodeId }) => nodeName(nodeId ?? ''), size: 'side', Component: SkillWindow, agentContext: ({ nodeId }) => skillContext(nodeId ?? '') },
		{ id: NOTE_WINDOW, title: () => 'Save as a Note', size: 'side', Component: NoteWindow },
		{ id: REVIEW_WINDOW, title: () => 'Review', size: 'wide', Component: ReviewWindow },
		{
			id: SESSION_WINDOW,
			title: () => (getSession()?.over ? 'Session' : getSession() ? 'Practising' : 'Practise'),
			size: 'wide',
			Component: SessionWindow,
			Minimised: () => (
				<Suspense>
					<SessionBar />
				</Suspense>
			),
			// The first close ends a session and shows what came of it. The second puts it away.
			mayClose: () => {
				const session = getSession()
				if (!session) return true
				if (session.over) leaveSession()
				else finish()
				return false
			},
		},
		{
			id: FREE_WINDOW,
			title: () => 'Free Practice',
			size: 'side',
			Component: FreeWindow,
			Minimised: () => (
				<Suspense>
					<FreeBar />
				</Suspense>
			),
			mayClose: freeMayClose,
		},
	],
	answers: [
		{
			id: 'practice.note',
			label: 'Save as a note on a skill',
			icon: NotebookPen,
			// On the skill in front, unless another is picked.
			run: (text) => openWindow(NOTE_WINDOW, { text, nodeId: getOpenWindows().filter((w) => w.id === SKILL_WINDOW).at(-1)?.params.nodeId ?? '' }),
		},
	],
	actions: [
		{
			id: 'practice.open-skill',
			label: 'Open skill',
			icon: Dumbbell,
			onBar: true,
			appliesTo: (shape) => shape.type === 'node.skill' && !!skillInfo((shape as unknown as { props: { nodeId: string } }).props.nodeId),
			run: ({ shape }) => openSkill((shape as unknown as { props: { nodeId: string } }).props.nodeId),
		},
	],
	commands,
	operations: [...practiceOperations],
	settings: { title: 'Trees and Rules', Component: () => (
		<Suspense fallback={<p className="lb-settings__hint">Loading…</p>}>
			<Settings />
		</Suspense>
	) },
}
