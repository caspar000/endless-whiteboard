import { fireEvent } from '@testing-library/react'

/**
 * For tests: the options of a `Select`, and choosing one, as a person does. Opens the list, and leaves
 * it closed.
 */

const field = (el: HTMLElement) => {
	if (!el.classList.contains('lb-select')) throw new Error('Not a Select')
	return el
}

function openList(el: HTMLElement): HTMLElement {
	if (field(el).getAttribute('aria-expanded') !== 'true') fireEvent.click(el)
	return el.nextElementSibling as HTMLElement
}

/** The value a `Select` has: several, one to a line, when it takes several. */
export const selectValue = (el: HTMLElement): string => field(el).dataset.value ?? ''

/** What a `Select` offers now. */
export function selectOptions(el: HTMLElement): Array<{ value: string; label: string }> {
	const options = Array.from(openList(el).querySelectorAll<HTMLElement>('[role="option"]')).map((o) => ({ value: o.dataset.value ?? '', label: o.textContent ?? '' }))
	fireEvent.click(el)
	return options
}

/** Chooses an option by its value, or turns it on or off when the `Select` takes several. */
export function pickOption(el: HTMLElement, value: string): void {
	const option = Array.from(openList(el).querySelectorAll<HTMLElement>('[role="option"]')).find((o) => o.dataset.value === value)
	if (!option) throw new Error(`No option "${value}"`)
	fireEvent.click(option)
	if (el.getAttribute('aria-expanded') === 'true') fireEvent.click(el)
}
