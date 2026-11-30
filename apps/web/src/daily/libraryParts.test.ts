import { describe, expect, it } from 'vitest'
import { PAGE_WIDGETS, WIDGET_GROUPS, placeOf, previewColumns, templateBadge, templateSummary, templatesWith, toggleIconTask, widgetTone } from './libraryParts'
import { defaultSetup, type DailySetup, type Widget } from './model'

const setup = (): DailySetup => defaultSetup('2026-11-30')

describe('the Library’s widget groups', () => {
	for (const mode of ['daily', 'review', 'month'] as const) {
		it(`list every ${mode} widget once`, () => {
			const listed = WIDGET_GROUPS[mode].flatMap((g) => g.types)
			expect([...listed].sort()).toEqual([...PAGE_WIDGETS[mode]].sort())
		})
	}
})

describe('templateBadge', () => {
	it('says a template is on this page when a block there follows it', () => {
		const s = setup()
		const t = s.templates[0]!
		const block: Widget = { id: 'w', type: 'block', col: 0, row: 0, w: 1, h: 2, config: { templateId: t.id } }
		expect(templateBadge(s, [block], t.id)).toEqual({ text: 'On this page', tone: 'on' })
	})

	it('does not count a block changed on its own page', () => {
		const s = { ...setup(), layouts: [] }
		const t = s.templates[0]!
		const block: Widget = { id: 'w', type: 'block', col: 0, row: 0, w: 1, h: 2, config: { templateId: t.id, contents: { iconTaskIds: [], items: [] } } }
		expect(templateBadge(s, [block], t.id)).toEqual({ text: 'Not used yet', tone: 'none' })
	})

	it('counts the layouts that use it otherwise', () => {
		const s = setup()
		const t = s.templates.find((x) => s.layouts.some((l) => l.widgets.some((w) => w.config.templateId === x.id)))!
		expect(templateBadge(s, [], t.id).tone).toBe('used')
		expect(templateBadge(s, [], t.id).text).toMatch(/^In \d+ layouts?$/)
	})
})

describe('templateSummary', () => {
	it('names what a template or a block of its own holds, or says it is empty', () => {
		expect(templateSummary({ iconTaskIds: ['a', 'b'], items: [{ id: 'x', text: 'Pack' }] })).toBe('2 icon tasks · 1 checklist item')
		expect(templateSummary({ iconTaskIds: [], items: [] })).toBe('Empty block')
	})
})

describe('widgetTone', () => {
	it('gives a widget its group’s colour on either page, and Physical red', () => {
		expect(widgetTone('header')).toBe('blue')
		expect(widgetTone('block')).toBe('green')
		expect(widgetTone('physical')).toBe('red')
		expect(widgetTone('pick')).toBe('yellow')
		expect(widgetTone('habits')).toBe('green')
	})
})

describe('previewColumns', () => {
	it('lays the tiles out as the page does: columns by hand, or worked out from the rows', () => {
		expect(previewColumns(6, { rows: 1 })).toBe(6)
		expect(previewColumns(6, { rows: 2 })).toBe(3)
		expect(previewColumns(5, { rows: 2 })).toBe(3)
		expect(previewColumns(6, { cols: 4 })).toBe(4)
		expect(previewColumns(6, { rows: 3, cols: 2 })).toBe(2)
	})

	it('says nothing with both on Auto, or with no tiles', () => {
		expect(previewColumns(6, {})).toBeUndefined()
		expect(previewColumns(0, { rows: 2 })).toBeUndefined()
	})
})

describe('placeOf', () => {
	it('counts columns and rows from one, with a span as a range', () => {
		expect(placeOf({ col: 0, row: 2, w: 1, h: 1 })).toBe('Col 1 · Row 3')
		expect(placeOf({ col: 0, row: 2, w: 2, h: 3 })).toBe('Col 1–2 · Row 3–5')
	})
})

describe('toggleIconTask', () => {
	it('puts a task switched on last, and takes one switched off out', () => {
		const s = setup()
		const [a, b] = s.iconTasks
		expect(toggleIconTask(s, [a!.id], b!.id)).toEqual([a!.id, b!.id])
		expect(toggleIconTask(s, [a!.id, b!.id], a!.id)).toEqual([b!.id])
	})

	it('drops the ids of deleted tasks', () => {
		const s = setup()
		const a = s.iconTasks[0]!
		expect(toggleIconTask(s, ['gone', a.id], a.id)).toEqual([])
	})
})

describe('templatesWith', () => {
	it('lists the templates an icon task is in', () => {
		const s = setup()
		const t = s.templates.find((x) => x.iconTaskIds.length)!
		expect(templatesWith(s, t.iconTaskIds[0]!).map((x) => x.id)).toContain(t.id)
		expect(templatesWith(s, 'nobody')).toEqual([])
	})
})
