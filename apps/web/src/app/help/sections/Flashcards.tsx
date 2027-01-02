import { Jump, Keys, Section, type SectionProps } from '../kit'

/**
 * Flashcards (packages/recall), from the user's side. Command names are the palette titles in its
 * `extension.tsx`; change them together.
 */
export function Flashcards({ go }: SectionProps) {
	const practice = (
		<Jump to="practice" go={go}>
			practise
		</Jump>
	)
	return (
		<>
			<Section title="A card">
				<p>
					A card belongs to a skill you {practice}. It has a question, the ideas a good answer covers, and
					where they are from. Write one from the skill’s window (<strong>Add a card</strong>), or with ⌘K →{' '}
					<em>Write a flashcard</em>. Put each idea on a line of its own, because your answer is checked
					against them one by one.
				</p>
			</Section>

			<Section title="From a file">
				<p>
					A tree’s cards can be written outside the app and brought in together: ⌘K →{' '}
					<em>Import flashcards from a file…</em>. The file is JSON, and a skill is named as the tree’s own
					file names it:
				</p>
				<pre className="lb-help__code">{`{ "tree": "cards",
  "cards": [
    { "skill": "swing-cut", "q": "Why …?", "ideas": ["…", "…"], "from": "Card College 1, p. 28" }
  ] }`}</pre>
				<p>
					You are shown how many cards it would add, and which it leaves out and why, before you keep any.
					Import the same file again and the cards you have change to match it, with their grades kept.
				</p>
			</Section>

			<Section title="Going through them">
				<p>
					Open <strong>Learning → Flashcards</strong> in the sidebar (or ⌘K → <em>Open Flashcards</em>), or{' '}
					<Jump to="learning" go={go}>
						beside a board
					</Jump>{' '}
					for its skills alone. The cards you
					have gone longest without come first, from one skill or from all of them. Write your answer and
					press <strong>Check</strong>. Each idea is marked covered or missed by the words you used, which is
					only a guess. Press a mark to change it.
				</p>
				<p>
					Then grade yourself: Lost, Shaky, Clean or Easy, or <Keys keys={['1']} /> to <Keys keys={['4']} />.
					A card you lost comes round once more at the end. When a card names a page of a PDF in your{' '}
					<Jump to="library" go={go}>
						Library
					</Jump>
					, the page is shown beside it on a wide screen, and its link opens it anywhere.
				</p>
				<p>Stop whenever you like. Nothing is due, and what you did is in the practice log.</p>
			</Section>

			<Section title="Theory, and its quiz">
				<p>
					A theory skill has a square inside its ring on the tree. Its window shows three steps. Read what
					teaches it and press <strong>I have read it</strong>. On a later day, take the quiz (or ⌘K →{' '}
					<em>Take a quiz</em>). It asks up to ten of the skill’s cards. You pass when no question misses more
					than one idea, and each has at least one.
				</p>
				<p>
					Passing makes the skill <strong>Known</strong> and opens what comes after it. From then on it can
					turn up in a review, which asks its cards. If you know something already, take the quiz without
					reading, even while the skill is locked. You can also mark it known yourself.
				</p>
			</Section>

			<Section title="With the agent">
				<p>
					<strong>Ask the agent for some</strong> has{' '}
					<Jump to="agent" go={go}>
						the agent
					</Jump>{' '}
					read the pages that teach a skill and write cards from them, each linked to its page. They wait for
					you to accept them. A card that came from no page says <em>Not from a source</em>.
				</p>
				<p>
					<strong>Ask the agent to check</strong>, under a checked answer, has it judge what you meant and not
					only the words. It marks the ideas, says what is missing and may suggest a grade. You still give
					the grade. Under any answer in the panel, <em>Make a flashcard</em> starts a card from it.
				</p>
			</Section>
		</>
	)
}
