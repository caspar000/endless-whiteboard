import { commandFromOperation, defineOperation, fail, ok, openWindow, type Command, type Extension } from '@lifeboard/node-kit'
import { asksForTick } from '@lifeboard/skill-tree'
import { Dumbbell } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { startFree, FREE_WINDOW, freeMayClose } from './free'
import { endPause, pauseNow, startPause } from './pauses'
import { finish, getSession, leaveSession, openSkill, REVIEW_WINDOW, SESSION_WINDOW, SKILL_WINDOW } from './session'
import { fields, nodeName, practisedSkills } from './skills'
import { practiceFields, practiceLog, practiceNotes, practicePauses, practiceRoutines, practiceSettings, practiceSkills } from './store'

export const PRACTICE_EXTENSION_ID = 'lifeboard.practice'
export const PRACTICE_PAGE_ID = 'practice'

const go = (path = '') => {
	window.location.hash = `#/${PRACTICE_PAGE_ID}${path && `/${path}`}`
}
const practises = () => fields().length > 0

/** Every practised skill by name, with its id after it when two share one. */
export function skillChoices(): { label: string; nodeId: string }[] {
	const skills = [...practisedSkills().values()]
	const count = new Map<string, number>()
	for (const s of skills) count.set(s.name, (count.get(s.name) ?? 0) + 1)
	return skills.map((s) => ({ nodeId: s.nodeId, label: count.get(s.name)! > 1 ? `${s.name} (${s.nodeId})` : s.name }))
}

/** A practised skill by its label, its name or its id. */
export const findSkill = (asked: string): string | undefined => {
	const want = asked.trim()
	const all = skillChoices()
	return (practisedSkills().has(want) ? want : undefined) ?? (all.find((s) => s.label === want) ?? all.find((s) => s.label.toLowerCase() === want.toLowerCase()))?.nodeId
}

const openOperation = defineOperation({
	id: 'practice.skill.open',
	title: 'Open a skill to practise',
	description: 'Opens the window of a skill the person practises: its passes, test, drill, notes and recordings.',
	params: { skill: { type: 'string', description: 'The skill, by name or node id.', required: true, liveChoices: () => skillChoices().map((s) => s.label) } },
	readOnly: true,
	run: async (_ctx, { skill }) => {
		const nodeId = findSkill(skill)
		if (!nodeId) return fail(`No practised skill "${skill}".`)
		openSkill(nodeId)
		return ok({ opened: nodeId, name: nodeName(nodeId) })
	},
})

const commands: Command[] = [
	{ id: 'view.practice', title: 'Open Practice', group: 'Navigate', run: () => go() },
	{ id: 'view.practice-log', title: 'Open the practice log', group: 'Navigate', run: () => go('log') },
	{ id: 'view.practice-skills', title: 'Open the skills you practise', group: 'Navigate', run: () => go('skills') },
	{ id: 'practice.session', title: 'Practise', group: 'Practice', when: practises, run: () => openWindow(SESSION_WINDOW) },
	{ id: 'practice.review', title: 'Review what has faded', group: 'Practice', when: practises, run: () => openWindow(REVIEW_WINDOW) },
	{ id: 'practice.free', title: 'Start free practice', group: 'Practice', when: practises, run: startFree },
	{ id: 'practice.add', title: 'Add practice to the log', group: 'Practice', when: practises, run: () => go('log/add') },
	commandFromOperation(openOperation, { group: 'Practice', when: practises }),
	{ id: 'practice.pause', title: 'Start a holiday from practice', group: 'Practice', when: () => practises() && !pauseNow(), run: startPause },
	{ id: 'practice.unpause', title: 'End the holiday from practice', group: 'Practice', when: () => practises() && !!pauseNow(), run: endPause },
	{
		id: 'practice.settings',
		title: 'Change how passes count',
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
	description: 'Practise the skills on your trees: cold tests, timed sessions, one log, and notes and recordings for each skill.',
	details: [
		'Choose a skill tree and Practice keeps a log for it. A skill’s first ten tries of the day are its cold test, and nine clean ones are a pass. Three passes unlock a skill, five make it solid and ten mastered, with more days between them each time. All of these numbers can be changed.',
		'A session is built from what you are working on and what has faded most. Change it before you start, save it as a routine, or practise freely and write down afterwards what you played.',
		'Where a skill stands is worked out from the log, so correcting an entry corrects the skill. A skill you leave fades on its tree and never locks again. Nothing here reminds you, counts days in a row or gives points.',
		'Switching Practice off hides its page and windows. The log and your notes stay in your vault, and the trees keep showing how each skill stands.',
	],
	nodes: [],
	pages: [{ id: PRACTICE_PAGE_ID, label: 'Practice', icon: Dumbbell, Component: Page }],
	stores: [practiceLog, practiceSkills, practiceNotes, practiceRoutines, practiceFields, practiceSettings, practicePauses],
	windows: [
		{ id: SKILL_WINDOW, title: ({ nodeId }) => nodeName(nodeId ?? ''), size: 'side', Component: SkillWindow },
		{ id: REVIEW_WINDOW, title: () => 'Review', size: 'wide', Component: ReviewWindow },
		{
			id: SESSION_WINDOW,
			title: () => (getSession()?.done ? 'Session' : getSession() ? 'Practising' : 'Practise'),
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
				if (session.done) leaveSession()
				else finish()
				return false
			},
		},
		{
			id: FREE_WINDOW,
			title: () => 'Free practice',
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
	actions: [
		{
			id: 'practice.open-skill',
			label: 'Open skill',
			icon: Dumbbell,
			onBar: true,
			appliesTo: (shape) => shape.type === 'node.skill' && asksForTick(((shape as { props?: { requires?: string } }).props?.requires ?? '')),
			run: ({ shape }) => openSkill((shape as unknown as { props: { nodeId: string } }).props.nodeId),
		},
	],
	commands,
	operations: [openOperation],
	settings: { title: 'Trees and rules', Component: () => (
		<Suspense fallback={<p className="lb-settings__hint">Loading…</p>}>
			<Settings />
		</Suspense>
	) },
}
