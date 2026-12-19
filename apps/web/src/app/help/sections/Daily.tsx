import { Section, type SectionProps } from '../kit'

/**
 * The journal (quests, the daily page, DARK-17, and the weekly and monthly reviews), from the user's side.
 * No demo: it is a screen of its own, one click away in the sidebar. Command names are the palette titles
 * in the journal's `extension.tsx`; change them together.
 */
export function Daily(_props: SectionProps) {
	return (
		<>
			<Section title="The notebook">
				<p>
					<strong>Journal</strong> in the sidebar (or ⌘K → <em>Open today’s daily page</em>) opens a
					notebook in a tab of its own, beside the boards’. It lies open at two facing pages, and on a phone
					at one. The tabs on its left edge go to your <strong>Quests</strong>, to today’s page, to this
					week’s review, to this month’s and to your life in weeks. The ones on its right edge are the pages
					next to this one: the week’s days, the month’s weeks, the year’s months or your quests. In a narrow
					window both are rows over the pages. <kbd>←</kbd> and <kbd>→</kbd>, or the
					arrows at the pages’ lower corners, turn the page. It is kept in your vault, so it follows you to
					every device.
				</p>
				<p>
					Click any empty paper to write there. Writing sits on the dots and belongs to that page alone.
					Point at it for its handles: one to move it, one for its width, and an × to remove it.
				</p>
				<p>
					<strong>Picture</strong>, beside the pages, tapes a picture to the page; you can also drop one on the
					paper or paste it. Press a picture to move it, change its size, write a caption or see it full
					size. <strong>Draw</strong> brings out the pens: six inks, three nibs, an eraser that takes out
					whole strokes, and Undo. Draw with a pen, a finger or the mouse. Once you have used a pen, a
					finger scrolls the page instead.
				</p>
			</Section>

			<Section title="Quests">
				<p>
					A <strong>quest</strong> is something to keep track of that doesn’t fit a syllabus or a skill tree:
					finding a flat, repairing a bicycle. Quests are apart from the rest of the journal. Nothing of them
					shows on a day or in a review, and nothing from those shows here.
				</p>
				<p>
					The <strong>Quests</strong> tab (⌘K → <em>Open quests</em>) opens the contents: your main and
					side quests on the left, each with how far it is and what comes next, and your errands and
					finished quests on the right. Start one with <em>New main quest</em>, <em>New side quest</em> or ⌘K →{' '}
					<em>New quest</em>.
				</p>
				<p>
					Every quest has two pages of its own. The left one has its title, what it is about, its objectives
					and its reward, and the right one is open paper. Add objectives as you learn them, and mark one as{' '}
					<em>optional</em> to leave it out of the count. A ticked objective stays, crossed out with its date.
					Ticking the last one doesn’t finish the quest: you do, by setting it to <em>Done</em>,{' '}
					<em>Failed</em> or <em>Abandoned</em> beside its pages. It keeps its pages, with a stamp on them, and
					setting it back to <em>Active</em> takes it up again. Turning the page goes to the next quest.{' '}
					<strong>Edit layout</strong> moves its parts around, for that quest alone.
				</p>
				<p>
					<strong>Track</strong> puts one quest’s tab first, with a red ribbon on it (⌘K → <em>Open the tracked quest</em>).
				</p>
				<p>
					An <strong>errand</strong> is one line (⌘K → <em>New errand</em>). Tick it and it stays crossed out
					until you leave the page, and then it is in the <strong>Archive</strong> with the day it was done.
					Untick it there to bring it back. The archive also has every finished quest.
				</p>
			</Section>

			<Section title="A page a day">
				<p>
					A day has two facing pages, with the week’s days as tabs on the right. The arrows and{' '}
					<strong>Today</strong> move between days, and each day’s tab shows its focus and how much of it is done.
				</p>
				<p>
					The pages are built from widgets, as a dashboard is, with open paper wherever there is none. After <strong>Edit layout</strong>,
					the Library on the left holds them, grouped by what they are for: drag one onto a free cell, or
					press <em>Add</em> to put it in the first gap. A widget already on the page says <em>On page</em>;
					press that to select it, and Add still puts another on the page. Drag a widget by its grip to move
					it, and drag its bottom edge (or use the Inspector) to
					change its height. Select one to change it in the Inspector on the right, drawn as the Library is:{' '}
					<em>Contents</em> holds its template and tasks, <em>Layout</em> a map of the page with its height
					and arrows that move it a cell at a time, and <em>Look</em> its name, icon grid and heading.{' '}
					<em>Remove from layout</em> stays at the bottom, and asks first.
				</p>
				<p>
					On a narrower window the page has one panel beside it, and a switch over it picks the Library or
					the Inspector. On a phone the editing bar is along the bottom: the switch, and{' '}
					<strong>Save…</strong> (or <strong>Done</strong>). The Library or the Inspector comes up over the
					lower half of the page, and tapping a widget brings up its Inspector.
				</p>
				<p>
					What you change on a page is that page’s until you save it. <strong>Save…</strong> asks, as a
					calendar does about a repeating event: <em>Only this page</em> keeps the change on that day
					alone, and <em>This and all future pages</em> carries it to that day and every page after it,
					days changed on their own included. Earlier pages never change. Moving to another day with
					changes not saved asks the same question first, and <em>Discard changes</em> puts the page
					back as it was.
				</p>
			</Section>

			<Section title="Blocks, icon tasks and templates">
				<p>
					An <strong>icon task</strong> is a recurring task drawn as a tile you cross out: brushing teeth,
					a shower, an album. Make them in the Library’s <em>Icon tasks</em> section, where pressing one opens it to rename it,
					give it an icon or see the templates it is in. In the icon picker, the{' '}
					<em>Activities</em> tab holds sport pictograms (swimming, kendo, weightlifting) and <em>Everyday</em>{' '}
					things done around the day (a toothbrush, laundry, the bins). A{' '}
					<strong>block template</strong> (MORNING, HABITS, EVENING) is a set of icon tasks with a checklist
					under them, either one optional, made once and put on any page. A block follows its template until
					you change its tasks on a page in the Inspector: from then on they are that block’s own, and{' '}
					<em>Reset to template</em> undoes it. To change a template itself, press it in the Library’s{' '}
					<em>Templates</em> section (or press <em>Edit template</em> in the Inspector): its editor shows the
					block as it looks, switches its icon tasks on and off, orders them and holds its checklist, and the
					change reaches every block that follows it at once. The arrow at the top goes back to the list.
					Deleting a template leaves its blocks as they were,
					and <em>Save as template</em> makes one from a block’s own tasks.
				</p>
				<p>
					A block’s icons sit on a grid that fills the room its checklist leaves, and grow or shrink with
					the block. Set its rows and columns on the Inspector’s <em>Look</em> tab (2 × 4, 1 × 4, 2 × 2), or leave them on Auto
					for the largest tiles that fit. Turn off <em>Show the heading</em> to fit a row of icons into a
					single row of the page.
				</p>
				<p>
					The <strong>Tasks</strong> widget is the day’s own checklist. What you leave unticked shows on the
					next page, marked with the day it was first written; turn that off in the journal’s settings.
				</p>
			</Section>

			<Section title="Cycles and the focus of the day">
				<p>
					The <strong>areas</strong> you rotate through (Music, Game dev, Art…) and the{' '}
					<strong>cycles</strong> made of them (W1: Music &amp; Game dev) are your own. Add, rename,
					recolour, reorder or delete them in <strong>Settings → Extensions → Journal</strong> (⌘K →{' '}
					<em>Edit journal areas and week cycles</em>, or <em>Edit areas and cycles</em> under the cycle
					picker beside a day). The same editor is in the Inspector’s page settings while you edit a layout
					with no
					widget selected: <em>Areas</em> holds the areas and the kinds of fast, <em>Week</em> the cycles, and{' '}
					<em>Numbers</em> the numbers you track. A cycle is any set of areas, so W4: Kendo &amp; Rest is a
					new cycle with those two picked. Pick each week’s cycle by hand beside its days or its review; it never moves
					on by itself. A week’s days take its areas in turn, unless its evenings
					were planned in the review, and the page header changes one day’s focus.{' '}
					<strong>Focus of the day</strong> shows that area’s tasks, the ones every day of it has and the
					day’s own.
				</p>
			</Section>

			<Section title="Physical, fasting, and the daily pick">
				<p>
					<strong>Physical</strong> holds icon tasks, the numbers you track (weight, pages read, any you
					add, each optional), what kind of fast the day was, and a food log: take or choose a photo and
					it is kept with the time it was taken, shrunk to a size that is quick to load. Tap a photo to see it
					full size.
				</p>
				<p>
					<strong>Fasting</strong> times a fast on a ring that fills as it goes, from light blue to deep
					violet through the stages of a fast (fed, early fast, fat mobilization, ketones rising, ketosis,
					deep ketosis), with the stage you are in under the time. Press <em>Start fast</em> on today’s page and{' '}
					<em>End fast</em> when you eat; pressed late, tap the start time to put it right (a time later than
					now means yesterday). The goal is the widget’s, set in the Inspector: the ring fills once over a goal
					under a day, and once a day for a longer one, with a mark where the goal falls. A fast is kept on the
					page of the day it began, and the next day’s page shows it too while it runs.
				</p>
				<p>
					The <strong>daily pick</strong> draws one thing a day from any list a randomizer could use, such
					as a backlog of albums, and draws the same one on every device. Each day’s is drawn the day before,
					and today’s widget names tomorrow’s, so its album can be downloaded the evening before.{' '}
					<em>Another one</em> draws again, never something drawn in the 30 days before or on the day after,
					or already stamped. To choose one yourself, say an album you heard apart from the draw, search the
					list in the Inspector. Liked, Disliked and Unsure are kept
					on the page, and filed on the board you choose to save to, as a randomizer’s stamps there are, so
					its rankings and randomizers count them. Choosing a list that belongs to a board saves to that
					board. Write a one-line impression under it, and the review gathers them.
				</p>
			</Section>

			<Section title="The weekly review">
				<p>
					The <strong>Week</strong> tab opens this week’s review (⌘K →{' '}
					<em>Open this week’s review</em>, or <em>Weekly review</em> on the daily page).{' '}
					<strong>All weeks</strong> lists every week newest first (⌘K → <em>Open all weekly reviews</em>):
					its cycle, how much of its habits was done, the first thing you wrote about it, and whether it was
					reviewed. The review day, Sunday unless you change it, is when it is due, and has a star on its tab.
				</p>
				<p>
					The review is four pages built from widgets, as the daily page is. <strong>Next week</strong>{' '}
					sets the coming week’s cycle and what each evening goes to, picked from a list.{' '}
					<strong>Weekly tasks</strong> takes next week’s tasks and lists what this week leaves behind
					to keep or drop: its own tasks not done, and day tasks carried for a week or more. The rest
					is gathered from the daily pages: a habit grid whose rows you choose, each with a target, a
					total and its last four weeks, the week’s numbers against the week before, your log lists,
					creative progress per area, your own reflection questions and the week’s picks with their
					impressions. Next week warns when an area has had too few of the last weeks’ evenings; the
					whole rotation check is in the monthly review. The answer to the last question comes
					back at the top of the next week’s reflection with <em>Did it</em>, <em>Partly</em> and{' '}
					<em>No</em>, and an area’s goal left empty shows what you wrote as its next a week before.{' '}
					<strong>Finish review</strong> marks the week as reviewed in the list; it can still be changed,
					and <em>Reopen</em> takes the mark off.
				</p>
				<p>
					<strong>Edit layout</strong> works as on the daily page: the Library adds a widget, a click
					selects one, and the Inspector changes what it shows, its place and its height.{' '}
					<strong>Save…</strong> asks the same question too: <em>Only this review</em>, or{' '}
					<em>This and all future reviews</em>. Reviews from before a change keep the layout and the
					questions they were written with.
				</p>
			</Section>

			<Section title="The monthly review">
				<p>
					The <strong>Month</strong> tab opens this month’s review (⌘K →{' '}
					<em>Open this month’s review</em>), and <strong>All months</strong> lists them, newest first (⌘K →{' '}
					<em>Open all monthly reviews</em>). A week belongs to the month its Thursday is in, so
					every week is in one month and a month has four or five.
				</p>
				<p>
					The monthly review is a review of the weekly ones, on a page built the same way.{' '}
					<strong>The weeks</strong> puts them side by side: each week’s cycle, whether it was reviewed
					and what it wrote, and a week opens its review. <strong>Habit calendar</strong> has a column
					for every day of the month, <strong>Numbers by week</strong> each week’s totals beside the
					month’s, and <strong>Rotation check</strong> how the month’s evenings were shared between
					your areas, with whether that is working. <strong>Logs of the month</strong> and{' '}
					<strong>Picks of the month</strong> gather what the weeks logged and drew.{' '}
					<strong>Reflection</strong> takes your own questions for the month.
				</p>
				<p>
					It plans ahead too. <strong>Goals</strong> takes one goal per area for the coming month,
					under the one you set a month ago; a month’s goals show on the creative cards of its weekly
					reviews. <strong>Next month</strong> gives each of the coming month’s weeks its cycle.{' '}
					<strong>Finish review</strong> marks the month as reviewed in the list.
				</p>
			</Section>

			<Section title="Your life in weeks">
				<p>
					The <strong>Life</strong> tab (⌘K → <em>Open your life in weeks</em>) shows a 90-year life
					as a grid: a row for each year of your age and a box for each of its 52 weeks, counted from your
					birthday. Enter the day you were born under <strong>Born</strong>, and every week since is filled
					in, with this week in the accent colour. Hover a box for its dates. The birthday is kept with the
					journal's setup in your vault.
				</p>
			</Section>
		</>
	)
}
