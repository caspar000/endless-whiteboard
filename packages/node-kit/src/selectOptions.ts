import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { foldText } from './itemMarks'

/**
 * What a `Select` offers, read from the `<option>` and `<optgroup>` elements written inside it, and how
 * a search and a filter narrow it. Pure, so it is tested without a DOM.
 */

export interface SelectOption {
	value: string
	label: string
	/** The `<optgroup>` it is under, or ''. */
	group: string
	disabled: boolean
}

/** The text of what an option holds: a string, a number, or several of them. */
function textOf(node: ReactNode): string {
	if (typeof node === 'string' || typeof node === 'number') return String(node)
	if (Array.isArray(node)) return node.map(textOf).join('')
	if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
	return ''
}

interface OptionElementProps {
	value?: string | number
	label?: string
	disabled?: boolean
	children?: ReactNode
}

/** The options in a `Select`'s children, in order. Anything else in there is left out. */
export function readOptions(children: ReactNode, group = '', disabled = false): SelectOption[] {
	return Children.toArray(children).flatMap((child): SelectOption[] => {
		if (!isValidElement<OptionElementProps>(child)) return []
		const { props } = child
		if (child.type === Fragment) return readOptions(props.children, group, disabled)
		if (child.type === 'optgroup') return readOptions(props.children, props.label ?? '', disabled || !!props.disabled)
		if (child.type !== 'option') return []
		const label = props.label ?? textOf(props.children)
		return [{ value: String(props.value ?? label), label: label.trim(), group, disabled: disabled || !!props.disabled }]
	})
}

/** What a group is a part of: "Feeds" for "Feeds: Categories". A filter offers these, not every group. */
export const groupKind = (group: string): string => group.split(': ')[0] ?? ''

/** The kinds of group there are, in order: what the filter's buttons are. */
export function groupKinds(options: readonly SelectOption[]): string[] {
	return [...new Set(options.map((o) => groupKind(o.group)).filter(Boolean))]
}

/** The options every typed word is in, by label or group, of the kind chosen (`null` for all). */
export function matchOptions(options: readonly SelectOption[], query: string, kind: string | null): SelectOption[] {
	const words = foldText(query).split(' ').filter(Boolean)
	return options.filter((o) => {
		if (kind !== null && groupKind(o.group) !== kind) return false
		if (!words.length) return true
		const text = foldText(`${o.label} ${o.group}`)
		return words.every((w) => text.includes(w))
	})
}

/** What several chosen options are called on the closed field: "Top Shelf", "Top Shelf, Often", "Top Shelf, Often +2". */
export function chosenLabel(labels: readonly string[]): string {
	return labels.length <= 2 ? labels.join(', ') : `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`
}
