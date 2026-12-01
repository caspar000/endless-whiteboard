// @vitest-environment jsdom
import { useValue } from '@lifeboard/canvas'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BlobStore } from '../platform/PlatformAdapter'
import { DailyContext, type DailyContextValue } from './context'
import { defaultSetup, newPage, type Day, type Widget } from './model'

// The icon catalogue loads lazily in the app; the fasting widget draws none of it.
vi.mock('../app/boardLook/iconBridge', () => ({ CatalogueIcon: () => null, InlineIconPicker: () => null }))

const { dailyPages, updatePage } = await import('./store')
const { DailyWidget } = await import('./widgets')

const HOUR = 3_600_000
const at = (iso: string) => new Date(iso).getTime()
const setup = defaultSetup('2026-11-30')
const fasting = (goalHours?: number): Widget => ({ id: 'fast', type: 'fasting', col: 1, row: 8, w: 1, h: 3, config: goalHours ? { goalHours } : {} })

/** The widget on a day's page, read from and written to the vault's store as the daily screen does. */
function Page({ day, widget }: { day: Day; widget: Widget }) {
	const pages = useValue('test:daily-pages', () => dailyPages.get(), [])
	const page = pages[day] ?? newPage(day)
	const value: DailyContextValue = {
		setup,
		day,
		page,
		pages,
		plans: {},
		plan: undefined,
		months: {},
		focus: '',
		editing: false,
		blobs: {} as BlobStore,
		boards: [],
		updatePage: (change) => updatePage(day, change, page),
		openDay: () => {},
		openReview: () => {},
		openBoard: () => {},
	}
	return (
		<DailyContext.Provider value={value}>
			<DailyWidget widget={widget} />
		</DailyContext.Provider>
	)
}

const ring = () => screen.getByRole('img')
/** The current lap's arc: the last gradient layer drawn on the ring. */
const arc = () => [...document.querySelectorAll<HTMLElement>('.lb-fast-ring__arc:not(.lb-fast-ring__track)')].at(-1)?.style.backgroundImage ?? ''
const time = () => document.querySelector('.lb-fast__time')?.textContent

/** Moves the clock on, and lets the widget's second-by-second timer catch up. */
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
	vi.useFakeTimers()
	dailyPages.replace({})
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

describe('the fasting widget', () => {
	it('is drawn on the daily page by its type, ready to start on today’s page', () => {
		vi.setSystemTime(at('2026-11-30T08:00'))
		render(<Page day="2026-11-30" widget={fasting()} />)
		expect(screen.getByRole('heading', { name: 'FASTING' })).toBeTruthy()
		expect(screen.getByText('16h goal')).toBeTruthy()
		expect(time()).toBe('00:00:00')
		expect(screen.getByText('Ready to fast')).toBeTruthy()
		expect(ring().getAttribute('aria-label')).toBe('No fast running')
		expect(arc()).toBe('')
	})

	it('starts, fills the ring through the zones as the hours pass, and stops when ended', () => {
		vi.setSystemTime(at('2026-11-30T08:00'))
		render(<Page day="2026-11-30" widget={fasting()} />)
		fireEvent.click(screen.getByRole('button', { name: /Start fast/ }))
		expect(dailyPages.one('2026-11-30')?.fast).toEqual({ start: at('2026-11-30T08:00') })
		expect(screen.getByText('Fed')).toBeTruthy()

		wait(8 * HOUR)
		expect(time()).toBe('08:00:00')
		expect(ring().getAttribute('aria-label')).toBe('8 of 16 hours fasted')
		expect(screen.getByText('Early fast')).toBeTruthy()
		// Half the circle, from the first zone's light blue past the second's start at 5h.
		expect(arc()).toMatch(/^conic-gradient\(from 0deg, rgb\(147, 197, 253\) 0deg, rgb\(96, 165, 250\) 112\.5deg, .* 180deg, transparent 180deg\)$/)

		wait(6 * HOUR)
		expect(screen.getByText('Fat mobilization')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: /End fast/ }))
		expect(dailyPages.one('2026-11-30')?.fast).toEqual({ start: at('2026-11-30T08:00'), end: at('2026-11-30T22:00') })
		wait(HOUR)
		expect(time()).toBe('14:00:00')
		expect(screen.getByText('Fasted · 16h')).toBeTruthy()
		expect(screen.getByRole('button', { name: /Start a new fast/ })).toBeTruthy()
	})

	it('says the goal is reached, and starts a second lap over the first', () => {
		vi.setSystemTime(at('2026-11-30T06:00'))
		updatePage('2026-11-30', (p) => ({ ...p, fast: { start: at('2026-11-29T14:00') } }))
		render(<Page day="2026-11-30" widget={fasting()} />)
		expect(time()).toBe('16:00:00')
		expect(screen.getByText('Goal reached')).toBeTruthy()
		wait(4 * HOUR)
		// The first lap drawn whole, and the second a quarter round.
		const layers = document.querySelectorAll('.lb-fast-ring__arc:not(.lb-fast-ring__track)')
		expect(layers).toHaveLength(2)
		expect(arc()).toMatch(/ 90deg, transparent 90deg\)$/)
	})

	it('keeps the fast when the page is opened again, and shows it on the next morning’s page while it runs', () => {
		vi.setSystemTime(at('2026-11-30T20:00'))
		const first = render(<Page day="2026-11-30" widget={fasting()} />)
		fireEvent.click(screen.getByRole('button', { name: /Start fast/ }))
		first.unmount()

		// As the vault hands it back after a reload.
		dailyPages.replace(JSON.parse(JSON.stringify(dailyPages.get())))
		vi.setSystemTime(at('2026-12-01T08:00'))
		render(<Page day="2026-12-01" widget={fasting()} />)
		expect(time()).toBe('12:00:00')
		expect(screen.getByText('Started yesterday')).toBeTruthy()

		fireEvent.click(screen.getByRole('button', { name: /End fast/ }))
		expect(dailyPages.one('2026-11-30')?.fast).toEqual({ start: at('2026-11-30T20:00'), end: at('2026-12-01T08:00') })
		expect(dailyPages.one('2026-12-01')).toBeUndefined()
	})

	it('puts the start right without losing the days of a long fast', () => {
		vi.setSystemTime(at('2026-11-30T09:00'))
		updatePage('2026-11-28', (p) => ({ ...p, fast: { start: at('2026-11-28T20:00') } }))
		render(<Page day="2026-11-28" widget={fasting(72)} />)
		expect(time()).toBe('37:00:00')

		const edit = (value?: string) => {
			fireEvent.click(screen.getByRole('button', { name: /^Started at/ }))
			const field = screen.getByLabelText('When the fast started')
			if (value) fireEvent.change(field, { target: { value } })
			fireEvent.blur(field)
		}
		edit()
		expect(dailyPages.one('2026-11-28')?.fast?.start).toBe(at('2026-11-28T20:00'))
		edit('19:00')
		expect(dailyPages.one('2026-11-28')?.fast?.start).toBe(at('2026-11-28T19:00'))
		expect(time()).toBe('38:00:00')
	})
})
