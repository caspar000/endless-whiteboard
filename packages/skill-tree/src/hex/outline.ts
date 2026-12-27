import { corners } from './hexMap'

/** A skill node's face, for its box: it fills its hexagon but for the ground around it. */
export const FACE = 92 / 150

/** The hexagon a node is drawn as, a little outside its edge, for its outline on hover and selection. */
export function hexOutline({ w, h }: { w: number; h: number }, pointed = false, scale = 1): string {
	const r = w >= 300 ? w / 2 + 14 : Math.min(w * FACE, 112) * scale + 12
	return `M${corners(w / 2, h / 2, r, pointed).map((p) => `${p.x},${p.y}`).join('L')}Z`
}
