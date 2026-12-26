import { Select } from '@lifeboard/node-kit'
import { Fragment, useEffect, useId, useState } from 'react'
import { NEXT_PART, SCORES, partOf, withPart, withoutField, type Part } from './filter'
import type { ListField, ListFilter, ListIndex, ListOption } from './format'

/** How many of a field's options show before "Show all": a list of games has 188 platforms. */
const SHOWN = 30

const SAID: Record<Part, string> = { any: '', only: ', only these', without: ', left out' }

/** The form that narrows a large list, made from the fields the list says it has. Each change applies at once. */
export function ListFilters({ index, filter, onChange }: { index: ListIndex; filter: ListFilter; onChange: (filter: ListFilter) => void }) {
	const scoreId = useId()
	const pictureId = useId()
	const first = index.fields[0]
	const { score: _score, ...unscored } = filter
	const setYear = (end: 'from' | 'to', year: number) => {
		const { [end]: _had, ...rest } = filter
		onChange(year ? { ...rest, [end]: year } : rest)
	}
	return (
		<div className="lb-list-filter">
			<p className="lb-list-filter__hint">Click a choice for only those, again to leave them out.</p>
			{index.fields.map((field) => (
				<Options key={field.id} field={field} filter={filter} onChange={onChange} />
			))}
			<fieldset className="lb-list-filter__row">
				<legend>Years</legend>
				<YearField label="From year" placeholder="Any" value={filter.from ?? 0} onChange={(year) => setYear('from', year)} />
				<span>to</span>
				<YearField label="To year" placeholder="Any" value={filter.to ?? 0} onChange={(year) => setYear('to', year)} />
			</fieldset>
			<div className="lb-list-filter__pair">
				<label htmlFor={scoreId}>
					Rating
					<Select
						id={scoreId}
						value={filter.score ?? ''}
						onChange={(value) => {
							onChange(value === '' ? unscored : { ...unscored, score: value === 'best' || value === 'few' ? value : Number(value) })
						}}
					>
						<option value="">Any rating</option>
						{SCORES.map((s) => (
							<option key={s} value={s}>
								{s}% or more
							</option>
						))}
						{first?.options.some((o) => o.best) && <option value="best">Best quarter of its {first.label.toLowerCase()}</option>}
						<option value="few">Hardly anyone has rated it</option>
					</Select>
				</label>
				{index.pictures.kinds.length > 1 && (
					<label htmlFor={pictureId}>
						Picture
						<Select id={pictureId} value={filter.picture ?? index.pictures.kinds[0]!.id} onChange={(value) => onChange({ ...filter, picture: value })}>
							{index.pictures.kinds.map((kind) => (
								<option key={kind.id} value={kind.id}>
									{kind.label}
								</option>
							))}
						</Select>
					</label>
				)}
			</div>
			{first && (
				<label className="lb-list-filter__check">
					<input
						type="checkbox"
						checked={!filter.flat}
						onChange={(e) => {
							const { flat: _flat, ...rest } = filter
							onChange(e.target.checked ? rest : { ...rest, flat: true })
						}}
					/>
					<span>Draw each {first.label.toLowerCase()} as often as the next, however many it has</span>
				</label>
			)}
		</div>
	)
}

/** One field: what is chosen, and the rest to choose from, the largest first until all are shown. */
function Options({ field, filter, onChange }: { field: ListField; filter: ListFilter; onChange: (filter: ListFilter) => void }) {
	const [query, setQuery] = useState('')
	const [all, setAll] = useState(false)
	const options = field.options.filter((o) => o.count > 0)
	const long = options.length > SHOWN
	// One the list no longer has any of still shows while it is chosen, so it can be let go of.
	const chosen = field.options.filter((o) => partOf(filter, field.id, o.name) !== 'any').sort((a, b) => a.name.localeCompare(b.name))
	const find = query.trim().toLowerCase()
	const rest = options.filter((o) => !chosen.includes(o) && (!find || o.name.toLowerCase().includes(find)))
	const short = long && !all && !find
	const shown = (short ? [...rest].sort((a, b) => b.count - a.count).slice(0, SHOWN) : rest).sort((a, b) => a.name.localeCompare(b.name))
	const groups = short ? [''] : [...new Set(shown.map((o) => o.group ?? ''))].sort((a, b) => a.localeCompare(b))

	const chip = (option: ListOption) => {
		const part = partOf(filter, field.id, option.name)
		return (
			<button
				key={option.name}
				type="button"
				className={`lb-list-filter__chip lb-list-filter__chip--${part}`}
				aria-label={`${option.name}${SAID[part]}`}
				title={`${option.count.toLocaleString('en')} in all`}
				onClick={() => onChange(withPart(filter, field.id, option.name, NEXT_PART[part]))}
			>
				{option.name}
			</button>
		)
	}
	return (
		<fieldset>
			<legend>
				{field.label}
				{chosen.length > 0 && (
					<button type="button" className="lb-list-filter__link" onClick={() => onChange(withoutField(filter, field.id))}>
						Clear
					</button>
				)}
			</legend>
			{chosen.length > 0 && <div className="lb-list-filter__chips">{chosen.map(chip)}</div>}
			{long && (
				<input
					type="search"
					aria-label={`Find one of ${options.length} ${field.noun}`}
					placeholder={`Find one of ${options.length} ${field.noun}`}
					value={query}
					onChange={(e) => setQuery(e.target.value)}
				/>
			)}
			{groups.map((group) => (
				<Fragment key={group}>
					{group && <h4>{group}</h4>}
					<div className="lb-list-filter__chips">{shown.filter((o) => short || (o.group ?? '') === group).map(chip)}</div>
				</Fragment>
			))}
			{find && shown.length === 0 && <p className="lb-list-filter__hint">None is called that.</p>}
			{long && !find && (
				<button type="button" className="lb-list-filter__link" onClick={() => setAll(!all)}>
					{all ? 'Show fewer' : `Show all ${options.length}`}
				</button>
			)}
		</fieldset>
	)
}

/** A year, applied once it is four digits or empty, so typing 1994 doesn't filter by 199 on the way. */
function YearField({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: number; onChange: (year: number) => void }) {
	const [text, setText] = useState(value ? String(value) : '')
	useEffect(() => setText(value ? String(value) : ''), [value])
	return (
		<input
			type="text"
			inputMode="numeric"
			maxLength={4}
			aria-label={label}
			placeholder={placeholder}
			value={text}
			onChange={(e) => {
				const next = e.target.value.replace(/\D/g, '')
				setText(next)
				if (next === '' || next.length === 4) onChange(Number(next))
			}}
		/>
	)
}
