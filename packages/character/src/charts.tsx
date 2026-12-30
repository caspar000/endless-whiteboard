import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { LETTERS, sayShare } from './model'
import { sayLetter, sayPoints } from './words'

/** The page's charts. Each is drawn at the width it has, so its words stay their size on a phone. */

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
	const ref = useRef<HTMLDivElement>(null)
	const [width, setWidth] = useState(520)
	useLayoutEffect(() => {
		const el = ref.current
		if (!el || typeof ResizeObserver === 'undefined') return
		const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(260, Math.round(entry.contentRect.width))))
		observer.observe(el)
		return () => observer.disconnect()
	}, [])
	return [ref, width]
}

/** A chart with what is said of the place under the pointer. */
function Chart({ about, tip, children, box }: { about: string; tip: { x: number; y: number; says: ReactNode } | null; children: ReactNode; box: { ref: React.RefObject<HTMLDivElement | null>; width: number } }) {
	return (
		<div className="lb-char-chart" ref={box.ref} role="group" aria-label={about}>
			{children}
			{tip && (
				<div className="lb-char-tip" style={{ left: Math.min(box.width - 70, Math.max(70, tip.x)), top: tip.y }}>
					{tip.says}
				</div>
			)}
		</div>
	)
}

/* ------------------------------------------------------------------------------------------- radar */

export interface Spoke {
	id: string
	name: string
	points: number | null
	estimate?: boolean
	target?: number
}

const LINE = 15
const UPRIGHT = 0.12

interface Name {
	x: number
	/** Of its first line. */
	y: number
	lines: string[]
	/** How far right of the middle its spoke points, -1 to 1. */
	across: number
}

/** Moves names that would lie over each other up, or down in the lower half, starting from the ones level with the middle. */
function spread(names: Name[], cy: number, close: boolean): void {
	const top = (n: Name) => n.y - LINE
	const end = (n: Name) => n.y + (n.lines.length - 1) * LINE
	for (const upper of [true, false]) {
		const half = names.filter((n) => (upper ? end(n) <= cy : end(n) > cy))
		const outwards = (a: Name, b: Name) => Math.abs(a.y - cy) - Math.abs(b.y - cy)
		const sides = [1, -1].map((side) => half.filter((n) => Math.abs(n.across) >= UPRIGHT && Math.sign(n.across) === side).sort(outwards))
		for (const side of sides) {
			side.forEach((n, i) => {
				const before = side[i - 1]
				if (before) n.y = upper ? Math.min(n.y, top(before) - (n.lines.length - 1) * LINE) : Math.max(n.y, end(before) + LINE)
			})
		}
		// The one at the very top or bottom has a neighbour on each side reaching over it.
		const beside = close ? sides.flatMap((side) => side.slice(-1)) : []
		for (const n of half) if (Math.abs(n.across) < UPRIGHT) for (const b of beside) n.y = upper ? Math.min(n.y, top(b) - (n.lines.length - 1) * LINE) : Math.max(n.y, end(b) + LINE)
	}
}

/** A name in one line, or where there is little room in two, with the letter after the last. */
const linesOf = (name: string, narrow: boolean): string[] => {
	const words = name.split(' ')
	return narrow && words.length > 1 ? [words.slice(0, -1).join(' '), words.at(-1)!] : [name]
}

export function Radar({ spokes, onOpen, about }: { spokes: readonly Spoke[]; onOpen: (id: string) => void; about: string }) {
	const [ref, width] = useWidth()
	const [over, setOver] = useState<number | null>(null)
	const n = spokes.length
	const narrow = width < 460
	const room = narrow ? 82 : 140
	const radius = Math.max(70, Math.min(narrow ? 120 : 165, width / 2 - room))
	const [cx, cy] = [width / 2, 0]
	const at = (i: number, r: number): [number, number] => {
		const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
		return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]
	}
	const names = spokes.map((s, i): Name => {
		const across = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n)
		const upright = Math.abs(across) < UPRIGHT
		const lines = linesOf(s.name, narrow)
		const [x, y] = at(i, radius + (upright && n > 8 ? 26 : 13))
		return { x, y: y + 4 - (upright ? (y < cy ? (lines.length - 1) * LINE : 0) : ((lines.length - 1) * LINE) / 2), lines, across }
	})
	spread(names, cy, n > 8)
	const top = Math.floor(Math.min(...names.map((name) => name.y)) - LINE)
	const height = Math.ceil(Math.max(...names.map((name) => name.y + (name.lines.length - 1) * LINE)) + 8) - top
	const path = (of: readonly (readonly [number, number])[]) => of.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
	const known = spokes.flatMap((s, i) => (s.points === null ? [] : [{ i, points: s.points }]))
	const spot = over === null ? null : spokes[over]
	const [tipX, tipY] = over === null ? [0, 0] : at(over, (radius * (spot?.points ?? 0)) / 100)
	return (
		<Chart about={about} box={{ ref, width }} tip={spot ? { x: tipX, y: tipY - top - 10, says: <><b>{sayLetter(spot.points)}</b> {spot.name}<br />{sayPoints(spot.points)}{spot.points !== null && spot.estimate ? ', estimate' : ''}</> } : null}>
			<svg width={width} height={height} viewBox={`0 ${top} ${width} ${height}`} onPointerLeave={() => setOver(null)}>
				{[20, 50, 80, 100].map((ring) => (
					<polygon key={ring} className="lb-char-grid" points={path(spokes.map((_, i) => at(i, (radius * ring) / 100)))} />
				))}
				{spokes.map((s, i) => {
					const [x, y] = at(i, radius)
					return <line key={s.id} className="lb-char-grid" x1={cx} y1={cy} x2={x} y2={y} strokeDasharray={s.points === null ? '3 4' : undefined} />
				})}
				{known.length > 0 && <polygon className="lb-char-shape" points={path(known.map(({ i, points }) => at(i, (radius * points) / 100)))} />}
				{spokes.map((s, i) => {
					if (!s.target) return null
					const [x, y] = at(i, (radius * s.target) / 100)
					return <circle key={s.id} className="lb-char-goal" cx={x} cy={y} r={4} />
				})}
				{known.map(({ i, points }) => {
					const [x, y] = at(i, (radius * points) / 100)
					return <circle key={i} className="lb-char-dot" cx={x} cy={y} r={over === i ? 6 : 4} />
				})}
				{spokes.map((s, i) => {
					const [a, b] = [at(i - 0.5, radius * 1.08), at(i + 0.5, radius * 1.08)]
					return <path key={s.id} className="lb-char-hit" d={`M${cx},${cy}L${a}L${b}Z`} onPointerEnter={() => setOver(i)} onClick={() => onOpen(s.id)} />
				})}
				{spokes.map((s, i) => {
					const { x, y, lines, across } = names[i]!
					return (
						<g key={s.id} role="link" tabIndex={0} className={`lb-char-name${s.points === null ? ' lb-char-name--none' : ''}`} aria-label={`${s.name}, ${s.points === null ? 'no data yet' : `${sayLetter(s.points)}, ${sayPoints(s.points)}`}`} onClick={() => onOpen(s.id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(s.id)} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onBlur={() => setOver(null)}>
							<text x={x} y={y} textAnchor={Math.abs(across) < UPRIGHT ? 'middle' : across > 0 ? 'start' : 'end'}>
								{lines.map((line, at) => (
									<tspan key={line} x={x} dy={at ? LINE : 0}>
										{line}
										{at === lines.length - 1 && <tspan className="lb-char-name__letter"> {sayLetter(s.points)}</tspan>}
									</tspan>
								))}
							</text>
						</g>
					)
				})}
			</svg>
		</Chart>
	)
}

/* -------------------------------------------------------------------------------------- bell curve */

const FROM_Z = -3
const TO_Z = 4.3
const density = (z: number): number => Math.exp((-z * z) / 2)

/** Everyone who does it as a bell curve, and where you are on it. */
export function Bell({ z, among }: { z: number; among: string }) {
	const [ref, width] = useWidth()
	const [over, setOver] = useState<number | null>(null)
	const clip = useId()
	const [height, top] = [150, 26]
	const x = (at: number) => 8 + ((at - FROM_Z) / (TO_Z - FROM_Z)) * (width - 16)
	const y = (at: number) => top + (height - top) * (1 - density(at))
	const line = Array.from({ length: 147 }, (_, i) => FROM_Z + i * 0.05).map((at) => `${x(at).toFixed(1)},${y(at).toFixed(1)}`)
	const you = Math.min(TO_Z - 0.05, Math.max(FROM_Z + 0.05, z))
	const late = x(you) > width - 50
	const here = over === null ? null : LETTERS.filter((l) => over >= l.z).at(-1) ?? LETTERS[0]!
	return (
		<Chart about={`Where you are among ${among}`} box={{ ref, width }} tip={over === null ? null : { x: x(over), y: y(over) - 8, says: <><b>{here!.name}</b> Better than {sayShare(over)}%</> }}>
			<svg
				width={width}
				height={height + 28}
				viewBox={`0 0 ${width} ${height + 28}`}
				onPointerMove={(e) => {
					const at = FROM_Z + ((e.clientX - e.currentTarget.getBoundingClientRect().left - 8) / (width - 16)) * (TO_Z - FROM_Z)
					setOver(Math.min(TO_Z, Math.max(FROM_Z, at)))
				}}
				onPointerLeave={() => setOver(null)}
			>
				<clipPath id={clip}>
					<rect x={0} y={0} width={x(you)} height={height} />
				</clipPath>
				<polygon className="lb-char-under" clipPath={`url(#${clip})`} points={`${x(FROM_Z)},${height} ${line.join(' ')} ${x(TO_Z)},${height}`} />
				<polyline className="lb-char-line" points={line.join(' ')} />
				<line className="lb-char-grid" x1={8} x2={width - 8} y1={height} y2={height} />
				{over !== null && <line className="lb-char-cross" x1={x(over)} x2={x(over)} y1={top} y2={height} />}
				{LETTERS.slice(1).map((l) => (
					<g key={l.name}>
						<line className="lb-char-tick" x1={x(l.z)} x2={x(l.z)} y1={height} y2={height + 5} />
						<text className="lb-char-axis" x={x(l.z)} y={height + 20} textAnchor="middle">
							{l.name}
						</text>
					</g>
				))}
				<line className="lb-char-you" x1={x(you)} x2={x(you)} y1={12} y2={height} />
				<circle className="lb-char-dot" cx={x(you)} cy={y(you)} r={5} />
				<text className="lb-char-you__name" x={x(you) + (late ? -7 : 7)} y={20} textAnchor={late ? 'end' : 'start'}>
					You
				</text>
			</svg>
		</Chart>
	)
}

/* ------------------------------------------------------------------------------------- rank columns */

/** How many skills are at each rank. */
export function Columns({ bars, about }: { bars: readonly { name: string; count: number }[]; about: string }) {
	const [ref, width] = useWidth()
	const [over, setOver] = useState<number | null>(null)
	const [height, top] = [140, 22]
	const most = Math.max(1, ...bars.map((b) => b.count))
	const step = width / bars.length
	const wide = Math.min(46, step - 8)
	const tall = (count: number) => (count ? Math.max(4, (count / most) * (height - top)) : 0)
	const spot = over === null ? undefined : bars[over]
	return (
		<Chart about={about} box={{ ref, width }} tip={spot ? { x: (over! + 0.5) * step, y: height - tall(spot.count) - 22, says: <><b>{spot.count}</b> {spot.name}</> } : null}>
			<svg width={width} height={height + 26} viewBox={`0 0 ${width} ${height + 26}`} onPointerLeave={() => setOver(null)}>
				{bars.map((b, i) => {
					const h = tall(b.count)
					const left = (i + 0.5) * step - wide / 2
					const r = Math.min(4, h)
					return (
						<g key={b.name} onPointerEnter={() => setOver(i)}>
							<rect className="lb-char-hit" x={i * step} y={0} width={step} height={height + 26} />
							{h > 0 && <path className={`lb-char-bar${over === i ? ' lb-char-bar--over' : ''}`} d={`M${left},${height}v${-(h - r)}q0,${-r} ${r},${-r}h${wide - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />}
							<text x={(i + 0.5) * step} y={height - h - 7} textAnchor="middle" className={b.count ? undefined : 'lb-char-axis'}>
								{b.count}
							</text>
							<text className="lb-char-axis" x={(i + 0.5) * step} y={height + 18} textAnchor="middle">
								{step < 62 ? b.name.slice(0, step < 48 ? 4 : 7) : b.name}
							</text>
						</g>
					)
				})}
				<line className="lb-char-grid" x1={0} x2={width} y1={height} y2={height} />
			</svg>
		</Chart>
	)
}

/* ----------------------------------------------------------------------------------------- history */

export interface Moment {
	id: string
	/** Days, on any scale that is the same for all of them. */
	at: number
	value: number
	/** What it was, and when. */
	says: string
	when: string
}

/** One measure over time. */
export function History({ moments, say, about }: { moments: readonly Moment[]; say: (value: number) => string; about: string }) {
	const [ref, width] = useWidth()
	const [over, setOver] = useState<number | null>(null)
	const [height, top, left, right] = [132, 14, 62, 14]
	const values = moments.map((m) => m.value)
	const [low, high] = [Math.min(...values), Math.max(...values)]
	const [from, to] = [moments[0]!.at, moments.at(-1)!.at]
	const x = (at: number) => left + (to === from ? 0.5 : (at - from) / (to - from)) * (width - left - right)
	const y = (value: number) => top + (high === low ? 0.5 : (high - value) / (high - low)) * (height - top - 10)
	const spot = over === null ? undefined : moments[over]
	return (
		<Chart about={about} box={{ ref, width }} tip={spot ? { x: x(spot.at), y: y(spot.value) - 12, says: <><b>{spot.says}</b><br />{spot.when}</> } : null}>
			<svg
				width={width}
				height={height + 24}
				viewBox={`0 0 ${width} ${height + 24}`}
				onPointerMove={(e) => {
					const at = e.clientX - e.currentTarget.getBoundingClientRect().left
					setOver(moments.reduce((best, m, i) => (Math.abs(x(m.at) - at) < Math.abs(x(moments[best]!.at) - at) ? i : best), 0))
				}}
				onPointerLeave={() => setOver(null)}
			>
				{(high === low ? [high] : [high, low]).map((value) => (
					<g key={value}>
						<line className="lb-char-grid" x1={left} x2={width - right} y1={y(value)} y2={y(value)} />
						<text className="lb-char-axis" x={left - 8} y={y(value) + 4} textAnchor="end">
							{say(value)}
						</text>
					</g>
				))}
				{spot && <line className="lb-char-cross" x1={x(spot.at)} x2={x(spot.at)} y1={top} y2={height} />}
				<polyline className="lb-char-line" points={moments.map((m) => `${x(m.at).toFixed(1)},${y(m.value).toFixed(1)}`).join(' ')} />
				{moments.map((m, i) => (
					<circle key={m.id} className="lb-char-dot" cx={x(m.at)} cy={y(m.value)} r={over === i ? 6 : 4} />
				))}
				<text className="lb-char-axis" x={left} y={height + 18}>
					{moments[0]!.when}
				</text>
				<text className="lb-char-axis" x={width - right} y={height + 18} textAnchor="end">
					{moments.at(-1)!.when}
				</text>
			</svg>
		</Chart>
	)
}
