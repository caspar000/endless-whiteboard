import { Jump, Keys, Section, type SectionProps } from '../kit'

export function Games({ go }: SectionProps) {
	return (
		<>
			<Section title="Finding something to play">
				<p>
					Press <Keys keys={['⌘K']} />, type <code>&gt; game</code> and choose <strong>Add a game picker</strong>. It puts three cards on
					the board: a{' '}
					<Jump to="randomizer" go={go}>
						randomizer
					</Jump>{' '}
					that draws from every game, a{' '}
					<Jump to="ranking-tiers" go={go}>
						tier list
					</Jump>{' '}
					for the ones you played, and a note with a way to score them. You can also set any randomizer's
					source to <strong>All games</strong>.
				</p>
				<p>
					The window shows a gameplay screenshot, with the developer, year, platform and rating below. The
					button beside the count opens the game's page on LaunchBox. The games themselves are not
					included.
				</p>
			</Section>
			<Section title="Narrowing it down">
				<p>
					<strong>Double-click the randomizer</strong> to choose platforms, years, genres and a rating.
					With no platform chosen, each platform is as likely as the next, so one with fifty games comes up
					as often as Windows with its thousands.
				</p>
				<p>
					<strong>Best quarter of its platform</strong> compares a game with others on the same machine.
					Old and odd games are rated lower than their fans would, so this finds more of them than a fixed
					score does. <strong>Hardly anyone has rated it</strong> draws only games with fewer than five
					votes.
				</p>
				<p>
					Sports, board, casino, quiz and education games and compilations are left out until you untick
					that, or pick one of those genres.
				</p>
			</Section>
			<Section title="After you play">
				<p>
					Stamp the game Liked, Unsure or Disliked. It waits in the tier list's queue until you drag it into
					a tier. Liked and Disliked take it out of the shuffle, and it stays out when you change the
					filters.
				</p>
			</Section>
			<Section title="Where the list comes from">
				<p>
					The Lifeboard server fetches LaunchBox's games database the first time you use it, and again each
					month. The first time takes a minute or two. A card then downloads only the platforms it draws
					from, a few hundred kilobytes for most; with no platform chosen it downloads them all, about 12
					MB. Pictures come from LaunchBox as they are shown. A copy of Lifeboard without a server has no
					games.
				</p>
				<p>
					Add-ons, ROM hacks, unreleased games and games with no picture are left out. So are adult games,
					as far as their descriptions give them away: a few get through.
				</p>
			</Section>
		</>
	)
}
