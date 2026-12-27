import type { Territory } from './hexMap'

/**
 * A colour per branch, in an order that keeps neighbours apart: branches leave the middle in order.
 * First the ground's, which is only ever seen pale, then the vivid one of what is unlocked on it.
 */
const BRANCHES = [
	['#2fb39b', '#009a7e'],
	['#d9656b', '#e8344b'],
	['#6f9fe8', '#2b74f5'],
	['#f2b62e', '#e07b00'],
	['#8f7fd6', '#7c54f0'],
	['#a8cf4f', '#5c9c00'],
	['#d184c4', '#d43db8'],
	['#4a9cc4', '#008fcb'],
	['#c9a878', '#b86a24'],
	['#6fbf6b', '#239f3a'],
	['#ee7658', '#f04e1a'],
	['#8a9f84', '#4b8f6c'],
	['#b3a656', '#968400'],
] as const
const NEUTRAL = ['#8fa3a8', '#56808e'] as const

/** What colours are mixed with: towards `paper` to step back, towards `ink` to stand out. */
export interface Palette {
	paper: string
	ink: string
	/** How far the ground goes to paper. */
	ground: number
	/** How far the vivid colours stand out from it (`contrast`). */
	vivid: number
}
export const LIGHT: Palette = { paper: '#ffffff', ink: '#14252b', ground: 0.88, vivid: 2.9 }
export const DARK: Palette = { paper: '#17181c', ink: '#f3f6f7', ground: 0.84, vivid: 5.4 }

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

/** How far apart two colours are in brightness, 1 to 21 (WCAG). */
export function contrast(a: string, b: string): number {
	const [x, y] = [a, b].map((c) => {
		const [r, g, blue] = channels(c).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * blue!
	})
	return (Math.max(x!, y!) + 0.05) / (Math.min(x!, y!) + 0.05)
}

/** `colour`, darker or on a dark board lighter where it takes that to stand out from `under` by `ratio`. */
function standOut(colour: string, under: string, ratio: number): string {
	const { h, s, l } = hsl(colour)
	const step = contrast(under, '#000000') > contrast(under, '#ffffff') ? -0.01 : 0.01
	let [out, at] = [colour, l]
	while (contrast(out, under) < ratio && (at += step) > 0 && at < 1) out = hex(h, s, at)
	return out
}

function hsl(colour: string): { h: number; s: number; l: number } {
	const [r, g, b] = channels(colour).map((v) => v / 255) as [number, number, number]
	const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)]
	const [l, range] = [(high + low) / 2, high - low]
	if (!range) return { h: 0, s: 0, l }
	const h = high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4
	return { h, s: range / (1 - Math.abs(2 * l - 1)), l }
}

/** Of a hue in sixths of the way round. */
function hex(h: number, s: number, l: number): string {
	const part = (n: number) => {
		const k = (n + h * 2) % 12
		return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
	}
	return `#${[0, 8, 4].map((n) => part(n).toString(16).padStart(2, '0')).join('')}`
}

const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))

/** Which colour is a territory's, and in which shade: one for each tree hung in its branch and each time round the list. */
const place = ({ branch, shade }: Territory) => [BRANCHES[branch % BRANCHES.length]!, (Math.floor(branch / BRANCHES.length) + shade) % 4] as const

/** The colour of a territory's ground, before it is made pale. */
export function colourOf(territory: Territory | null): string {
	if (!territory) return NEUTRAL[0]
	const [[base], step] = place(territory)
	return [base, mix(base, LIGHT.paper, 0.32), mix(base, LIGHT.ink, 0.2), mix(base, LIGHT.paper, 0.54)][step]!
}

const vivid = new Map<string, string>()

/** The colour of what is unlocked or in reach on it: far enough from its ground, and from the text on it, to read. */
export function vividOf(territory: Territory | null, { paper, ground, vivid: ratio }: Palette): string {
	const [[, base], step] = territory ? place(territory) : [NEUTRAL, 0]
	const key = `${base}${step}${paper}`
	let out = vivid.get(key)
	if (!out) {
		const shade = [base, mix(base, LIGHT.ink, 0.14), mix(base, LIGHT.paper, 0.1), mix(base, LIGHT.ink, 0.26)][step]!
		vivid.set(key, (out = standOut(shade, mix(colourOf(territory), paper, ground), ratio)))
	}
	return out
}

/** What a colour leaves when it fades: nearly grey, as light as it was. */
export function faded(colour: string): string {
	const { h, s, l } = hsl(colour)
	return hex(h, s * 0.22, l)
}
