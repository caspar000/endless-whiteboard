// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DAILY_GRID, defaultSetup, type DailySetup, type Widget } from './model'

/** The setup as the Inspector last wrote it, through the store. */
const store = vi.hoisted(() => ({ set: null as null | ((change: (s: DailySetup) => DailySetup) => void) }))
vi.mock('./store', () => ({ updateSetup: (change: (s: DailySetup) => DailySetup) => store.set?.(change) }))
vi.mock('../app/boardLook/iconBridge', () => ({
	CatalogueIcon: ({ name }: { name: string }) => <i data-icon={name} />,
	InlineIconPicker: () => null,
}))

const { Inspector } = await import('./Inspector')

const DAY = '2026-11-30'
let current: DailySetup
let shown: Widget | null

function Harness({ start, onRemove = () => {}, onMove = () => {} }: { start: Widget | null; onRemove?: (id: string) => void; onMove?: (id: string, cell: { col: number; row: number }) => void }) {
	const [setup, setSetup] = useState(() => defaultSetup(DAY))
	const [widget, setWidget] = useState(start)
	current = setup
	shown = widget
	store.set = (change) =>
		setSetup((s) => {
			current = change(s)
			return current
		})
	return (
		<Inspector
			setup={setup}
			widget={widget}
			widgets={widget ? [widget, { id: 'n', type: 'notes', col: 1, row: 0, w: 1, h: 2, config: {} }] : []}
			focus=""
			boards={[]}
			grid={DAILY_GRID}
			onChange={setWidget}
			onMove={onMove}
			onRemove={onRemove}
			onClose={() => setWidget(null)}
			onEditTemplate={() => {}}
		/>
	)
}

/** A block that follows the setup's first template. */
const block = (): Widget => {
	const template = defaultSetup(DAY).templates[0]!
	return { id: 'w', type: 'block', col: 0, row: 2, w: 1, h: 2, config: { templateId: template.id } }
}
const panel = () => within(screen.getByRole('tabpanel'))

afterEach(cleanup)

describe('the Inspector with a widget selected', () => {
	it('shows the widget, where it sits, and the Library’s rail of Contents, Layout and Look', () => {
		render(<Harness start={block()} />)
		const template = current.templates[0]!
		expect(screen.getByText(`Icon-task block · follows ${template.name}`)).toBeTruthy()
		expect(screen.getAllByText('Col 1 · Row 3–4').length).toBeGreaterThan(0)
		const tabs = within(screen.getByRole('tablist', { name: 'Widget sections' })).getAllByRole('tab')
		expect(tabs.map((t) => t.textContent)).toEqual(['Contents', 'Layout', 'Look'])
		expect(screen.getByRole('tab', { name: 'Contents', selected: true })).toBeTruthy()
		fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' })
		expect(screen.getByRole('tab', { name: 'Layout', selected: true })).toBeTruthy()
		expect(panel().getByRole('img', { name: /Page grid, 2 columns by 12 rows/ })).toBeTruthy()
	})

	it('leaves out a tab with nothing to set', () => {
		render(<Harness start={{ id: 'h', type: 'header', col: 0, row: 0, w: 2, h: 2, config: {} }} />)
		expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Layout'])
	})

	it('changes the height and moves the widget from the Layout tab', () => {
		const onMove = vi.fn()
		render(<Harness start={block()} onMove={onMove} />)
		fireEvent.click(screen.getByRole('tab', { name: 'Layout' }))
		fireEvent.click(panel().getByRole('button', { name: 'One row taller' }))
		expect(shown?.h).toBe(3)
		expect(panel().getByRole('button', { name: 'Move left one cell' })).toHaveProperty('disabled', true)
		fireEvent.click(panel().getByRole('button', { name: 'Move down one cell' }))
		expect(onMove).toHaveBeenCalledWith('w', { col: 0, row: 3 })
	})

	it('takes an icon task out on this block alone, and Reset to template brings the template’s back', () => {
		render(<Harness start={block()} />)
		const template = current.templates[0]!
		const first = current.iconTasks.find((t) => t.id === template.iconTaskIds[0])!
		fireEvent.click(panel().getByRole('button', { name: `Take ${first.name} out` }))
		expect(shown?.config.contents?.iconTaskIds).toEqual(template.iconTaskIds.slice(1))
		expect(current.templates[0]!.iconTaskIds).toEqual(template.iconTaskIds)
		expect(screen.getByText(`Icon-task block · changed from ${template.name}`)).toBeTruthy()
		fireEvent.click(panel().getByRole('button', { name: /Reset to template/ }))
		expect(shown?.config.contents).toBeUndefined()
	})

	it('chooses no template from the card, keeping what the block showed as its own', () => {
		render(<Harness start={block()} />)
		const template = current.templates[0]!
		fireEvent.click(panel().getByRole('button', { name: /Change template/ }))
		fireEvent.click(within(panel().getByRole('group', { name: 'Choose a template' })).getByRole('button', { name: /None/ }))
		expect(shown?.config.templateId).toBeUndefined()
		expect(shown?.config.contents?.iconTaskIds).toEqual(template.iconTaskIds)
		expect(panel().getByText('Its own tasks. Nothing links it to the Library.')).toBeTruthy()
	})

	it('names the block and hides its heading from the Look tab', () => {
		render(<Harness start={block()} />)
		fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
		fireEvent.change(panel().getByRole('textbox', { name: 'Name' }), { target: { value: 'DAWN' } })
		expect(shown?.title).toBe('DAWN')
		fireEvent.click(panel().getByRole('switch', { name: 'Show the heading' }))
		expect(shown?.config.hideTitle).toBe(true)
	})

	it('previews the icon grid as the page lays it out, from the rows alone too', () => {
		render(<Harness start={block()} />)
		const n = current.templates[0]!.iconTaskIds.length
		fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
		const tiles = () => panel().getByLabelText('Print preview').querySelector<HTMLElement>('.lb-daily-lib__ptiles')!
		expect(tiles().style.gridTemplateColumns).toBe('')
		fireEvent.change(panel().getByRole('combobox', { name: 'Rows' }), { target: { value: '2' } })
		expect(shown?.config.iconRows).toBe(2)
		expect(tiles().style.gridTemplateColumns).toBe(`repeat(${Math.ceil(n / 2)}, minmax(0, 1fr))`)
		fireEvent.change(panel().getByRole('combobox', { name: 'Columns' }), { target: { value: '1' } })
		expect(tiles().style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))')
	})

	it('asks before it removes, from the footer', () => {
		const onRemove = vi.fn()
		render(<Harness start={block()} onRemove={onRemove} />)
		fireEvent.click(screen.getByRole('button', { name: /from layout$/ }))
		const ask = within(screen.getByRole('group', { name: 'Remove from this layout?' }))
		fireEvent.click(ask.getByRole('button', { name: 'Cancel' }))
		expect(onRemove).not.toHaveBeenCalled()
		fireEvent.click(screen.getByRole('button', { name: /from layout$/ }))
		fireEvent.click(within(screen.getByRole('group', { name: 'Remove from this layout?' })).getByRole('button', { name: 'Remove' }))
		expect(onRemove).toHaveBeenCalledWith('w')
	})
})

describe('the Inspector with nothing selected', () => {
	it('holds the page settings in a rail of Areas, Week and Numbers', () => {
		render(<Harness start={null} />)
		expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Areas', 'Week', 'Numbers'])
		expect(panel().getByRole('region', { name: 'Areas you rotate through' })).toBeTruthy()
		fireEvent.click(screen.getByRole('tab', { name: 'Numbers' }))
		const before = current.metrics.length
		fireEvent.click(panel().getByRole('button', { name: /Add number/ }))
		expect(current.metrics.length).toBe(before + 1)
		fireEvent.click(screen.getByRole('tab', { name: 'Week' }))
		const carry = panel().getByRole('switch', { name: 'Carry unticked tasks' })
		fireEvent.click(carry)
		expect(current.carryTasks).toBe(!defaultSetup(DAY).carryTasks)
	})
})
