import { Jump, Keys, Section, type SectionProps } from '../kit'

/**
 * Board embeds (docs/metaboard-plan.md), from the user's side. No demo: what matters is that the board
 * inside is the real one, which a mock-up can't show. Command names are the palette titles (the node's
 * `insertTitle`); change them together.
 */
export function Embeds({ go }: SectionProps) {
	return (
		<>
			<Section title="Putting a board in a board">
				<p>
					Press <Keys keys={['⌘', 'K']} />, run <em>Embed board…</em> and pick a board. Or drag a tab down
					from the tab strip and drop it on the board, or draw a <strong>Board</strong> from the dock’s
					node picker. The embed is a box you can move and resize like any other shape, with the board’s
					name above it.
				</p>
				<p>
					A board can hold as many embeds as you like, which makes it a <strong>metaboard</strong>: one
					board per activity, and one board that shows them side by side. Hover an embed for{' '}
					<strong>Open</strong>, which opens its board in a tab, and <strong>Change</strong>, which shows
					another board in the same box.
				</p>
			</Section>

			<Section title="Live, or a picture">
				<p>
					An embed big enough on screen draws its board live, so a change made in the board’s own tab
					shows up in the embed as you make it. Small embeds, and any past the first six, show the
					board’s preview picture instead, the same one its card on the home screen has. Zoom in and they
					come alive.
				</p>
				<p>
					Inside an embedded board, its own embeds are always pictures. A board can’t show itself.
				</p>
			</Section>

			<Section title="Working inside an embed">
				<p>
					Double-click an embed to work on its board in place. The rest of the board dims, the dock
					becomes the embedded board’s dock, and everything you draw, type or delete goes to that board,
					with its own undo. The wheel pans and zooms inside the box, and the embed remembers where you
					left it.
				</p>
				<p>
					<Keys keys={['Esc']} /> deselects first and leaves on the second press. Clicking outside the
					box leaves too. A board shared with you as view-only can be looked around but not changed.
				</p>
			</Section>

			<Section title="On a phone">
				<p>
					There is nothing to enter on a phone: tap the board’s name above an embed to open the board.
					See <Jump to="phone" go={go}>On a phone</Jump> for the rest.
				</p>
			</Section>
		</>
	)
}
