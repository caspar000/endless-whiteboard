import { Jump, Section, type SectionProps } from '../kit'

export function Lists({ go }: SectionProps) {
	return (
		<>
			<Section title="Getting a list">
				<p>
					Add a List card from the dock's node picker, or with <strong>Add list</strong> in{' '}
					<Jump to="shortcuts" go={go}>
						⌘K
					</Jump>
					. A new card asks what to show.
				</p>
				<p>
					<strong>Every game</strong> is ready-made: every console, computer and arcade game LaunchBox knows,
					about 175,000 of them. Sports, board, casino, quiz and education games and compilations start left
					out; the filters put them back.
				</p>
				<p>
					<strong>Make your own</strong> by pasting one item on each line, as <em>Title — creator — year</em>, or
					rows copied from a spreadsheet. <strong>Open a CSV file</strong> takes an export from Letterboxd,
					IMDb, Goodreads or a spreadsheet, and so does dropping a CSV or TSV file on the board. Its first row
					should name the columns: title, director (or author, artist, developer), year, rating, cover and link
					are understood, and a column that repeats a few values, like genre or country, becomes a filter.
				</p>
				<p>
					<strong>+</strong> on your own list adds more. What it already holds is not added twice. Hover a cover
					for <strong>×</strong> to take it out.
				</p>
			</Section>
			<Section title="Filtering it">
				<p>
					The button with the sliders opens the filters. Click a platform or a genre for only those, again to
					leave it out, and once more to undo that. Set years and a rating too. On the games list,{' '}
					<strong>Best quarter of its platform</strong> compares a game with others on the same machine, which is
					kinder to old and odd ones than a fixed score, and <strong>Hardly anyone has rated it</strong> finds the
					unknown ones.
				</p>
				<p>
					<strong>Keep this as a list of its own</strong> saves what the filters show under a name, such as{' '}
					<em>Short PlayStation platformers</em>. The list you started from goes back to how it was.
				</p>
			</Section>
			<Section title="Using it">
				<p>
					Drop a List card on a{' '}
					<Jump to="backlog" go={go}>
						backlog
					</Jump>{' '}
					and the whole list goes in as one collection, following the filters from then on. Or drag single covers
					across. Lists are also in the menus of backlogs,{' '}
					<Jump to="randomizer" go={go}>
						randomizers
					</Jump>{' '}
					and{' '}
					<Jump to="ranking-tiers" go={go}>
						rankings
					</Jump>
					, on every board.
				</p>
				<p>
					A randomizer drawing from the games list picks a platform first and then a game on it, so one with fifty
					games comes up as often as Windows with its thousands. Untick that at the bottom of the filters to draw
					every game alike. What you stamped or ranked stays so when the filters change.
				</p>
				<p>
					For something you read, watch or hear in order and tick off, use a{' '}
					<Jump to="syllabus" go={go}>
						syllabus
					</Jump>
					. Its tracks go in backlogs and randomizers the same way.
				</p>
			</Section>
			<Section title="Where lists are kept">
				<p>
					Your lists are in your vault and the same on every board and device, however long they are. Settings →
					Extensions → Lists shows them all, to delete the ones you no longer need.
				</p>
				<p>
					The server keeps the games list. It fetches it the first time someone chooses it, which takes a minute
					or two, and again each month. A device then downloads only the platforms a filter asks for, or about 12 MB
					for all of them. Pictures come from LaunchBox as they are shown. The games themselves are not included.
					Add-ons, ROM hacks, unreleased games and games with no picture are left out, and so are adult games as far
					as their descriptions give them away: a few get through. A copy of Lifeboard without a server has only the
					lists you make.
				</p>
			</Section>
		</>
	)
}
