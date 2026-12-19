import { PAGE_WIDGET_TYPES, templateUse, type BlockContents, type BlockTemplate, type DailySetup, type SheetKind, type Widget, type WidgetType } from './model'

/** The Library's plain parts, apart from its React so they can be tested. */

/** A group's colour: the app's tokens for blue, green, red and yellow. */
export type Tone = 'blue' | 'green' | 'red' | 'yellow'

export interface WidgetGroup {
	name: string
	tone: Tone
	types: readonly WidgetType[]
}

/** The widgets by what they are for, in the order the Library lists them. */
export const WIDGET_GROUPS: Record<SheetKind, readonly WidgetGroup[]> = {
	daily: [
		{ name: 'Plan the day', tone: 'blue', types: ['header', 'focus', 'reviewLink'] },
		{ name: 'Do', tone: 'green', types: ['block', 'tasks', 'physical', 'fasting'] },
		{ name: 'Write & draw', tone: 'yellow', types: ['notes', 'pick'] },
	],
	review: [
		{ name: 'Plan ahead', tone: 'blue', types: ['nextWeek', 'weeklyTasks'] },
		{ name: 'Look back', tone: 'green', types: ['logs', 'habits', 'numbers'] },
		{ name: 'Reflect', tone: 'yellow', types: ['creative', 'reflection', 'picks'] },
	],
	month: [
		{ name: 'Plan ahead', tone: 'blue', types: ['monthPlan', 'monthGoals'] },
		{ name: 'Look back', tone: 'green', types: ['monthWeeks', 'rotation', 'monthHabits', 'monthNumbers', 'monthLogs'] },
		{ name: 'Reflect', tone: 'yellow', types: ['monthReflection', 'monthPicks'] },
	],
	quest: [
		{ name: 'What it is', tone: 'red', types: ['questTitle', 'questDescription'] },
		{ name: 'Do', tone: 'green', types: ['questObjectives'] },
		{ name: 'Look forward to', tone: 'yellow', types: ['questReward'] },
	],
}

/** Every widget a page can hold, so a group that leaves one out is caught by the tests. */
export const PAGE_WIDGETS: Record<SheetKind, readonly WidgetType[]> = PAGE_WIDGET_TYPES

/** Physical and fasting are drawn in red, as the page draws them; the rest of a group takes the group's colour. */
export function toneOf(group: WidgetGroup, type: WidgetType): Tone {
	return type === 'physical' || type === 'fasting' ? 'red' : group.tone
}

/** A widget's colour wherever it is drawn: its group's, on the page it belongs to. */
export function widgetTone(type: WidgetType): Tone {
	for (const group of Object.values(WIDGET_GROUPS).flat()) if (group.types.includes(type)) return toneOf(group, type)
	return 'blue'
}

/** Where a widget sits, as people count: `Col 1 · Row 3–4`. */
export function placeOf(widget: Pick<Widget, 'col' | 'row' | 'w' | 'h'>): string {
	const span = (start: number, n: number) => `${start + 1}${n > 1 ? `–${start + n}` : ''}`
	return `Col ${span(widget.col, widget.w)} · Row ${span(widget.row, widget.h)}`
}

/**
 * Most widgets usually come once on a page, so the Library says when one is there already. A block, a
 * task list, a note and a pick are made to repeat, so it says nothing for those.
 */
export function repeats(type: WidgetType): boolean {
	return type === 'block' || type === 'tasks' || type === 'notes' || type === 'pick'
}

export interface Badge {
	text: string
	tone: 'on' | 'used' | 'none'
}

/** Where a template is used: on this page, in other layouts, or not yet. */
export function templateBadge(setup: DailySetup, widgets: readonly Widget[], templateId: string): Badge {
	if (widgets.some((w) => w.config.templateId === templateId && !w.config.contents)) return { text: 'On this page', tone: 'on' }
	const used = templateUse(setup, templateId)
	if (used) return { text: `In ${used} layout${used === 1 ? '' : 's'}`, tone: 'used' }
	return { text: 'Not used yet', tone: 'none' }
}

/** `2 icon tasks · 1 checklist item`, or `Empty block`. */
export function templateSummary(template: BlockContents): string {
	const parts = [
		template.iconTaskIds.length ? `${template.iconTaskIds.length} icon task${template.iconTaskIds.length === 1 ? '' : 's'}` : '',
		template.items.length ? `${template.items.length} checklist item${template.items.length === 1 ? '' : 's'}` : '',
	].filter(Boolean)
	return parts.join(' · ') || 'Empty block'
}

/** The templates an icon task is in. */
export function templatesWith(setup: DailySetup, iconTaskId: string): BlockTemplate[] {
	return setup.templates.filter((t) => t.iconTaskIds.includes(iconTaskId))
}

/** An icon task switched on (put last) or off. Ids of deleted tasks are dropped. */
export function toggleIconTask(setup: DailySetup, iconTaskIds: readonly string[], id: string): string[] {
	const known = iconTaskIds.filter((x) => setup.iconTasks.some((t) => t.id === x))
	return known.includes(id) ? known.filter((x) => x !== id) : [...known, id]
}
