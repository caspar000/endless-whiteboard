import { Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CountUnit } from '@lifeboard/skill-tree'

const tidy = (n: number): number => Math.round(n * 100) / 100

/** A number to step or type. What is typed is taken once it is one, so a half-typed number isn't corrected. */
export function NumberField({ label, value, onChange, step = 1, least = 0, unit = '', disabled }: { label: string; value: number; onChange: (value: number) => void; step?: number; least?: number; unit?: string; disabled?: boolean }) {
	const [typed, setTyped] = useState<string | null>(null)
	useEffect(() => setTyped(null), [value])
	const set = (n: number) => onChange(tidy(Math.max(least, n)))
	const keep = () => {
		const n = Number(typed?.replace(',', '.'))
		if (typed?.trim() && Number.isFinite(n) && n !== value) set(n)
		else setTyped(null)
	}
	return (
		<span className="lb-prac-num" role="group" aria-label={label}>
			<button type="button" aria-label={`Less ${label}`} disabled={disabled || value <= least} onClick={() => set(value - step)}>
				<Minus size={14} aria-hidden="true" />
			</button>
			<input inputMode="decimal" aria-label={label} disabled={disabled} value={typed ?? String(tidy(value))} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
			{unit && <small>{unit}</small>}
			<button type="button" aria-label={`More ${label}`} disabled={disabled} onClick={() => set(value + step)}>
				<Plus size={14} aria-hidden="true" />
			</button>
		</span>
	)
}

/** How far one press goes. */
export const stepIn = (unit: CountUnit): number => ({ reps: 1, seconds: 5, metres: 50 })[unit]
/** Weights go up by the smallest pair of plates. */
export const stepOfValue = (unit: string): number => (unit === 'kg' ? 2.5 : unit === 'lb' ? 5 : 1)
/** A weight can take some of yours off. */
export const LEAST_VALUE = -1000
