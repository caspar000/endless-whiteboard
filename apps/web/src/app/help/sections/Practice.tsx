import { Jump, Keys, Section, type SectionProps } from '../kit'

/**
 * Practice (packages/practice), from the user's side. No demo: it is a screen of its own, one click away
 * under Learning in the sidebar. Command names are the palette titles in its `extension.tsx`; change them together.
 */
export function Practice({ go }: SectionProps) {
	return (
		<>
			<Section title="Start with a tree">
				<p>
					Open <strong>Learning</strong> in the sidebar (or ⌘K → <em>Open Practice</em>), or{' '}
					<Jump to="learning" go={go}>
						beside a board
					</Jump>
					, and choose a{' '}
					<Jump to="skill-trees" go={go}>
						skill tree
					</Jump>
					. Every node of it that asks for a tick by hand becomes a skill to practise. The tree on your board
					stays the map and shows the rank of each skill. A node that asks you to show something to people is
					still ticked by hand, and theory becomes known by a quiz.
				</p>
				<p>
					<strong>Today</strong> holds the skills you are working on and a queue for the ones after them. You
					put skills there yourself. Nothing here is ever due, and nothing reminds you.
				</p>
			</Section>

			<Section title="A set, and what it earns">
				<p>
					You practise in sets of a minute or two. After each one, say how it went:{' '}
					<strong>Missed</strong>, <strong>Got it</strong>, <strong>Clean</strong> or{' '}
					<strong>Effortless</strong>, or press <Keys keys={['1']} /> to <Keys keys={['4']} />. An exercise
					says under each button what it means there. <Keys keys={['⌫']} /> takes the last answer back.
				</p>
				<p>
					A set earns XP, and XP carries the skill through its ranks: Iron, Bronze, Silver, Gold, Platinum
					and Diamond. <strong>Bronze</strong> opens the skills that grow from it. Got it is enough to reach
					Gold, Platinum takes Clean, and Diamond takes Effortless. A locked skill can be practised too, and
					Bronze opens it.
				</p>
				<p>
					The first set of a skill each day counts most. A skill you left for some days pays more, and so does
					practising day after day. The first day you miss costs nothing, and each one after it takes one step
					off that bonus.
				</p>
			</Section>

			<Section title="Sets you count">
				<p>
					An exercise can be counted in reps, seconds or metres. Then you say how many were good, and that
					decides the answer: nine of ten is Clean, half is Got it. Each good one earns XP. Set the number after
					the set. After a Clean one you can still call it Effortless.
				</p>
				<p>
					Or choose <em>Each rep</em> and give every rep one of the four answers as you go, by button or with
					the number keys. Each rep then earns by its own answer, so a clean rep pays more than one you just
					got. The set is Clean when nine of ten reps were clean or better. Click a finished set to correct it.
				</p>
				<p>
					A set can hold a weight or anything else you want to keep, and starts with what you did last time.
					Warm-ups earn nothing, a max set goes on as long as you can, and a circuit takes several exercises in
					turn. Choose all of this for each set with <em>Edit sets</em> in a routine. The session shows one set at
					a time or the whole list.
				</p>
			</Section>

			<Section title="Routines">
				<p>
					<strong>Practise</strong> (⌘K → <em>Practise</em>) shows the routines a syllabus came with, for the
					skills you are at. Start one as it is, or press <em>Save to your routines</em> and change your copy.
					You can also make one of your own: pick skills, how many sets and how long.
				</p>
				<p>
					The step called <strong>Revise what you left longest</strong> is filled in for you. It says how many
					days it has been for each skill, and you can swap any of them. A step can show a clip, a book page
					or a picture beside what to do.
				</p>
				<p>
					The session stays open while you go to a board or another page. Minimise it and it becomes a small
					bar with its timer. If you close or reload the tab, it waits for you, paused. The speaker at the top
					turns the sounds off.
				</p>
				<p>
					<strong>Free practice</strong> (⌘K → <em>Start free practice</em>) only runs a timer. When you stop,
					pick the skills you used and say how each one went, write a note, or both.
				</p>
			</Section>

			<Section title="Areas">
				<p>
					Each branch of a tree is an area with a rank from the average of its skills: Novice, Apprentice,
					Journeyman, Adept, Expert and Master. Click the branch on a board to see it, with what is in
					reach now.
				</p>
			</Section>

			<Section title="Fading, and coming back">
				<p>
					Nothing happens to a skill for the first month you leave it. Then it slowly loses XP, and after
					about half a year it drops a rank. It never drops below Bronze, so nothing it opened locks again.
					XP you lost comes back three times as fast.
				</p>
				<p>
					Once a month Practice offers a <strong>check-up</strong>: one set each of the five skills you left
					longest. A skill that holds gets its XP back and fades more slowly from then on, and one that slipped
					fades faster. <em>Not now</em> puts it away for a month.
				</p>
				<p>
					After a long time away, <strong>assess an area</strong> (⌘K → <em>Assess an area you left for a
					while</em>). It starts at your highest rank and steps down until it finds the one you still hold.
					Then it suggests which skills to move down. Nothing moves unless you accept it.
				</p>
				<p>
					<strong>Review</strong> (⌘K → <em>Review what you left longest</em>) puts together 10, 20 or 40
					minutes of unlocked skills. Pick physical skills, theory or both, and swap any of them. Theory asks
					its{' '}
					<Jump to="flashcards" go={go}>
						flashcards
					</Jump>
					, or is said from memory when it has none.
				</p>
				<p>
					Going away? Turn on <em>On holiday</em> in{' '}
					<strong>Settings → Extensions → Practice</strong> (⌘K → <em>Start a holiday from practice</em>) and
					nothing fades until you are back. A holiday you forgot to write down can be added afterwards.
				</p>
			</Section>

			<Section title="What you already know">
				<p>
					A tree you are in the middle of doesn’t have to start from nothing. Press{' '}
					<strong>Set what you know</strong> in the Skills list (⌘K → <em>Set what you already know</em>) and
					pick a rank for each skill. Theory can be known and a performance done. The same list is in a skill’s
					window under <em>Learnt before you logged it</em>, where one more click opens the skills it builds
					on.
				</p>
				<p>
					The log keeps this as <strong>Learnt before</strong>. A skill fades from the day it was set, so
					change the day there if you haven’t touched it in a while. To take one back, pick <em>Not set</em>,
					or delete it from the log.
				</p>
			</Section>

			<Section title="A skill">
				<p>
					Click a node of a tree on a board, or use ⌘K → <em>Open a skill to practise</em>. Its window
					opens on the right with its rank and XP, its exercises, where to learn it, its flashcards, the skills
					around it, and your own notes, photos and videos. You can edit the description and the test. A skill
					with no exercise of its own is practised by its test.
				</p>
			</Section>

			<Section title="Exercises in a syllabus">
				<p>
					Exercises and routines are written in a{' '}
					<Jump to="syllabus" go={go}>
						syllabus
					</Jump>
					, so any subject can have them. <code>syllabi/balisong_unified.yaml</code> in the repo has five
					modules to copy from.
				</p>
			</Section>

			<Section title="Changing the numbers">
				<p>
					All the numbers above are in <strong>Settings → Extensions → Practice</strong>, under{' '}
					<em>Advanced</em> (⌘K → <em>Change how XP counts</em>). A change scores your whole log again, and you
					see which skills would move before you save it. Changing a number back undoes it.
				</p>
			</Section>

			<Section title="With the agent">
				<p>
					Tell{' '}
					<Jump to="agent" go={go}>
						the agent
					</Jump>{' '}
					what you did, for example “20 minutes on the pass, two clean sets and one I missed”, and it writes
					that in the log. Tell it what you could already do, for example “I have everything in Grips at Silver, and
					I know the theory”, and it sets those skills in one go once you accept. Ask where a skill stands, or
					to put one in your queue. Press ✦ in a skill’s window to ask about that skill. A description, a test
					or a drill it writes is a proposal that waits for you to accept it.
				</p>
			</Section>

			<Section title="The log">
				<p>
					Everything you do goes into one log (⌘K → <em>Open the practice log</em>). Add practice you did away
					from the app with <em>Add practice</em>, on the day you did it. You can edit or delete any entry,
					and the skills in it are worked out again from what is left. The agent can delete entries too, by day or
					by skill, once you accept its list of them. A set keeps the length its exercise had when you logged it. If
					that length was wrong, ask the agent to recalculate your sets: it shows what would change first.
				</p>
			</Section>
		</>
	)
}
