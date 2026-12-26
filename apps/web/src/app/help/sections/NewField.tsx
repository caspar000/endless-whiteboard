import { Jump, Section, type SectionProps } from '../kit'

/** New Field (packages/fields), from the user's side. The command's name is the palette title in its `extension.tsx`. */
export function NewField({ go }: SectionProps) {
	return (
		<>
			<Section title="Three stops">
				<p>
					Open <strong>Learning → New Field</strong> in the sidebar (or ⌘K → <em>Start a new field</em>). Name what you
					want to learn and choose what to learn it from. You can take sources from your{' '}
					<Jump to="library" go={go}>
						Library
					</Jump>{' '}
					or add them here: files, links, or the title of a paper book.
				</p>
				<p>
					<strong>Ask the agent to draft it</strong> has the agent read the sources and write a tree in three parts.
					First come the areas and their tiers, then a test for every tier, then the skills of the first area.
					It stops after each part. Nothing goes on until you press <strong>Approve</strong>, and a stop you
					have passed can be opened again from the row at the top.
				</p>
				<p>
					<strong>Write it yourself</strong> goes through the same stops without an agent.
				</p>
			</Section>

			<Section title="At a stop">
				<p>
					Rename anything where it stands. The arrows move a line, the bin deletes it, and{' '}
					<strong>Put it back</strong> undoes that. The speech bubble leaves a comment on a line.{' '}
					<strong>Ask for changes</strong> at the bottom sends the agent your comments and whatever you type
					there.
				</p>
				<p>
					Each line links to the page it is from. One that says <em>Added by the agent</em> is from no source, and
					its outline on the map is dashed.
				</p>
			</Section>

			<Section title="After the first area">
				<p>
					Approving the first area makes the tree and adds it to{' '}
					<Jump to="practice" go={go}>
						Practice
					</Jump>
					, so you can start at once. The other areas are on the tree already, with their tiers. Their skills
					are drafted one area at a time, when you come back for them. A skill you changed on the tree in the
					meantime keeps your change.
				</p>
			</Section>
		</>
	)
}
