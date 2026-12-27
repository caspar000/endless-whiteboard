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
					. Every node of it that asks for a tick by hand becomes a skill to practise, and the text of that
					tick becomes its test. The tree on your board stays the map: it shows how many passes each skill
					has. A node that asks you to show something to people is still ticked by hand, and theory becomes
					known by a quiz.
				</p>
				<p>
					<strong>Today</strong> holds the skills you are working on and a queue for the ones after them. You
					put skills there yourself. Nothing here is ever due, and nothing reminds you.
				</p>
			</Section>

			<Section title="Passes">
				<p>
					A <strong>cold test</strong> is the first ten tries of the day, before any warm-up. Nine clean ones
					are a pass, and a skill can earn one pass a day. Three passes unlock it, five make it solid and ten
					make it mastered. Between passes you wait longer each time: a day, three days, a week, two weeks,
					and on up to 90 days. Fewer than five clean takes one pass away. A skill once unlocked never locks
					again.
				</p>
				<p>
					<strong>Test out</strong> on a locked skill lets you take its test before the skills under it are
					done. One pass there and you can work on it as if they were. To change any of these numbers, go to{' '}
					<strong>Settings → Extensions → Practice</strong> (⌘K → <em>Change how passes count</em>). They apply
					to everything you have logged, so changing one back undoes it.
				</p>
			</Section>

			<Section title="What you already know">
				<p>
					A tree you are in the middle of doesn’t have to start from nothing. Press{' '}
					<strong>Set what you know</strong> in the Skills list (⌘K → <em>Set what you already know</em>) and
					pick how far each skill is: a pass or two, unlocked, solid or mastered. Theory can be known, a tier
					test passed and a performance done. The same list is in a skill’s window under{' '}
					<em>Learnt before you logged it</em>, where one more click unlocks the skills it builds on.
				</p>
				<p>
					The log keeps this as <strong>Learnt before</strong>. A skill fades from the day it was set, so
					change the day there if you haven’t touched it in a while. Later tests count on from it. To take one
					back, pick <em>Not set</em>, or delete it from the log.
				</p>
			</Section>

			<Section title="A session">
				<p>
					<strong>Practise</strong> (⌘K → <em>Practise</em>) plans 10, 20 or 40 minutes from what you are
					working on, cold tests first. Reorder, remove or add steps before you start, and save the plan as a
					routine to use it again. Each step has its own timer. In a test, mark every try with{' '}
					<Keys keys={['C']} /> for clean or <Keys keys={['X']} /> for not, or count them yourself and enter
					the number.
				</p>
				<p>
					The session stays open while you go to a board or another page. Minimise it and it becomes a small
					bar with its timer. If you close or reload the tab, it waits for you, paused.
				</p>
				<p>
					<strong>Free practice</strong> (⌘K → <em>Start free practice</em>) only runs a timer. Add the skills
					you touched, a note, or both, when you stop.
				</p>
			</Section>

			<Section title="Fading and reviews">
				<p>
					A skill you leave alone pales on its tree and in every list. It never locks again. The more passes it
					has, the more slowly it fades, and practising a mastered skill also freshens the ones it builds on.
				</p>
				<p>
					<strong>Review</strong> (⌘K → <em>Review what has faded</em>) puts together 10, 20 or 40 minutes of
					unlocked skills, the most faded first. Pick physical skills, theory or both, swap any of them, and
					start. A physical skill gets a cold test. Theory asks its{' '}
					<Jump to="flashcards" go={go}>
						flashcards
					</Jump>
					, or is said from memory when it has none. Reviews only happen when you open one.
				</p>
				<p>
					Going away? Turn on <em>On holiday</em> in{' '}
					<strong>Settings → Extensions → Practice</strong> (⌘K → <em>Start a holiday from practice</em>) and
					nothing fades until you are back. A holiday you forgot to write down can be added afterwards.
				</p>
			</Section>

			<Section title="Tier tests">
				<p>
					A <strong>keystone</strong> node that needs other skills ends a tier. Its test picks three of those
					skills at random, and each takes nine clean of ten, cold. Passing it opens what comes after. You can
					take it before the tier is done, to test out of all of it, or mark the keystone done yourself.
				</p>
			</Section>

			<Section title="A skill">
				<p>
					Double-click a node of a tree on a board, or use ⌘K → <em>Open a skill to practise</em>. Its window
					opens on the right with what it is, its passes and last results, what counts as clean, where to learn
					it, its flashcards and drill, the skills around it, and your own notes, photos and videos. You can
					edit the description, the test and the drill. <em>Show me this more often</em> moves it forward when
					a session is planned.
				</p>
				<p>
					A pillar, or the middle of a tree, has nothing to tick by hand. Its window shows how many of the
					skills that grow from it are unlocked, which are in reach now, and the sources that teach them.
				</p>
			</Section>

			<Section title="With the agent">
				<p>
					Tell{' '}
					<Jump to="agent" go={go}>
						the agent
					</Jump>{' '}
					what you did, for example “20 minutes on the pass, nine clean of my first ten”, and it writes that
					in the log. Tell it what you could already do, for example “I have everything in Grips solid, and I know the
					theory”, and it sets those skills in one go once you accept. Ask where a skill stands, or to put one in your queue. Press ✦ in a skill’s window to
					ask about that skill. A description, a test or a drill it writes is a proposal that waits for you to accept it.
				</p>
			</Section>

			<Section title="The log">
				<p>
					Everything you do goes into one log (⌘K → <em>Open the practice log</em>). Add practice you did away
					from the app with <em>Add practice</em>, on the day you did it. You can edit or delete any entry,
					and the skills in it are worked out again from what is left.
				</p>
			</Section>
		</>
	)
}
