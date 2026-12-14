// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSetup, type DailySetup, type Widget } from './model'

/** The setup as the Library last wrote it, through the store. */
const store = vi.hoisted(() => ({ set: null as null | ((change: (s: DailySetup) => DailySetup) => void) }))
vi.mock('./store', () => ({ updateSetup: (change: (s: DailySetup) => DailySetup) => store.set?.(change) }))
// The icon catalogue loads lazily in the app; here an icon is its name, and the picker one choice.
vi.mock('../app/boardLook/iconBridge', () => ({
	CatalogueIcon: ({ name }: { name: string }) => <i data-icon={name} />,
	InlineIconPicker: ({ onPick }: { onPick: (name: string | null) => void }) => (
		<button type="button" onClick={() => onPick('star')}>
			Pick star
		</button>
	),
}))

const { Library } = await import('./Library')

const DAY = '2026-11-30'
let current: DailySetup

function Harness({ widgets = [], mode = 'daily', onAdd = () => true, onSelect = () => {}, reveal = null }: Partial<Parameters<typeof Library>[0]>) {
	const [setup, setSetup] = useState(() => defaultSetup(DAY))
	current = setup
	store.set = (change) =>
		setSetup((s) => {
			current = change(s)
			return current
		})
	return <Library mode={mode} setup={setup} widgets={widgets} onAdd={onAdd} onSelect={onSelect} reveal={reveal} />
}

const widget = (id: string, type: Widget['type'], config: Widget['config'] = {}): Widget => ({ id, type, col: 0, row: 0, w: 1, h: 1, config })
const editor = () => within(screen.getByRole('region', { name: 'Editor' }))
const list = () => within(screen.getByRole('tabpanel'))

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

describe('the Library’s sections', () => {
	it('opens on the widgets, grouped by what they are for, and moves between sections by click or arrow', () => {
		render(<Harness />)
		expect(screen.getByRole('tab', { name: 'Widgets', selected: true })).toBeTruthy()
		expect(list().getByRole('region', { name: 'Plan the day' })).toBeTruthy()
		expect(list().getByRole('region', { name: 'Write & draw' })).toBeTruthy()

		fireEvent.click(screen.getByRole('tab', { name: 'Templates' }))
		expect(screen.getByRole('tab', { name: 'Templates', selected: true })).toBeTruthy()
		expect(list().getByRole('button', { name: /^Edit template MORNING/ })).toBeTruthy()

		fireEvent.keyDown(screen.getByRole('tab', { name: 'Templates' }), { key: 'ArrowRight' })
		expect(screen.getByRole('tab', { name: 'Icon tasks', selected: true })).toBeTruthy()
		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Icon tasks' }))
		expect(list().getByRole('button', { name: /Brush teeth/ })).toBeTruthy()
	})
})

describe('adding from the Library', () => {
	it('says Added only once the widget is on the page', () => {
		const onAdd = vi.fn(() => true)
		render(<Harness onAdd={onAdd} />)
		const add = screen.getByRole('button', { name: 'Add Notes' })
		fireEvent.click(add)
		expect(onAdd).toHaveBeenCalledWith({ kind: 'new', type: 'notes' })
		expect(add.textContent).toBe('Added')
		act(() => void vi.advanceTimersByTime(1500))
		expect(add.textContent).toBe('Add')
	})

	it('says nothing when the page had no room for it', () => {
		render(<Harness onAdd={() => false} />)
		const add = screen.getByRole('button', { name: 'Add Notes' })
		fireEvent.click(add)
		expect(add.textContent).toBe('Add')
		fireEvent.click(screen.getByRole('tab', { name: 'Templates' }))
		const block = list().getByRole('button', { name: 'Add a block of MORNING to the page' })
		fireEvent.click(block)
		expect(block.textContent).toBe('Add')
	})

	it('on a daily page, marks a widget already there and still adds another, without dragging', () => {
		const onAdd = vi.fn(() => true)
		const onSelect = vi.fn()
		render(<Harness widgets={[widget('p1', 'physical')]} onAdd={onAdd} onSelect={onSelect} />)
		fireEvent.click(screen.getByRole('button', { name: 'Physical is on the page. Select it' }))
		expect(onSelect).toHaveBeenCalledWith('p1')
		fireEvent.click(screen.getByRole('button', { name: 'Add another Physical' }))
		expect(onAdd).toHaveBeenCalledWith({ kind: 'new', type: 'physical' })
	})

	it('offers the fasting widget with the physical one, to add to the daily page', () => {
		const onAdd = vi.fn(() => true)
		render(<Harness onAdd={onAdd} />)
		expect(within(list().getByRole('region', { name: 'Do' })).getByText('A fasting timer on a ring that fills')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Add Fasting' }))
		expect(onAdd).toHaveBeenCalledWith({ kind: 'new', type: 'fasting' })
	})

	it('on the review, which holds one of each, selects the one there instead of adding', () => {
		const onSelect = vi.fn()
		render(<Harness mode="review" widgets={[widget('h1', 'habits')]} onSelect={onSelect} />)
		expect(screen.queryByRole('button', { name: /Add (another )?Habits/ })).toBeNull()
		fireEvent.click(screen.getByRole('button', { name: 'Habits is on the page. Select it' }))
		expect(onSelect).toHaveBeenCalledWith('h1')
		expect(screen.getByRole('button', { name: 'Add Logs' })).toBeTruthy()
	})
})

describe('a template’s editor', () => {
	const open = (name: string) => {
		fireEvent.click(screen.getByRole('tab', { name: 'Templates' }))
		// A click focuses the button in a browser; fireEvent does only the click.
		const card = list().getByRole('button', { name: new RegExp(`^Edit template ${name}`) })
		card.focus()
		fireEvent.click(card)
	}

	it('opens over the list with focus on the way back, and goes back to the card that opened it', () => {
		render(<Harness />)
		open('MORNING')
		const back = editor().getByRole('button', { name: 'Templates' })
		expect(document.activeElement).toBe(back)
		expect((editor().getByRole('textbox', { name: 'Block template' }) as HTMLInputElement).value).toBe('MORNING')
		fireEvent.click(back)
		expect(screen.queryByRole('textbox', { name: 'Block template' })?.closest('[inert]')).toBeTruthy()
		expect(document.activeElement).toBe(list().getByRole('button', { name: /^Edit template MORNING/ }))
	})

	it('switches icon tasks on and off, orders them and holds the checklist, for the template itself', () => {
		render(<Harness />)
		open('MORNING')
		const morning = () => current.templates.find((t) => t.name === 'MORNING')!
		const before = morning().iconTaskIds.length
		const draw = editor().getByRole('button', { name: 'Draw' })
		expect(draw.getAttribute('aria-pressed')).toBe('false')
		fireEvent.click(draw)
		expect(morning().iconTaskIds.length).toBe(before + 1)
		expect(editor().getByRole('region', { name: 'Print preview' }).textContent).toContain('Draw')

		// Last in the print order, then moved up one.
		fireEvent.click(editor().getByRole('button', { name: 'Move Draw up' }))
		const ids = morning().iconTaskIds
		expect(current.iconTasks.find((t) => t.id === ids[ids.length - 2])?.name).toBe('Draw')

		const field = editor().getByRole('textbox', { name: 'New item' })
		fireEvent.change(field, { target: { value: 'Lay out clothes' } })
		fireEvent.keyDown(field, { key: 'Enter' })
		expect(morning().items.map((i) => i.text)).toEqual(['Lay out clothes'])
		expect((field as HTMLInputElement).value).toBe('')
		fireEvent.click(editor().getByRole('button', { name: 'Remove Lay out clothes' }))
		expect(morning().items).toEqual([])
	})

	it('deletes only once asked twice, and goes back to the list', () => {
		render(<Harness />)
		open('EVENING')
		fireEvent.click(editor().getByRole('button', { name: 'Delete' }))
		fireEvent.click(editor().getByRole('button', { name: 'Cancel' }))
		expect(current.templates.some((t) => t.name === 'EVENING')).toBe(true)
		fireEvent.click(editor().getByRole('button', { name: 'Delete' }))
		fireEvent.click(editor().getByRole('button', { name: 'Delete template' }))
		expect(current.templates.some((t) => t.name === 'EVENING')).toBe(false)
		expect(list().queryByRole('button', { name: /^Edit template EVENING/ })).toBeNull()
		expect(screen.getByRole('region', { name: 'Editor' }).hasAttribute('inert')).toBe(true)
	})

	it('cannot add a block to the review', () => {
		render(<Harness mode="review" />)
		open('MORNING')
		expect((editor().getByRole('button', { name: 'Add a block of this template to the page' }) as HTMLButtonElement).disabled).toBe(true)
	})

	it('opens straight from the Inspector’s Edit template', () => {
		const { rerender } = render(<Harness />)
		const id = current.templates.find((t) => t.name === 'HABITS')!.id
		rerender(<Harness reveal={{ id, n: 1 }} />)
		expect((editor().getByRole('textbox', { name: 'Block template' }) as HTMLInputElement).value).toBe('HABITS')
		expect(screen.getByRole('tab', { name: 'Templates', selected: true })).toBeTruthy()
	})
})

describe('an icon task’s editor', () => {
	it('renames it, changes its icon, opens a template that uses it and comes back', () => {
		render(<Harness />)
		fireEvent.click(screen.getByRole('tab', { name: 'Icon tasks' }))
		fireEvent.click(list().getByRole('button', { name: /^Brush teeth/ }))
		const id = current.iconTasks.find((t) => t.name === 'Brush teeth')!.id
		fireEvent.change(editor().getByRole('textbox', { name: 'Icon task' }), { target: { value: 'Brush' } })
		fireEvent.click(editor().getByRole('button', { name: 'Pick star' }))
		expect(current.iconTasks.find((t) => t.id === id)).toMatchObject({ name: 'Brush', icon: 'star' })

		fireEvent.click(editor().getByRole('button', { name: /MORNING/ }))
		expect((editor().getByRole('textbox', { name: 'Block template' }) as HTMLInputElement).value).toBe('MORNING')
		// Back, named after the icon task it goes back to (a chip of the same name is in the editor too).
		const back = screen.getByRole('region', { name: 'Editor' }).querySelector<HTMLButtonElement>('.lb-daily-lib__back')!
		expect(back.textContent).toBe('Brush')
		fireEvent.click(back)
		expect((editor().getByRole('textbox', { name: 'Icon task' }) as HTMLInputElement).value).toBe('Brush')
		fireEvent.click(editor().getByRole('button', { name: 'Icon tasks' }))
		expect(screen.getByRole('region', { name: 'Editor' }).hasAttribute('inert')).toBe(true)
	})

	it('deletes it from every template that uses it', () => {
		render(<Harness />)
		fireEvent.click(screen.getByRole('tab', { name: 'Icon tasks' }))
		fireEvent.click(list().getByRole('button', { name: /^Shower/ }))
		const id = current.iconTasks.find((t) => t.name === 'Shower')!.id
		fireEvent.click(editor().getByRole('button', { name: 'Delete' }))
		expect(editor().getByText(/taken out of every template that uses it: MORNING/)).toBeTruthy()
		fireEvent.click(editor().getByRole('button', { name: 'Delete icon task' }))
		expect(current.iconTasks.some((t) => t.id === id)).toBe(false)
		expect(current.templates.some((t) => t.iconTaskIds.includes(id))).toBe(false)
	})
})
