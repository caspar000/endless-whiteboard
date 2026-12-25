import { useValue } from '@lifeboard/canvas'
import { useEffect, useId, useState } from 'react'
import { NO_FILTER, RATINGS, SKIPPED_GENRES, choiceOf, filterOf, type GameFilter, type Rating } from './filter'
import type { GamePlatform } from './format'
import { getStatus, readPlatforms } from './library'

/** The order a platform list reads best in; any other category follows. */
const CATEGORIES = ['Consoles', 'Handhelds', 'Computers', 'Arcade']

const toggled = (list: readonly string[], item: string): string[] => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item])

/** The form under "Shuffle from" on a randomizer that draws games: each change applies at once. */
export function GameFilters({ choiceId, onChange }: { choiceId: string; onChange: (choiceId: string) => void }) {
	const filter = filterOf(choiceId) ?? NO_FILTER
	const status = useValue('lifeboard:games-filter-status', getStatus, [])
	useEffect(readPlatforms, [])
	const ratingId = useId()
	const pictureId = useId()
	if (status.state !== 'ready') return null
	const set = (change: Partial<GameFilter>) => onChange(choiceOf({ ...filter, ...change }))
	return (
		<div className="lb-games">
			<Platforms all={status.platforms} chosen={filter.platforms} onChange={(platforms) => set({ platforms })} />
			<fieldset className="lb-games__row">
				<legend>Years</legend>
				<YearField label="From year" placeholder="1950" value={filter.from} onChange={(from) => set({ from })} />
				<span>to</span>
				<YearField label="To year" placeholder="Today" value={filter.to} onChange={(to) => set({ to })} />
			</fieldset>
			<fieldset>
				<legend>Genres</legend>
				<div className="lb-games__chips">
					{[...status.genres].sort((a, b) => a.localeCompare(b)).map((genre) => (
						<button key={genre} type="button" className="lb-games__chip" aria-pressed={filter.genres.includes(genre)} onClick={() => set({ genres: toggled(filter.genres, genre) })}>
							{genre}
						</button>
					))}
				</div>
			</fieldset>
			<div className="lb-games__pair">
				<label htmlFor={ratingId}>
					Rating
					<select id={ratingId} value={filter.rating} onChange={(e) => set({ rating: e.target.value as Rating })}>
						{RATINGS.map((r) => (
							<option key={r.id} value={r.id}>
								{r.label}
							</option>
						))}
					</select>
				</label>
				<label htmlFor={pictureId}>
					Picture
					<select id={pictureId} value={filter.picture} onChange={(e) => set({ picture: e.target.value === 'box' ? 'box' : 'screenshot' })}>
						<option value="screenshot">Gameplay</option>
						<option value="box">Box art</option>
					</select>
				</label>
			</div>
			<label className="lb-games__check">
				<input type="checkbox" checked={filter.skip} onChange={(e) => set({ skip: e.target.checked })} />
				<span>Leave out {SKIPPED_GENRES.map((g) => g.toLowerCase()).join(', ')}</span>
			</label>
			<label className="lb-games__check">
				<input type="checkbox" checked={!filter.homebrew} onChange={(e) => set({ homebrew: !e.target.checked })} />
				<span>Leave out homebrew</span>
			</label>
		</div>
	)
}

function Platforms({ all, chosen, onChange }: { all: readonly GamePlatform[]; chosen: readonly string[]; onChange: (slugs: string[]) => void }) {
	const [query, setQuery] = useState('')
	const find = query.trim().toLowerCase()
	const shown = find ? all.filter((p) => p.name.toLowerCase().includes(find)) : all
	const place = (category: string) => (CATEGORIES.includes(category) ? CATEGORIES.indexOf(category) : CATEGORIES.length)
	const categories = [...new Set(shown.map((p) => p.category))].sort((a, b) => place(a) - place(b) || a.localeCompare(b))
	return (
		<fieldset>
			<legend>
				Platforms
				{chosen.length > 0 && (
					<button type="button" className="lb-games__clear" onClick={() => onChange([])}>
						Any platform
					</button>
				)}
			</legend>
			{chosen.length === 0 ? (
				<p className="lb-games__hint">Any platform. Each is as likely as the next, however many games it has.</p>
			) : (
				<div className="lb-games__chips">
					{chosen.map((slug) => (
						<button key={slug} type="button" className="lb-games__chip" aria-pressed onClick={() => onChange(toggled(chosen, slug))} title="Take it out">
							{all.find((p) => p.slug === slug)?.name ?? slug} ×
						</button>
					))}
				</div>
			)}
			<input
				type="search"
				className="lb-games__search"
				aria-label="Find a platform"
				placeholder={`Find one of ${all.length} platforms`}
				value={query}
				onChange={(e) => setQuery(e.target.value)}
			/>
			<div className="lb-games__list">
				{categories.map((category) => (
					<div key={category} role="group" aria-label={category}>
						<h4>{category}</h4>
						{shown
							.filter((p) => p.category === category)
							.map((p) => (
								<label key={p.slug}>
									<input type="checkbox" checked={chosen.includes(p.slug)} onChange={() => onChange(toggled(chosen, p.slug))} />
									<span>{p.name}</span>
									<small>{p.count.toLocaleString('en')}</small>
								</label>
							))}
					</div>
				))}
				{shown.length === 0 && <p className="lb-games__hint">No platform is called that.</p>}
			</div>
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
