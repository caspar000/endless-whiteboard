import { Star } from 'lucide-react'
import type { ReactNode } from 'react'
import { editAttribute } from './store'
import { sayLetter, sayPoints } from './words'

/** The small parts the character's pages share. */

export const StarButton = ({ id, name, on }: { id: string; name: string; on: boolean }) => (
	<button type="button" className="lb-char-star" aria-pressed={on} aria-label={`Focus on ${name}`} title={on ? 'You focus on this' : 'Focus on this'} onClick={() => editAttribute(id, { star: !on })}>
		<Star size={17} aria-hidden="true" fill={on ? 'currentColor' : 'none'} />
	</button>
)

export const Bar = ({ points, target }: { points: number | null; target?: number }) => (
	<span className="lb-char-meter">
		<i style={{ width: `${points ?? 0}%` }} />
		{!!target && <em style={{ left: `${target}%` }} title={`Target: ${sayLetter(target)}`} />}
	</span>
)

export const Title = ({ name, points, empty, estimate, children }: { name: string; points: number | null; empty?: string; estimate?: boolean; children?: ReactNode }) => (
	<div className="lb-char-title">
		<h2>{name}</h2>
		<b className="lb-char-big">{sayLetter(points)}</b>
		<span className="lb-prac-dim">
			{sayPoints(points, empty)}
			{points !== null && estimate ? ', estimate' : ''}
		</span>
		{children}
	</div>
)
