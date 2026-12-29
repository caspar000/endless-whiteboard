import { GEM, GEM_MARKS, RANK_COLOURS, RANKS } from '@lifeboard/skill-tree'

/** A rank's badge. Said aloud only when nothing beside it names the rank. */
export function Gem({ rank, size = 24, label }: { rank: number; size?: number; label?: boolean }) {
	return (
		<svg className="lb-prac-gem" width={size} height={size} viewBox="0 0 32 32" {...(label ? { role: 'img', 'aria-label': RANKS[rank] } : { 'aria-hidden': true })}>
			<path d={GEM} fill={RANK_COLOURS[rank]} />
			<path d={GEM_MARKS[rank]} fill="none" stroke="#101014" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
		</svg>
	)
}
