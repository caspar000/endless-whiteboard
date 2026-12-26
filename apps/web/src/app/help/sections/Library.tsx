import { Jump, Section, type SectionProps } from '../kit'

/**
 * The Library (packages/library), from the user's side. Command names are the palette titles in its
 * `extension.tsx`; change them together.
 */
export function Library({ go }: SectionProps) {
	return (
		<>
			<Section title="Put something in it">
				<p>
					Open <strong>Learning → Library</strong> in the sidebar (or ⌘K → <em>Open the Library</em>), or{' '}
					<Jump to="learning" go={go}>
						beside a board
					</Jump>{' '}
					for that board’s sources. Drop book files or
					videos on it, or press <strong>Add a file</strong>. <strong>Video or article</strong> takes a link: a
					YouTube or Vimeo video, or a page whose words are saved for you. <strong>Paper book</strong> only
					needs a title.
				</p>
				<p>
					<strong>A book that is on a board needs no second upload.</strong> Select it and press{' '}
					<em>Add to the Library</em>. The Library also lists the books on the board beside it, or on all the
					boards you have open, with an <strong>Add</strong> button for each. Both use the same file, and
					each keeps its own place.
				</p>
				<p>
					Saving an article needs your server, which reads the page. Its pictures are kept when the site allows
					it.
				</p>
			</Section>

			<Section title="Where a skill is taught">
				<p>
					The window of a skill on a{' '}
					<Jump to="skill-trees" go={go}>
						skill tree
					</Jump>{' '}
					has a list called <strong>Where to learn it</strong>. A PDF opens at those pages only, a video plays
					from its start to its end, an article scrolls to its section and a paper book tells you what to look
					up. <strong>Whole book</strong> shows the rest.
				</p>
				<p>
					To add a place, open the book, go to the page and use <em>Link this place to a skill</em>. You can
					also press <em>Add a source</em> in the skill’s window and write the pages.
				</p>
			</Section>

			<Section title="What your syllabi cite">
				<p>
					An item called “The break (Card College 1, ch. 1, p. 28)” is a link already. The Library’s page lists
					the books your syllabi cite that it doesn’t have. “Volume 1”, “Vol. 1” and “1” count as the same.
					Choose which of your books each one is, or add it as a paper book, and every page cited from it opens. When only a first page is given, the pages up to
					the next one cited are shown.
				</p>
				<p>
					The number printed on a page is seldom its place in the file. On the book’s page in the Library,
					write one pair of the two and the rest follow.
				</p>
			</Section>

			<Section title="On the tree">
				<p>
					<strong>Show its skills on the tree</strong> opens a board and fades every skill the source doesn’t
					teach. The × beside its name brings them back.
				</p>
			</Section>

			<Section title="The agent and your sources">
				<p>
					The agent can find which pages teach a skill, read them and answer with links that open them. It reads
					PDFs by their printed pages, scanned pages as pictures, EPUBs by chapter, and articles. Videos and
					comics it can only link to.
				</p>
				<p>
					Each source has a switch, <em>The agent may read it</em>. When the agent links a page to a skill, the link
					waits for you to accept it. So do changes to a source’s title, author, other names and page numbers:
					ask it to match your books to your syllabi, or to put a book’s page numbers right. Deleting a source takes its links with it.
					Your skills and their notes stay.
				</p>
			</Section>
		</>
	)
}
