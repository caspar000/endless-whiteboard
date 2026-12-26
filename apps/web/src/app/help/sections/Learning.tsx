import { Jump, Keys, Section, type SectionProps } from '../kit'

/** Learning beside a board (app/BoardSidePanel.tsx) and its pages, from the user's side. */
export function Learning({ go }: SectionProps) {
	return (
		<>
			<Section title="Beside a board">
				<p>
					A board with a{' '}
					<Jump to="skill-trees" go={go}>
						skill tree
					</Jump>{' '}
					has a second round button at its top right, next to the agent’s. It opens the{' '}
					<strong>Learning</strong> panel (<Keys keys={['⌘⇧L']} />), which holds{' '}
					<Jump to="practice" go={go}>
						Practice
					</Jump>
					, the{' '}
					<Jump to="library" go={go}>
						Library
					</Jump>{' '}
					and{' '}
					<Jump to="flashcards" go={go}>
						Flashcards
					</Jump>{' '}
					for the trees on that board alone, with the trees that hang from them.
				</p>
				<p>
					A session or a review started there picks from those skills. The menu at the top of its window
					takes it to everything you practise in a field instead. The panel stays open as you go from board
					to board and shows each board’s own.
				</p>
				<p>
					It takes turns with the agent’s panel. Opening the agent covers it, and closing the agent shows it
					again where you were.
				</p>
			</Section>

			<Section title="A board’s sources">
				<p>
					The Library there lists what teaches a skill on the board’s tree, and what you put on the board
					yourself. A source you add from the panel is put on that board. It is still one source in one
					Library, so <strong>Add one from your Library</strong> puts it on another board too, and taking it
					off a board deletes nothing. <em>Add to the Library</em> on a book’s right-click menu puts the book
					on the board it is on.
				</p>
			</Section>

			<Section title="Everything together">
				<p>
					<strong>Learning</strong> in the sidebar has the same for every board at once. Its pages are
					Practice, Library, Flashcards and{' '}
					<Jump to="new-field" go={go}>
						New Field
					</Jump>
					, and their names at the top switch between them.
				</p>
				<p>
					Your log, notes, sources and cards belong to skills, not to a board. A tree shown on two boards has
					one history, and deleting a board deletes none of it.
				</p>
			</Section>
		</>
	)
}
