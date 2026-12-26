import { Postmark, STAMPS, STAMP_KINDS, flipCount } from '@lifeboard/randomizer'
import { Jump, Keys, Section, type SectionProps } from '../kit'

/**
 * The three stamps, drawn with the card's own postmark so this page cannot drift from it, each with
 * what it does to the shuffle.
 */
function StampsDemo() {
	return (
		<div className="lb-demo lb-demo--rand-stamps" role="img" aria-label="The three stamps: Liked, Disliked and Unsure">
			{STAMP_KINDS.map((kind) => (
				<figure key={kind} className="lb-demo__rand-stamp">
					<Postmark kind={kind} date="2026-11-19" className="lb-demo__rand-pm" />
					<figcaption>
						<strong>{STAMPS[kind].label}</strong>
						<span>{STAMPS[kind].out ? 'out of the shuffle' : 'stays in the shuffle'}</span>
					</figcaption>
				</figure>
			))}
		</div>
	)
}

export function Randomizer({ go }: SectionProps) {
	return (
		<>
			<StampsDemo />
			<Section title="Making one">
				<p>
					Add a randomizer from the dock's node picker, or with <strong>Add randomizer</strong> in{' '}
					<Jump to="shortcuts" go={go}>
						⌘K
					</Jump>
					. A new one is empty: it waits for something to shuffle.
				</p>
				<p>
					<strong>Double-click the card</strong>, or click <strong>Choose a source</strong> at its top,
					and pick what it shuffles. <strong>A list I type</strong> holds anything you like (albums,
					films, books, places to eat), one per line, as <em>Title — Creator — Year</em>. The second
					and third parts can be left out, and a hyphen with spaces round it, a tab or a <code>|</code>{' '}
					separate as well as a dash, so a list pasted from somewhere else usually just works. Editing the
					list keeps each item's cover and stamps, as long as its title and creator stay the same.
				</p>
				<p>
					<strong>Choose as many sources as you like</strong>: the top three shelves of a ranking, two
					backlogs and your typed list, say. The menu has a search, buttons to show one kind of source,{' '}
					<strong>All</strong> beside each group, and <strong>Chosen</strong> to see only what you picked. The
					card shuffles them as one list. An item that is in several comes up once, as the ranking's when a
					ranking has it. The top of the card names the first source and counts the rest (“+2”).
				</p>
				<p>
					With{' '}
					<Jump to="feeds" go={go}>
						Feeds
					</Jump>{' '}
					on, the same menu lists <strong>All feeds</strong> and each of your categories, never one channel
					alone, since a shuffle is for a mix: pick one and the card shuffles its videos, each with its thumbnail as the cover. The button
					beside the count opens the video on show and marks it watched in your feeds. The card keeps the
					feed up to date while it is open, as a feed card does.
				</p>
				<p>
					With the{' '}
					<Jump to="syllabus" go={go}>
						Syllabus
					</Jump>{' '}
					on, it also lists each track of every syllabus in your vault, under the syllabus's name: pick one
					and the card shuffles the track's works, ticked or not. Pick <strong>/mu/core</strong> (after
					dropping <code>syllabi/mucore.yaml</code> on a board) and it shuffles all its albums: the 1111 of
					its chart and over 11,000 more from the /mu/ wiki's Essential Charts, filed by genre. Each shows
					as album, artist and year on its own cover, with its number of tracks when it is known, and the
					button beside the count looks the album up on YouTube. Most covers come from the web; the few
					/mu/core albums it has no picture for show their square from the chart, which is softer. If your
					/mu/core came in before the covers did, drop the file on a board again: your ticks stay as they
					are.
				</p>
				<p>
					Once you have made a skill tree from a syllabus, every node of it with works below it is a choice
					too, listed under the tree's name by its path: <strong>Rock › Metal</strong> shuffles the albums of
					every metal genre, <strong>Rock › Metal › Black Metal</strong> only black metal's, and the tree's
					root everything.
				</p>
				<p>
					The name at the top of the card is the source; click it to change what it shuffles. Changing it is an
					ordinary edit, so <Keys keys={['⌘Z']} /> puts the last one back, and the stamps you put on a
					source's items stay with the card for when you come back to it.
				</p>
				<p>
					<strong>Drop an image on the card</strong> and it becomes the cover of the item on show. An
					item without one gets a cover drawn from its title, the same one every time.
				</p>
			</Section>
			<Section title="Shuffling">
				<p>
					<strong>Shuffle</strong> flips the cover through what it shuffles like a departure board, a clack per
					flap, and slows to a stop; then the title and the creator rattle through the letter tiles and
					settle. With the card selected, <Keys keys={['⌘↵']} /> does the same.
				</p>
				<p>
					The longer the list, the longer the run: a dozen items flip about {flipCount(12)} times, a
					backlog of hundreds up to {flipCount(100_000)}, and it never takes more than about five
					seconds. The pick itself is fair: every item still in the shuffle is equally likely, and it
					never lands on the one already showing.
				</p>
				<p>
					Pointed at a{' '}
					<Jump to="ranking-tiers" go={go}>
						ranking
					</Jump>{' '}
					whose weighted shuffle is on, the card draws by the ranking's tiers instead: an album in a tier
					weighted 4 comes up four times as often as one in a tier weighted 1, and what isn't ranked stays
					out of the draw. Every draw is from the whole ranking, the album on show included, so a heavy
					one can come up twice running: that is what its odds mean. Any one tier of a ranking is in the
					menu too, weighted or not: <strong>Heavy rotation</strong> under <em>Rankings: Albums, ranked</em> shuffles only that
					tier. A{' '}
					<Jump to="backlog" go={go}>
						backlog
					</Jump>{' '}
					is in the menu as well, everything in it at once. The menu lists only what is on this board: its
					rankings, backlogs, stamps and feeds.
				</p>
				<p>
					A cover that hasn't loaded by the time the flap reaches it shows its title on a blank card rather
					than the last picture, and the covers a shuffle will flip through start loading as soon as you
					press it. The card's editor sets the <strong>window</strong>'s shape: square, or 16:9 for videos,
					2:3 for posters and others, the flap still splitting it in two equal halves.
				</p>
				<p>
					A tier on a{' '}
					<Jump to="ranking-tiers" go={go}>
						Ranking Tiers
					</Jump>{' '}
					card can be set to stamp what you put in it, and that stamp counts on every randomizer on that
					board: an album stamped Liked by a tier is out of the shuffle, with the stamp on its cover, marked
					as the ranking's in the stamp history. It is the ranking's stamp, so take it back there. A card
					drawing from a ranking itself still draws its ranked albums.
				</p>
				<p>
					The speaker button mutes the sound, and the card remembers. With reduced motion switched on in
					your system, the cover fades to the pick instead of flipping.
				</p>
				<p>
					Where a shuffle lands is not an edit, so <Keys keys={['⌘Z']} /> skips it. The last few picks
					sit under the button.
				</p>
			</Section>
			<Section title="Stamps">
				<p>
					The stamp button beside the speaker stamps the item on show. <strong>Liked</strong> and{' '}
					<strong>Disliked</strong> take it out of the shuffle; <strong>Unsure</strong> leaves it in, so
					you can stamp it again later once you have made up your mind. Shuffling never stamps anything:
					shuffle as often as you like, and stamp when you have actually listened, watched or read it.
				</p>
				<p>
					Each stamp is a dated postmark on the cover, newest on top. Click them for the whole history.
					The count at the top says how many are still in the shuffle, out of how many there are.
				</p>
				<p>
					A stamp is an ordinary edit: <Keys keys={['⌘Z']} />, or the <strong>Undo</strong> beside it,
					takes it back.
				</p>
				<p>
					What you stamp is also kept in your vault, a list for each board, source and stamp: on the board
					where you stamped /mu/core's albums, <strong>Liked on /mu/core</strong>,{' '}
					<strong>Unsure on /mu/core</strong> and <strong>Disliked on /mu/core</strong>. Another board has
					its own. Other cards on the board can use them: a{' '}
					<Jump to="ranking-tiers" go={go}>
						Ranking Tiers
					</Jump>{' '}
					card puts what you stamped in its rank queue, ready to drag into a tier, or ranks one of the lists
					itself; a{' '}
					<Jump to="backlog" go={go}>
						Backlog
					</Jump>{' '}
					collects one. An album stamped on two cards is listed once, under its newest stamp.
				</p>
			</Section>
		</>
	)
}
