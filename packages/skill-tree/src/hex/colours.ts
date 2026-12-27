import type { Territory } from './hexMap'

/** A colour per branch, in an order that keeps neighbours apart: branches leave the middle in order. */
const BRANCHES = ['#2fb39b', '#d9656b', '#6f9fe8', '#f2b62e', '#8f7fd6', '#a8cf4f', '#d184c4', '#4a9cc4', '#c9a878', '#6fbf6b', '#ee7658', '#8a9f84', '#b3a656']
const NEUTRAL = '#8fa3a8'

/** What colours are mixed with: towards `paper` to step back, towards `ink` to stand out. */
export interface Palette {
	paper: string
	ink: string
	/** How far an area's own hexagon goes to ink, and the ground and a locked skill to paper. */
	area: number
	ground: number
	locked: number
}
export const LIGHT: Palette = { paper: '#ffffff', ink: '#14252b', area: 0.68, ground: 0.5, locked: 0.74 }
export const DARK: Palette = { paper: '#17181c', ink: '#f3f6f7', area: 0.34, ground: 0.66, locked: 0.52 }

const mixed = new Map<string, string>()

/** `a` with a share `t` of `b` in it. */
export function mix(a: string, b: string, t: number): string {
	const share = Math.round(Math.max(0, Math.min(1, t)) * 50) / 50
	const key = `${a}${b}${share}`
	let out = mixed.get(key)
	if (!out) {
		const [x, y] = [channels(a), channels(b)]
		out = `#${x.map((c, i) => Math.round(c + (y[i]! - c) * share).toString(16).padStart(2, '0')).join('')}`
		mixed.set(key, out)
	}
	return out
}

const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))

/** A territory's colour: its branch's, in a shade for each tree hung in it and each time round the list. */
export function colourOf(territory: Territory | null): string {
	if (!territory) return NEUTRAL
	const base = BRANCHES[territory.branch % BRANCHES.length]!
	const step = Math.floor(territory.branch / BRANCHES.length) + territory.shade
	return [base, mix(base, LIGHT.paper, 0.32), mix(base, LIGHT.ink, 0.2), mix(base, LIGHT.paper, 0.54)][step % 4]!
}
