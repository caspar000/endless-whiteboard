import { Check, Star } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import { WEEKDAYS, WEEKDAY_LETTERS, addDays, addMonths, dayProgress, daysOfWeek, focusOf, monthName, monthOf, newestMonth, shortDay, today, weekNumber, weekOf, weekRange, weeksOfMonth, type DailySetup, type Day, type DayPage, type MonthPlan, type WeekPlan } from './model'
import { questName, questProgress, type Quest } from './quests'
import type { JournalTarget } from './route'

/** One tab on the notebook's right edge: a page beside the one in view. */
export interface IndexTab {
	id: string
	name: string
	note?: string
	/** What it is, said whole. */
	label: string
	/** How much of it is done, 0 to 1, as a bar in `color`. */
	progress?: number
	color?: string
	mark?: 'reviewed' | 'review-day' | 'tracked'
	/** Where it goes. Nowhere for a week or a month still to come, which has nothing to review. */
	to?: JournalTarget
	current?: boolean
}

export interface PageIndex {
	label: string
	tabs: readonly IndexTab[]
}

/** A week's days, each with its area and how much of it is done. */
export function dayTabs(setup: DailySetup, pages: Readonly<Record<string, DayPage>>, plan: WeekPlan | undefined, day: Day): PageIndex {
	const now = today()
	return {
		label: 'Days of the week',
		tabs: daysOfWeek(weekOf(day)).map((d, i) => {
			const area = setup.areas.find((a) => a.id === focusOf(setup, plan, pages[d], d))
			// A day still to come has nothing done, even when its page is there already (its pick is drawn the day before).
			const progress = d > now ? null : dayProgress(setup, pages[d], d, area?.id ?? '')
			const review = i === setup.reviewDay
			return {
				id: d,
				name: `${WEEKDAY_LETTERS[i]} ${Number(d.slice(8))}`,
				note: d === now ? ['Today', area?.name].filter(Boolean).join(' · ') : area?.name,
				label: `${WEEKDAYS[i]} ${d}${d === now ? ', today' : ''}${review ? ', review day' : ''}${area ? `, focus ${area.name}` : ''}${progress === null ? ', no page yet' : `, ${Math.round(progress * 100)}% done`}`,
				progress: progress ?? 0,
				color: area?.color,
				mark: review ? 'review-day' : undefined,
				to: { day: d },
				current: d === day,
			}
		}),
	}
}

/** The weeks of a month. `week` is the one in view, or none in the list of them. */
export function weekTabs(plans: Readonly<Record<string, WeekPlan>>, month: Day, week?: Day): PageIndex {
	const newest = weekOf(today())
	return {
		label: 'Weeks of the month',
		tabs: weeksOfMonth(month).map((w) => ({
			id: w,
			name: `Week ${weekNumber(w)}`,
			note: `from ${shortDay(w)}`,
			label: `Week ${weekNumber(w)}, ${weekRange(w)}${plans[w]?.reviewed ? ', reviewed' : ''}`,
			mark: plans[w]?.reviewed ? 'reviewed' : undefined,
			to: w <= newest ? { day: w, page: 'week' } : undefined,
			current: w === week,
		})),
	}
}

/** The months of a year. `month` is the one in view, or none in the list of them. */
export function monthTabs(months: Readonly<Record<string, MonthPlan>>, year: Day, month?: Day): PageIndex {
	const newest = newestMonth(today())
	return {
		label: 'Months of the year',
		tabs: Array.from({ length: 12 }, (_, i) => addMonths(`${year.slice(0, 4)}-01-01`, i)).map((m) => ({
			id: m,
			name: shortDay(m).slice(0, 3),
			label: `${monthName(m)}${months[m]?.reviewed ? ', reviewed' : ''}`,
			mark: months[m]?.reviewed ? 'reviewed' : undefined,
			to: m <= newest ? { day: m, page: 'month' } : undefined,
			current: m === month,
		})),
	}
}

/** The quests going on, the tracked one first, and the one in view when it is over. */
export function questTabs(all: readonly Quest[], here?: string): PageIndex {
	const going = all.filter((q) => q.state === 'active' || q.questId === here)
	return {
		label: 'Quests going on',
		tabs: [...going.filter((q) => q.tracked), ...going.filter((q) => !q.tracked)].map((q) => {
			const progress = questProgress(q)
			return {
				id: q.questId,
				name: questName(q),
				note: progress ? `${progress.done} of ${progress.of}` : undefined,
				label: `${q.tracked ? 'Tracked' : 'Quest'}: ${questName(q)}`,
				progress: progress ? progress.done / progress.of : undefined,
				mark: q.tracked ? 'tracked' : undefined,
				to: { page: 'quest', quest: q.questId },
				current: q.questId === here,
			}
		}),
	}
}

/** The month a week's review belongs to, the one its Thursday is in. */
export const monthOfWeek = (week: Day): Day => monthOf(addDays(week, 3))

export function IndexTabs({ index, onGo }: { index: PageIndex | undefined; onGo: (to: JournalTarget) => void }) {
	const box = useRef<HTMLDivElement>(null)
	const here = index?.tabs.find((tab) => tab.current)?.id
	// With more tabs than fit, the current one is in view.
	useEffect(() => {
		const tab = box.current?.querySelector<HTMLElement>('[aria-current]')
		if (!box.current || !tab) return
		box.current.scrollLeft = tab.offsetLeft - (box.current.clientWidth - tab.offsetWidth) / 2
		box.current.scrollTop = tab.offsetTop - (box.current.clientHeight - tab.offsetHeight) / 2
	}, [here])
	return (
		<div ref={box} className="lb-nb__index" role="group" aria-label={index?.label}>
			{index?.tabs.map((tab) => (
				<button
					key={tab.id}
					type="button"
					className="lb-nb__tab"
					data-mark={tab.mark}
					aria-label={tab.label}
					title={tab.label}
					aria-current={tab.current ? 'page' : undefined}
					disabled={!tab.to}
					onClick={() => tab.to && !tab.current && onGo(tab.to)}
				>
					<span className="lb-nb__tabname">
						{tab.name}
						{tab.mark === 'review-day' && <Star size={10} aria-hidden="true" fill="currentColor" />}
						{tab.mark === 'reviewed' && <Check size={12} aria-hidden="true" />}
					</span>
					{tab.note && <span className="lb-nb__tabnote">{tab.note}</span>}
					{tab.progress !== undefined && (
						<span className="lb-nb__tabbar" style={{ '--done': `${tab.progress * 100}%`, ...(tab.color ? { '--area': tab.color } : {}) } as CSSProperties} />
					)}
				</button>
			))}
		</div>
	)
}
