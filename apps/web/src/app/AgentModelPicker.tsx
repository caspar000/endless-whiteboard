import { Check, Search, Star } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getAgents, subscribeToAgents } from '../agent/agents'
import { switchAgent } from '../agent/bridge'
import { getChatState } from '../agent/chat'
import {
	getAgentModels,
	getAgentModelSelection,
	subscribeToAgentModelSelection,
	type AgentModel,
} from '../agent/models'
import type { AgentInfo } from '../agent/protocol'
import { brandOf } from './agentBrands'

/**
 * The model picker, in T3 Code's shape: a rail of agents, a search box, and rows that say whose model
 * each one is.
 *
 * The rail answers a question the list cannot: *which agents exist, and which of them can I actually
 * use*. One that isn't installed or signed in is there too, and says what it needs instead of listing
 * models.
 *
 * The search box is there because it is where the caret lands, which makes the whole picker
 * keyboard-first. Typing filters, ⌘1–⌘9 jump, Escape closes.
 */

const NEEDS: Record<Exclude<AgentInfo['state'], 'ok'>, string> = {
	checking: 'Looking for it on this Mac.',
	missing: 'It isn’t ready to use on this Mac.',
	'signed-out': 'You aren’t signed in to it.',
	'signing-in': 'Finish signing in in your browser.',
}

/** How many rows get a ⌘N shortcut. Nine, because ⌘0 is not a tenth of anything. */
const MAX_JUMPS = 9

export function AgentModelPicker({
	value,
	onPick,
	onClose,
}: {
	value: string
	onPick: (slug: string) => void
	onClose: () => void
}) {
	const current = getAgentModelSelection().agent
	const [shown, setShown] = useState(current)
	const [query, setQuery] = useState('')
	const search = useRef<HTMLInputElement>(null)
	const offered = useSyncExternalStore(subscribeToAgentModelSelection, getAgentModels)
	const agents = useSyncExternalStore(subscribeToAgents, getAgents)
	const unready = agents.find((agent) => agent.id === shown && agent.state !== 'ok')

	const models = useMemo(() => {
		if (unready) return []
		const needle = query.trim().toLowerCase()
		return offered.filter(
			(model) => model.agent === shown && `${model.name} ${model.slug}`.toLowerCase().includes(needle)
		)
	}, [offered, shown, unready, query])

	// The caret starts in the search box, which is what makes typing the first thing that happens.
	useEffect(() => {
		search.current?.focus()
	}, [])

	/**
	 * ⌘1–⌘9 pick the Nth row.
	 *
	 * Bound on the document while the picker is open, and only then — the app has no other ⌘digit
	 * binding today, but a shortcut that stays live after the menu closes would be a landmine for
	 * whoever adds one. `preventDefault` stops the browser's own tab-switching from also firing.
	 */
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!event.metaKey && !event.ctrlKey) return
			const index = Number(event.key) - 1
			if (!Number.isInteger(index) || index < 0 || index >= MAX_JUMPS) return
			const model = models[index]
			if (!model) return
			event.preventDefault()
			onPick(model.slug)
			onClose()
		}
		document.addEventListener('keydown', onKeyDown)
		return () => document.removeEventListener('keydown', onKeyDown)
	}, [models, onPick, onClose])

	/** Down from the search box walks into the list, which is the only way in without a pointer. */
	const onSearchKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === 'ArrowDown') {
			event.preventDefault()
			search.current
				?.closest('.lb-agent-picker')
				?.querySelector<HTMLButtonElement>('.lb-agent-picker__row')
				?.focus()
			return
		}
		// Enter with exactly one match picks it — the fast path for "cmd-k, son, enter".
		if (event.key === 'Enter' && models.length === 1 && models[0]) {
			event.preventDefault()
			onPick(models[0].slug)
			onClose()
		}
	}

	const onListKeyDown = (event: React.KeyboardEvent) => {
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
		event.preventDefault()
		const root = search.current?.closest('.lb-agent-picker')
		const rows = [...(root?.querySelectorAll<HTMLButtonElement>('.lb-agent-picker__row') ?? [])]
		const here = rows.indexOf(document.activeElement as HTMLButtonElement)
		// Up from the first row goes back to the search box rather than wrapping to the bottom: the box
		// is where you came from, and wrapping past it makes it unreachable without a pointer.
		if (event.key === 'ArrowUp' && here <= 0) {
			search.current?.focus()
			return
		}
		const step = event.key === 'ArrowDown' ? 1 : -1
		rows[Math.min(rows.length - 1, Math.max(0, here + step))]?.focus()
	}

	return (
		<div className="lb-agent-picker">
			<div className="lb-agent-picker__rail" role="tablist" aria-label="Agents" aria-orientation="vertical">
				{/* Present but inert, as in T3 Code's rail. There is no favourites store here yet, and a
				    rail that jumped straight to an agent’s icon would lose the shape being copied. */}
				<span className="lb-agent-picker__rail-item lb-agent-picker__rail-item--static" title="Favourites">
					<Star size={15} aria-hidden="true" />
				</span>
				<span className="lb-agent-picker__rail-divider" aria-hidden="true" />
				{(agents.length > 0 ? agents : [{ id: current, name: brandOf(current).model }]).map(({ id, name }) => {
					const { Mark } = brandOf(id)
					return (
						<button
							key={id}
							type="button"
							role="tab"
							className="lb-agent-picker__rail-item"
							aria-selected={shown === id}
							data-selected={shown === id ? '' : undefined}
							title={name}
							aria-label={name}
							onClick={() => setShown(id)}
						>
							<Mark size={17} />
						</button>
					)
				})}
			</div>

			<div className="lb-agent-picker__body">
				<div className="lb-agent-picker__search">
					<Search size={13} aria-hidden="true" />
					<input
						ref={search}
						type="text"
						value={query}
						placeholder="Search models…"
						aria-label="Search models"
						onChange={(event) => setQuery(event.target.value)}
						onKeyDown={onSearchKeyDown}
					/>
				</div>

				<div className="lb-agent-picker__list" role="listbox" aria-label="Models" onKeyDown={onListKeyDown}>
					{shown !== current && getChatState().rows.length > 0 && (
						<p className="lb-agent-picker__empty">Another agent can’t carry on this chat, so it starts a new one.</p>
					)}
					{!unready && brandOf(shown).note && <p className="lb-agent-picker__empty">{brandOf(shown).note}</p>}
					{unready ? (
						<Unready
							agent={unready}
							onSetUp={
								shown === current
									? null
									: () => {
											switchAgent(shown)
											onClose()
										}
							}
						/>
					) : models.length === 0 ? (
						<p className="lb-agent-picker__empty">No models match “{query.trim()}”.</p>
					) : (
						models.map((model, index) => (
							<Row
								key={model.slug}
								model={model}
								selected={model.slug === value}
								jump={index < MAX_JUMPS ? `⌘${index + 1}` : null}
								onPick={() => {
									onPick(model.slug)
									onClose()
								}}
							/>
						))
					)}
				</div>
			</div>
		</div>
	)
}

function Row({
	model,
	selected,
	jump,
	onPick,
}: {
	model: AgentModel
	selected: boolean
	jump: string | null
	onPick: () => void
}) {
	const { Mark, model: brand } = brandOf(model.agent)
	return (
		<button
			type="button"
			role="option"
			aria-selected={selected}
			className="lb-agent-picker__row"
			// The selected row is focused on open, so Enter re-picks what is already set.
			autoFocus={selected}
			onClick={onPick}
		>
			<span className="lb-agent-picker__row-main">
				<span className="lb-agent-picker__row-name">{model.name}</span>
				{/* OpenCode's models come from many places, which the slug names. */}
				<span className="lb-agent-picker__row-provider">
					<Mark size={11} />
					{model.slug.includes('/') ? model.slug : brand}
				</span>
			</span>
			{jump && (
				<kbd className="lb-agent-picker__kbd" aria-hidden="true">
					{jump}
				</kbd>
			)}
			<span className="lb-agent-picker__row-tick">
				{selected && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
			</span>
		</button>
	)
}

/** In place of the models of an agent that has none to offer yet. */
function Unready({ agent, onSetUp }: { agent: AgentInfo; onSetUp: (() => void) | null }) {
	if (agent.state === 'ok') return null
	return (
		<div className="lb-agent-picker__empty">
			<p>
				<strong>{agent.name}</strong>
			</p>
			<p>{NEEDS[agent.state]}</p>
			{onSetUp && (
				<button type="button" className="lb-agent-setup__action" onClick={onSetUp}>
					Set it up
				</button>
			)}
		</div>
	)
}
