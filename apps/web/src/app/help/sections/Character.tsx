import { Jump, Section, type SectionProps } from '../kit'

/**
 * Character (packages/character), from the user's side. No demo: it is a screen of its own, one click away
 * in the sidebar. Command names are the palette titles in its `extension.tsx`; change them together.
 */
export function Character({ go }: SectionProps) {
	return (
		<>
			<Section title="You, as a character sheet">
				<p>
					Open <strong>Character</strong> in the sidebar (or ⌘K → <em>Open Character</em>). It shows each area
					of your life as a letter, on one chart. The chart can show every attribute or only your groups. Click
					a name to see what is behind it.
				</p>
				<p>
					The letters go by how you compare with people who do the same thing. <strong>D</strong> is better
					than 20% of them, <strong>C</strong> than half, <strong>B</strong> than 80%, <strong>A</strong> than
					95%, <strong>S</strong> than 99% and <strong>SS</strong> than 99.9%. <strong>SSS</strong> is close to the
					best in the world. Under D it is an E. The number beside a letter is the same thing from 0 to 100.
				</p>
			</Section>

			<Section title="Results">
				<p>
					Press <strong>Add a result</strong> (⌘K → <em>Add a result</em>) and type what you did: a lift, a
					5 km time, a jump, your reaction time, a chess rating, or the three numbers from your scale. It is
					compared with a published table for your sex, age and body weight, and you see the letter before
					you save. The page names the table and the people in it.
				</p>
				<p>
					An attribute takes the best of its results, so one sport is enough for Cardio. Muscular Strength is
					the average of chest, back, shoulders, arms, core and legs, leaving out those with nothing yet.
				</p>
				<p>
					After 30 days a result starts to fade. By six and a half months it is at the start of its letter,
					then it drops a letter for each six and a half months more, never below D. A new result brings it back.
				</p>
			</Section>

			<Section title="Skill trees">
				<p>
					For most of the mental side, and for things like balance or coordination, there is no table. Those go
					by your{' '}
					<Jump to="skill-trees" go={go}>
						skill trees
					</Jump>
					. Open an attribute and connect a tree you{' '}
					<Jump to="practice" go={go}>
						practise
					</Jump>
					, one of its areas, or one skill with what grows from it. Its rank becomes the letter: Novice is E,
					Apprentice D, Journeyman C, Adept B, Expert A and Master S. The page calls this an{' '}
					<strong>estimate</strong>.
				</p>
				<p>
					<strong>Mainly</strong> means it can set the score, <strong>A little</strong> that it only adds some.
					Nothing counts until you connect it. As soon as an attribute has a result, the result counts and the
					trees wait.
				</p>
				<p>
					Turn on <em>Count sets logged in Practice</em> for an attribute and your logged lifts and reps become
					results by themselves, when the exercise says what it measures.
				</p>
			</Section>

			<Section title="Your own attributes and views">
				<p>
					The pencil at the top (⌘K → <em>Change the groups and attributes of Character</em>) lets you add,
					rename, move and remove attributes and groups. Practical starts empty, because what belongs there is
					yours to say. A <strong>view</strong> groups the same attributes another way: My Pillars and D&amp;D
					are there, and you can copy one to make your own.
				</p>
				<p>
					A star marks what you focus on and doesn’t change any score. For something no table covers, add a
					measure of your own in the settings. It keeps a history without a letter.
				</p>
			</Section>

			<Section title="Settings">
				<p>
					<strong>Settings → Extensions → Character</strong> (⌘K → <em>Change how character scores count</em>)
					holds your sex, date of birth and height, which the tables need. You can also count empty attributes as
					0, show your best ever instead of where you are now, and set a target letter for each attribute.
				</p>
			</Section>

			<Section title="With the agent">
				<p>
					Tell{' '}
					<Jump to="agent" go={go}>
						the agent
					</Jump>{' '}
					“I ran 5 km in 24:10” or “connect my kendo tree to agility, a little”, and it shows you the change to
					accept. It can read the whole page, correct results and arrange attributes and views. Neither of you can
					type a score in: it is always worked out.
				</p>
			</Section>
		</>
	)
}
