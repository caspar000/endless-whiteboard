import { useValue } from '@lifeboard/canvas'
import type { ReactNode } from 'react'
import { offeredItemSources, resolveItemSource, sourceKey } from './itemSources'
import { Select } from './Select'

/**
 * Every source the enabled extensions offer on a board, as a `Select`'s options, grouped as each source
 * groups its choices: "Feeds: Categories", "Syllabi: /mu/core". What a ranking ranks, a backlog collects
 * and a randomizer shuffles are chosen from these, so all three list the same things the same way.
 *
 * `chosen` are the keys chosen now: one that is not offered any more is listed first, by its name.
 * `exclude` leaves out sources by id: a ranking can't rank rankings, which could rank it.
 */
export function useSourceOptions(boardId: string, chosen: readonly string[], exclude: readonly string[] = []): ReactNode[] {
	const offered = useValue(
		'lifeboard:source-options',
		() =>
			offeredItemSources()
				.filter((s) => !exclude.includes(s.id))
				.map((s) => ({ id: s.id, label: s.label, choices: s.choices(boardId) })),
		[exclude.join(), boardId]
	)
	const listed = new Set(offered.flatMap((s) => s.choices.map((c) => sourceKey(s.id, c.id))))
	return [
		...chosen
			.filter((key) => key && !listed.has(key))
			.map((key) => (
				<option key={key} value={key}>
					{resolveItemSource(key).name}
				</option>
			)),
		...offered.flatMap((source) =>
			[...new Set(source.choices.map((c) => c.group))].map((group) => (
				<optgroup key={`${source.id}/${group}`} label={group ? `${source.label}: ${group}` : source.label}>
					{source.choices
						.filter((c) => c.group === group)
						.map((c) => (
							<option key={c.id} value={sourceKey(source.id, c.id)}>
								{c.short ?? c.label}
							</option>
						))}
				</optgroup>
			))
		),
	]
}

/** A menu of one source, or none yet (`''`). */
export function SourceSelect({
	id,
	value,
	onChange,
	exclude,
	placeholder = 'Choose a source…',
	autoFocus,
	boardId,
}: {
	id?: string
	/** The board the card is on: sources whose lists belong to boards offer only its own. */
	boardId: string
	/** A source key, or '' for none yet. */
	value: string
	onChange: (key: string) => void
	exclude?: readonly string[]
	placeholder?: string
	autoFocus?: boolean
}) {
	return (
		<Select id={id} className="lb-source-select" value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={onChange}>
			{useSourceOptions(boardId, [value], exclude)}
		</Select>
	)
}
