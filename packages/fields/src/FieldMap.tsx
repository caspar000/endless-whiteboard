import type { ReactNode } from 'react'
import { areaInWork, isMade, type FieldDraft } from './draft'

/**
 * The draft as it will grow: the field in the middle, its areas around it, their tiers outward, and the
 * skills beside the tiers of the area being drafted. Dashed for what Claude added from no source.
 */

/** Hues told apart side by side, the first eight areas each getting their own. */
const HUES = [172, 268, 38, 335, 208, 95, 15, 240]
export const areaColor = (at: number): string => `hsl(${HUES[at % HUES.length]} 48% 52%)`

const color = (at: number) => ({ '--area': areaColor(at) }) as React.CSSProperties

const hex = (x: number, y: number, r: number): string => [0, 60, 120, 180, 240, 300].map((a) => `${(x + r * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(y + r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`).join(' ')

/** A name in up to three short lines around a point. */
function Name({ text, x, y, size }: { text: string; x: number; y: number; size: number }) {
	const lines = ['']
	for (const word of text.split(' ')) {
		const last = lines[lines.length - 1]!
		if (last && `${last} ${word}`.length > 12) lines.push(word)
		else lines[lines.length - 1] = last ? `${last} ${word}` : word
	}
	const shown = lines.slice(0, 3).map((l) => (l.length > 14 ? `${l.slice(0, 13)}…` : l))
	return (
		<text textAnchor="middle" fontSize={size} fontWeight={600}>
			{shown.map((line, i) => (
				<tspan key={i} x={x} y={y + size * 0.35 + (i - (shown.length - 1) / 2) * (size + 1.5)}>
					{line}
				</tspan>
			))}
		</text>
	)
}

export function FieldMap({ draft }: { draft: FieldDraft }) {
	const areas = draft.areas
	const middle = Math.max(120, (areas.length * 112) / 6.28)
	const work = areaInWork(draft)
	const box = areas.length ? [-50, -44, 50, 44] : [-170, -150, 170, 150]
	const see = (x: number, y: number, r: number) => {
		box[0] = Math.min(box[0]!, x - r)
		box[1] = Math.min(box[1]!, y - r)
		box[2] = Math.max(box[2]!, x + r)
		box[3] = Math.max(box[3]!, y + r)
	}
	const lines: ReactNode[] = []
	const cells: ReactNode[] = []
	areas.forEach((area, i) => {
		const turn = ((-90 + (i * 360) / areas.length) * Math.PI) / 180
		const at = (out: number, aside = 0): [number, number] => [Math.cos(turn) * out - Math.sin(turn) * aside, Math.sin(turn) * out + Math.cos(turn) * aside]
		const [x, y] = at(middle)
		const mine = area.id === work?.id
		const showSkills = draft.stop === 3 && (mine || area.planted)
		const pale = draft.stop === 3 && !showSkills
		const [endX, endY] = at(area.tiers.length ? middle + 64 + (area.tiers.length - 1) * 24 : middle)
		see(x, y, 51)
		lines.push(<line key={area.id} x1={0} y1={0} x2={endX} y2={endY} strokeWidth={6} style={color(i)} className={pale ? 'lb-field-map__pale' : ''} />)
		const group: ReactNode[] = []
		area.tiers.forEach((tier, j) => {
			const [u, w] = at(middle + 64 + j * 24)
			see(u, w, 12)
			if (showSkills) {
				tier.skills.forEach((skill, k) => {
					const [sx, sy] = at(middle + 64 + j * 24, (k % 2 ? -1 : 1) * (22 + Math.floor(k / 2) * 17))
					see(sx, sy, 8)
					lines.push(<line key={skill.id} x1={u} y1={w} x2={sx} y2={sy} strokeWidth={3} style={color(i)} />)
					group.push(<polygon key={skill.id} points={hex(sx, sy, 7)} className={isMade(skill) ? 'lb-field-map__made' : 'lb-field-map__full'} />)
				})
			}
			const tested = draft.stop >= 2 && !!tier.test.text
			group.push(<polygon key={tier.id} points={hex(u, w, 11)} className={`${tested ? 'lb-field-map__full' : ''}${isMade(tested ? tier.test : tier) ? ' lb-field-map__made' : ''}`} />)
		})
		cells.push(
			<g key={area.id} style={color(i)} className={pale ? 'lb-field-map__pale' : ''}>
				{group}
				<polygon points={hex(x, y, 50)} className={`lb-field-map__area${isMade(area) ? ' lb-field-map__made' : ''}`} />
				<Name text={area.name || 'Unnamed'} x={x} y={y} size={14.5} />
			</g>
		)
	})
	const name = draft.name.trim() || 'New Field'
	return (
		<svg
			className="lb-field-map"
			viewBox={`${box[0]! - 6} ${box[1]! - 6} ${box[2]! - box[0]! + 12} ${box[3]! - box[1]! + 12}`}
			role="img"
			aria-label={`${name} in the middle${areas.length ? `, with ${areas.map((a) => a.name || 'an unnamed area').join(', ')} around it` : ''}`}
		>
			{lines}
			<g className="lb-field-map__middle">
				<polygon points={hex(0, 0, 52)} />
				<Name text={name} x={0} y={0} size={16} />
			</g>
			{cells}
		</svg>
	)
}
