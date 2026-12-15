import { Section, type SectionProps } from '../kit'

/**
 * The journal (the daily page, DARK-17, and the weekly and monthly reviews), from the user's side. No demo: it is a screen of its own, one click away in
 * the sidebar. Command names are the palette titles in `appCommands.ts`; change them together.
 */
export function Daily(_props: SectionProps) {
	return (
		<>
			<Section title="A page a day">
				<p>
					<strong>Journal</strong> in the sidebar (or ⌘K → <em>Open today’s daily page</em>) opens today’s
					page in a tab of its own, beside the boards': an A5 sheet with the week running across the top.
					<strong> Day</strong>, <strong>Week</strong>, <strong>Month</strong> and <strong>Life</strong> at the
					start of the top bar switch between the daily page, the weekly reviews, the monthly ones and your
					life in weeks. The arrows and <strong>Today</strong>{' '}
					move between days, and each day in the week strip shows its focus and how much of it is done.
					Every day has its own page, kept in your vault, so it follows you to every device.
				</p>
				<p>
					The page is built from widgets, as a dashboard is. After <strong>Edit layout</strong>,
					the Library on the left holds them, grouped by what they are for: drag one onto a free cell, or
					press <em>Add</em> to put it in the first gap. A widget already on the page says <em>On page</em>;
					press that to select it, and Add still puts another on the page. Drag a widget by its grip to move it, and drag its bottom edge (or use the Inspector) to
					change its height. Select one to change it in the Inspector on the right, drawn as the Library is:{' '}
					<em>Contents</em> holds its template and tasks, <em>Layout</em> a map of the page with its height
					and arrows that move it a cell at a time, and <em>Look</em> its name, icon grid and heading.{' '}
					<em>Remove from layout</em> stays at the bottom, and asks first. <strong>Print</strong> prints the
					page on one A5 sheet.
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
					block as it prints, switches its icon tasks on and off, orders them and holds its checklist, and the
					change reaches every block that follows it at once. The arrow at the top goes back to the list. Deleting a template leaves its blocks as they were,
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
					<em>Edit journal areas and week cycles</em>, or <em>Edit areas and cycles</em> under the week strip’s
					cycle picker). The same editor is in the Inspector’s page settings while you edit a layout with no
					widget selected: <em>Areas</em> holds the areas and the kinds of fast, <em>Week</em> the cycles, and{' '}
					<em>Numbers</em> the numbers you track. A cycle is any set of areas, so W4: Kendo &amp; Rest is a
					new cycle with those two picked. Pick each week’s cycle by hand from the week strip; it never moves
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
					<strong>Week</strong>, in the switch at the start of the journal’s top bar, lists every week
					newest first (⌘K → <em>Open all weekly reviews</em>): its cycle, how much of its habits was
					done, the first thing you wrote about it, and whether it was reviewed. A week opens its{' '}
					<strong>review</strong> (⌘K → <em>Open this week’s review</em>, or <em>Weekly review</em> on
					the daily page). The review day, Sunday unless you change it, is when it is due, and has a
					star in the week strip.
				</p>
				<p>
					The review is an A4 page built from widgets, as the daily page is. <strong>Next week</strong>{' '}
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
					questions they were written with. On a phone the review’s widgets are a column.
				</p>
			</Section>

			<Section title="The monthly review">
				<p>
					<strong>Month</strong> in the switch lists every month, newest first (⌘K →{' '}
					<em>Open all monthly reviews</em>), and a month opens its review (⌘K →{' '}
					<em>Open this month’s review</em>). A week belongs to the month its Thursday is in, so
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
					<strong>Life</strong> in the switch (⌘K → <em>Open your life in weeks</em>) shows a 90-year life
					as a grid: a row for each year of your age and a box for each of its 52 weeks, counted from your
					birthday. Enter the day you were born under <strong>Born</strong>, and every week since is filled
					in, with this week in the accent colour. Hover a box for its dates. The birthday is kept with the
					journal's setup in your vault.
				</p>
			</Section>
		</>
	)
}
