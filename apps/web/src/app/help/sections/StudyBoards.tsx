import { Jump, Keys, Section, type SectionProps } from '../kit'

/** Slides, presenting and mind maps (packages/study-boards, canvas/PresentOverlay.tsx), from the user's side. */
export function StudyBoards({ go }: SectionProps) {
	return (
		<>
			<Section title="Slides">
				<p>
					Slides are a board of frames, one to a slide. ⌘K → <em>New slides</em> starts a board with two, and{' '}
					<strong>Add a slide</strong> puts another after the last. Everything on them is ordinary text, so
					write in it, move it, and drop pictures beside it.
				</p>
				<p>
					<strong>Present</strong> shows them one at a time, in rows from the top left, starting at the one you
					have selected. Drag a frame somewhere else and it comes up in its new place. It works on any board
					with frames, through ⌘K → <em>Present the frames on this board as slides</em>.
				</p>
				<p>
					<Keys keys={['→']} /> or a click goes on and <Keys keys={['←']} /> goes back. The row of small slides
					jumps to any of them, and <Keys keys={['Esc']} /> ends it. A slide made from a source has a link to
					its page in the corner, which opens over the slide.
				</p>
			</Section>

			<Section title="Mind maps">
				<p>
					⌘K → <em>New mind map</em> starts one with its middle. Select a topic and press the{' '}
					<strong>+</strong> beside it to add one that grows from it. While you write, Tab goes on to a topic
					under this one, and Enter finishes. The map makes room by itself.
				</p>
				<p>
					The button on a branch’s line folds it, and shows how many topics are under it.{' '}
					<strong>Fold all</strong> and <strong>Unfold all</strong> are over the board. A topic you drag takes
					its branch along. ⌘K → <em>Tidy up the mind map</em> puts everything back in line, keeping the order
					and the sides you gave it.
				</p>
				<p>
					A topic can link to the page it is from. It can also stand for a skill, and then shows a ring with
					how far you are. Press the ring to open the skill.
				</p>
			</Section>

			<Section title="With the agent">
				<p>
					A skill’s window in{' '}
					<Jump to="practice" go={go}>
						Practice
					</Jump>{' '}
					has <strong>Ask the agent for slides</strong> and <strong>Ask the agent for a mind map</strong>, and lists
					what was made for the skill. You can also ask in the{' '}
					<Jump to="agent" go={go}>
						panel
					</Jump>
					, about any pages in your Library. Each one is a new board. A slide from no source says so at its
					foot, and such a topic has a dashed outline.
				</p>
			</Section>
		</>
	)
}
