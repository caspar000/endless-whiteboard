// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Select } from './Select'
import { chosenLabel, groupKinds, matchOptions, readOptions } from './selectOptions'
import { pickOption, selectOptions, selectValue } from './testing'

afterEach(cleanup)

const shelves = (
	<>
		<option value="list">A list I type</option>
		<optgroup label="Rankings: Albums">
			{['Top Shelf', 'Often', 'Unsure', 'Not For Me'].map((n) => (
				<option key={n} value={n}>
					{n}
				</option>
			))}
		</optgroup>
		<optgroup label="Rankings: Films">
			<option value="films">Films to see</option>
		</optgroup>
		<optgroup label="Feeds">
			<option value="cafe">Café Électronique</option>
			<option value="old" disabled>
				{3} old {'ones'}
			</option>
		</optgroup>
	</>
)

function Several({ start = [] as string[] }) {
	const [value, setValue] = useState<string[]>(start)
	return (
		<Select multiple aria-label="Shuffle from" placeholder="Choose a source" value={value} onChange={setValue}>
			{shelves}
		</Select>
	)
}

describe('the options in a select', () => {
	const options = readOptions(shelves)

	it('are read through fragments and groups, with the text of what they hold', () => {
		expect(options).toHaveLength(8)
		expect(options[1]).toEqual({ value: 'Top Shelf', label: 'Top Shelf', group: 'Rankings: Albums', disabled: false })
		expect(options[7]).toEqual({ value: 'old', label: '3 old ones', group: 'Feeds', disabled: true })
	})

	it('are found by every word of a search, accents aside, in the name or the group', () => {
		expect(matchOptions(options, 'cafe elec', null).map((o) => o.value)).toEqual(['cafe'])
		expect(matchOptions(options, 'films', null).map((o) => o.value)).toEqual(['films'])
		expect(matchOptions(options, 'albums often', null).map((o) => o.value)).toEqual(['Often'])
	})

	it('are filtered by what their groups are part of', () => {
		expect(groupKinds(options)).toEqual(['Rankings', 'Feeds'])
		expect(matchOptions(options, '', 'Rankings')).toHaveLength(5)
	})

	it('are named on the field, the first two and how many more', () => {
		expect(chosenLabel(['a', 'b'])).toBe('a, b')
		expect(chosenLabel(['a', 'b', 'c', 'd'])).toBe('a, b +2')
	})
})

describe('a select', () => {
	it('chooses one, by mouse or by keyboard, and says a change only', () => {
		const onChange = vi.fn()
		render(
			<label>
				<span>Shape</span>
				<Select value="square" onChange={onChange}>
					<option value="square">Square</option>
					<option value="wide">Wide</option>
				</Select>
			</label>
		)
		const field = screen.getByLabelText('Shape')
		expect(field.textContent).toBe('Square')
		pickOption(field, 'square')
		expect(onChange).not.toHaveBeenCalled()
		pickOption(field, 'wide')
		expect(onChange).toHaveBeenCalledExactlyOnceWith('wide')
		fireEvent.click(field)
		fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' })
		fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' })
		expect(onChange).toHaveBeenCalledTimes(2)
		expect(screen.queryByRole('listbox')).toBeNull()
		expect(document.activeElement).toBe(field)
	})

	it('has no search when it is short, and says its prompt while nothing is chosen', () => {
		render(
			<Select aria-label="Add" value="" onChange={() => {}}>
				<option value="" disabled>
					Choose one
				</option>
				<option value="a">A</option>
			</Select>
		)
		const field = screen.getByRole('combobox', { name: 'Add' })
		expect(field.textContent).toBe('Choose one')
		expect(selectOptions(field)).toEqual([{ value: 'a', label: 'A' }])
		fireEvent.click(field)
		expect(screen.queryByRole('searchbox')).toBeNull()
	})

	it('closes on Escape and keeps it from the dialog it is in', () => {
		const heard = vi.fn()
		document.addEventListener('keydown', heard, true)
		render(<Several />)
		fireEvent.click(screen.getByRole('combobox'))
		fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
		expect(screen.queryByRole('listbox')).toBeNull()
		expect(heard).not.toHaveBeenCalled()
		document.removeEventListener('keydown', heard, true)
	})

	it('takes several, a group at once, only the chosen, and clears', () => {
		render(<Several start={['Often']} />)
		const field = screen.getByRole('combobox', { name: 'Shuffle from' })
		pickOption(field, 'Top Shelf')
		// In the list's order, whatever the order they were chosen in.
		expect(selectValue(field)).toBe('Top Shelf\nOften')
		expect(field.textContent).toBe('Top Shelf, Often')

		fireEvent.click(field)
		fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'albums' } })
		fireEvent.click(screen.getByRole('button', { name: 'All' }))
		expect(field.textContent).toBe('Top Shelf, Often +2')
		fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
		fireEvent.click(screen.getByRole('button', { name: 'Chosen 4' }))
		expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(4)
		fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
		expect(field.textContent).toBe('Choose a source')
	})
})
