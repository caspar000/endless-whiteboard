import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { chosenLabel, groupKinds, matchOptions, readOptions, type SelectOption } from './selectOptions'

/**
 * The app's own `<select>`: a field that opens a list you can search, filter, and, with `multiple`,
 * choose several from. It takes the same `<option>` and `<optgroup>` children a browser's does, and
 * hands `onChange` the value rather than an event.
 *
 * The list stays where it is written in the page and is shown with the popover API, which draws it over
 * everything at its natural size. So a card's edge can't clip it and the board's zoom can't scale it,
 * and a menu it is opened from still sees a click in the list as a click inside itself.
 */

/** A list longer than this has a search field. Several choices always do. */
const SEARCH_FROM = 8
/** The most options drawn at once. A search narrows the rest. */
const DRAWN = 300
const GAP = 4
const MARGIN = 8
const MIN_WIDTH = 200
const MAX_HEIGHT = 380
/** A browser without popovers would never show one. There the list is only `position: fixed`. */
const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype ? 'manual' : undefined

interface CommonProps {
	id?: string
	className?: string
	style?: CSSProperties
	disabled?: boolean
	autoFocus?: boolean
	title?: string
	/** Said while nothing is chosen. An option with an empty value and `disabled` says it too. */
	placeholder?: string
	'aria-label'?: string
	'data-set'?: string
	/** `<option>` and `<optgroup>` elements. */
	children: ReactNode
}

export type SelectProps = CommonProps &
	(
		| { multiple?: false; value: string | number; onChange: (value: string) => void }
		| { multiple: true; value: readonly string[]; onChange: (values: string[]) => void }
	)

/**
 * The open list's keys. One listener, added as the module loads, so it is ahead of every other one on
 * the window: Escape closes the list and not the dialog it is in, and a letter is never a board's tool.
 */
let openKeys: ((e: KeyboardEvent) => void) | null = null
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => openKeys?.(e), { capture: true })

export function Select(props: SelectProps) {
	const { id, className, style, disabled = false, autoFocus, title, placeholder, children } = props
	const options = useMemo(() => readOptions(children), [children])
	const chosen = useMemo(() => (props.multiple ? [...props.value] : [String(props.value)]), [props.multiple, props.value])
	const [open, setOpen] = useState(false)
	/** What was typed on the closed field, which opens the list already searched. */
	const [typed, setTyped] = useState('')
	const field = useRef<HTMLButtonElement>(null)
	const listId = useId()

	// An empty value that can't be chosen is only there to be said while nothing is.
	const prompt = options.find((o) => o.value === '' && o.disabled)
	const offered = useMemo(() => options.filter((o) => o !== prompt), [options, prompt])
	const labels = chosen.flatMap((v) => offered.find((o) => o.value === v)?.label ?? [])
	const empty = labels.length === 0

	const close = useCallback((refocus: boolean) => {
		setOpen(false)
		if (refocus) field.current?.focus()
	}, [])

	const pick = (values: readonly string[]) => {
		if (props.multiple) {
			// In the list's order. One that is chosen and no longer offered is kept, at the end.
			const wanted = new Set(values)
			props.onChange([...offered.map((o) => o.value).filter((v) => wanted.has(v)), ...values.filter((v) => !offered.some((o) => o.value === v))])
			return
		}
		close(true)
		if (values[0] !== undefined && values[0] !== String(props.value)) props.onChange(values[0])
	}

	const show = (first = '') => {
		if (disabled) return
		setTyped(first)
		setOpen(true)
	}

	return (
		<>
			<button
				type="button"
				ref={field}
				id={id}
				role="combobox"
				className={`lb-select${empty ? ' lb-select--empty' : ''}${className ? ` ${className}` : ''}`}
				style={style}
				title={title}
				disabled={disabled}
				autoFocus={autoFocus}
				aria-label={props['aria-label']}
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls={open ? listId : undefined}
				data-set={props['data-set']}
				data-value={chosen.join('\n')}
				onClick={() => (open ? close(false) : show())}
				onKeyDown={(e) => {
					if (open || e.metaKey || e.ctrlKey || e.altKey) return
					const opens = e.key === 'ArrowDown' || e.key === 'ArrowUp'
					const letter = e.key.length === 1 && e.key !== ' '
					if (opens || letter) {
						e.preventDefault()
						show(letter ? e.key : '')
					}
					if (opens || letter || e.key === ' ' || e.key === 'Enter') e.stopPropagation()
				}}
			>
				<span className="lb-select__label">{empty ? (prompt?.label ?? placeholder ?? '') : chosenLabel(labels)}</span>
				<ChevronDown size={14} aria-hidden className="lb-select__caret" />
			</button>
			{open && (
				<SelectList
					id={listId}
					field={field}
					label={props['aria-label'] ?? placeholder ?? 'Options'}
					options={offered}
					chosen={chosen}
					multiple={!!props.multiple}
					typed={typed}
					onPick={pick}
					onClose={close}
				/>
			)}
		</>
	)
}

/** The room under a field, and over it. */
function room(at: DOMRect) {
	return { below: window.innerHeight - at.bottom - GAP - MARGIN, above: at.top - GAP - MARGIN }
}

/** Puts the list under its field, or over it (`up`), and always on screen. */
function place(field: HTMLElement, list: HTMLElement, up: boolean) {
	const at = field.getBoundingClientRect()
	const { below, above } = room(at)
	const width = Math.min(Math.max(at.width, MIN_WIDTH), window.innerWidth - MARGIN * 2)
	list.style.minWidth = `${width}px`
	list.style.maxHeight = `${Math.max(120, Math.min(MAX_HEIGHT, up ? above : below))}px`
	list.style.left = `${Math.max(MARGIN, Math.min(at.left, window.innerWidth - Math.max(width, list.offsetWidth) - MARGIN))}px`
	list.style.top = up ? 'auto' : `${at.bottom + GAP}px`
	list.style.bottom = up ? `${window.innerHeight - at.top + GAP}px` : 'auto'
}

function SelectList({
	id,
	field,
	label,
	options,
	chosen,
	multiple,
	typed,
	onPick,
	onClose,
}: {
	id: string
	field: React.RefObject<HTMLButtonElement | null>
	label: string
	options: readonly SelectOption[]
	chosen: readonly string[]
	multiple: boolean
	typed: string
	onPick: (values: readonly string[]) => void
	onClose: (refocus: boolean) => void
}) {
	const searches = multiple || options.length >= SEARCH_FROM
	const [query, setQuery] = useState(searches ? typed : '')
	const [kind, setKind] = useState<string | null>(null)
	const [onlyChosen, setOnlyChosen] = useState(false)
	const root = useRef<HTMLDivElement>(null)
	const search = useRef<HTMLInputElement>(null)
	const list = useRef<HTMLDivElement>(null)
	const kinds = useMemo(() => (searches ? groupKinds(options) : []), [searches, options])
	const isChosen = useMemo(() => new Set(chosen), [chosen])

	const matched = matchOptions(options, query, kind).filter((o) => !onlyChosen || isChosen.has(o.value))
	const shown = matched.slice(0, DRAWN)
	const [active, setActive] = useState(() => Math.max(0, typed && !searches ? startingWith(options, typed, -1) : shown.findIndex((o) => isChosen.has(o.value))))
	const at = Math.min(active, shown.length - 1)

	const toggle = (option: SelectOption | undefined) => {
		if (!option || option.disabled) return
		if (!multiple) return onPick([option.value])
		onPick(isChosen.has(option.value) ? chosen.filter((v) => v !== option.value) : [...chosen, option.value])
	}
	const toggleGroup = (group: string) => {
		const values = matched.filter((o) => o.group === group && !o.disabled).map((o) => o.value)
		const all = values.every((v) => isChosen.has(v))
		onPick(all ? chosen.filter((v) => !values.includes(v)) : [...new Set([...chosen, ...values])])
	}
	const narrow = (change: () => void) => {
		change()
		setActive(0)
	}

	// Shown over everything, placed under its field, and kept there while the board or a page moves.
	useLayoutEffect(() => {
		const el = root.current
		if (!el) return
		el.showPopover?.()
		// Over or under is settled as it opens, so a search that shortens the list doesn't move it across.
		const { below, above } = field.current ? room(field.current.getBoundingClientRect()) : { below: 0, above: 0 }
		const up = below < Math.min(MAX_HEIGHT, el.scrollHeight) && above > below
		let frame = 0
		const follow = () => {
			if (field.current) place(field.current, el, up)
			frame = requestAnimationFrame(follow)
		}
		follow()
		// A touch keyboard opens only when the search is asked for.
		const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
		;(searches && !touch ? search.current : list.current)?.focus({ preventScroll: true })
		return () => cancelAnimationFrame(frame)
	}, [field, searches])

	// The board pans on a wheel it hears from anywhere inside it.
	useEffect(() => {
		const el = root.current
		const hold = (e: WheelEvent) => e.stopPropagation()
		el?.addEventListener('wheel', hold)
		return () => el?.removeEventListener('wheel', hold)
	}, [])

	useEffect(() => {
		const outside = (e: PointerEvent) => {
			const target = e.target as Node
			if (!root.current?.contains(target) && !field.current?.contains(target)) onClose(false)
		}
		window.addEventListener('pointerdown', outside, true)
		return () => window.removeEventListener('pointerdown', outside, true)
	}, [field, onClose])

	useEffect(() => {
		list.current?.querySelector('[data-active]')?.scrollIntoView?.({ block: 'nearest' })
	}, [at, query, kind])

	const keys = useRef<(e: KeyboardEvent) => void>(() => {})
	keys.current = (e) => {
		const target = e.target as Node
		if (e.isComposing || !(root.current?.contains(target) || field.current?.contains(target))) return
		// Nothing typed here is for the board, or for the dialog the field is in.
		e.stopImmediatePropagation()
		const step = (to: number) => setActive(Math.max(0, Math.min(shown.length - 1, to)))
		const typing = target === search.current
		if (e.key === 'Escape') onClose(true)
		else if (e.key === 'Tab') return onClose(true)
		else if (e.key === 'ArrowDown') step(at + 1)
		else if (e.key === 'ArrowUp') step(at - 1)
		else if (e.key === 'PageDown') step(at + 8)
		else if (e.key === 'PageUp') step(at - 8)
		else if (!typing && e.key === 'Home') step(0)
		else if (!typing && e.key === 'End') step(shown.length - 1)
		else if (e.key === 'Enter' || (e.key === ' ' && !typing)) {
			// A button in the list (a filter, Clear) is pressed as itself.
			if (target instanceof HTMLButtonElement && target !== field.current) return
			toggle(shown[at])
		} else if (!typing && !searches && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
			const found = startingWith(shown, e.key, at)
			if (found >= 0) setActive(found)
		} else return
		e.preventDefault()
	}
	useEffect(() => {
		const mine = (e: KeyboardEvent) => keys.current(e)
		openKeys = mine
		return () => {
			if (openKeys === mine) openKeys = null
		}
	}, [])

	const optionId = (i: number) => `${id}-${i}`
	const quiet = (e: MouseEvent) => {
		// Inside a `<label>`, a click would be passed on to the field and close the list again.
		e.preventDefault()
		e.stopPropagation()
	}

	return (
		<div ref={root} popover={POPOVER} className="lb-select-pop" onClick={quiet} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
			{searches && (
				<div className="lb-select-pop__search">
					<Search size={14} aria-hidden />
					<input
						ref={search}
						type="search"
						value={query}
						placeholder="Search"
						aria-label={`Search ${label}`}
						aria-controls={id}
						aria-activedescendant={at >= 0 ? optionId(at) : undefined}
						autoComplete="off"
						spellCheck={false}
						onChange={(e) => narrow(() => setQuery(e.target.value))}
					/>
				</div>
			)}
			{(kinds.length > 1 || multiple) && (
				<div className="lb-select-pop__filters" role="group" aria-label="Filter">
					{multiple && (
						<button type="button" aria-pressed={onlyChosen} onClick={() => narrow(() => setOnlyChosen(!onlyChosen))}>
							Chosen {chosen.length}
						</button>
					)}
					{kinds.length > 1 &&
						kinds.map((k) => (
							<button key={k} type="button" aria-pressed={kind === k} onClick={() => narrow(() => setKind(kind === k ? null : k))}>
								{k}
							</button>
						))}
				</div>
			)}
			<div ref={list} id={id} className="lb-select-pop__list" role="listbox" tabIndex={-1} aria-label={label} aria-multiselectable={multiple || undefined} aria-activedescendant={at >= 0 ? optionId(at) : undefined}>
				{shown.map((option, i) => (
					<div key={`${option.group}/${option.value}`} role="presentation">
						{option.group && option.group !== shown[i - 1]?.group && (
							<div className="lb-select-pop__group" role="presentation">
								<span>{option.group}</span>
								{multiple && (
									<button type="button" onClick={() => toggleGroup(option.group)}>
										{matched.filter((o) => o.group === option.group).every((o) => o.disabled || isChosen.has(o.value)) ? 'None' : 'All'}
									</button>
								)}
							</div>
						)}
						<div
							id={optionId(i)}
							role="option"
							className="lb-select-pop__option"
							aria-selected={isChosen.has(option.value)}
							aria-disabled={option.disabled || undefined}
							data-value={option.value}
							data-active={i === at ? '' : undefined}
							onPointerMove={() => i !== at && setActive(i)}
							onClick={() => toggle(option)}
						>
							{multiple ? <span className="lb-select-pop__box">{isChosen.has(option.value) && <Check size={11} strokeWidth={3} aria-hidden />}</span> : null}
							<span className="lb-select-pop__name">{option.label || '\u00a0'}</span>
							{!multiple && isChosen.has(option.value) && <Check size={14} aria-hidden className="lb-select-pop__tick" />}
						</div>
					</div>
				))}
				{shown.length === 0 && <p className="lb-select-pop__none">{options.length ? 'Nothing matches' : 'Nothing to choose from'}</p>}
				{matched.length > shown.length && <p className="lb-select-pop__none">{(matched.length - shown.length).toLocaleString('en')} more. Search to narrow them.</p>}
			</div>
			{multiple && (
				<div className="lb-select-pop__foot">
					<button type="button" disabled={chosen.length === 0} onClick={() => onPick([])}>
						<X size={12} aria-hidden /> Clear
					</button>
					<button type="button" className="lb-select-pop__done" onClick={() => onClose(true)}>
						Done
					</button>
				</div>
			)}
		</div>
	)
}

/** The next option after `from` starting with a letter, going round. -1 for none. */
function startingWith(options: readonly SelectOption[], letter: string, from: number): number {
	for (let i = 1; i <= options.length; i++) {
		const at = (from + i + options.length) % options.length
		if (options[at]!.label.toLowerCase().startsWith(letter.toLowerCase())) return at
	}
	return -1
}
