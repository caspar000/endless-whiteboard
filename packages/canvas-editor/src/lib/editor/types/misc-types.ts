import { Box2d } from '../../primitives/Box2d'

/** @public */
export type RequiredKeys<T, K extends keyof T> = Partial<Omit<T, K>> & Pick<T, K>
/** @public */
export type OptionalKeys<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

/** @public */
export type TLSvgOptions = {
	bounds: Box2d
	scale: number
	background: boolean
	/** Room around the shapes, in page units; `auto` trims to what's drawn, strokes and all. */
	padding: number | 'auto'
	darkMode?: boolean
	preserveAspectRatio: React.SVGAttributes<SVGSVGElement>['preserveAspectRatio']
	/**
	 * For a picture drawn behind what the user is doing (a board's preview): awaited before each shape,
	 * so whoever asked can give the page its frames and its input in between, or reject to give the
	 * picture up. The shapes are then drawn one after another. Without it they are all drawn in one
	 * task, which is quicker and keeps the page busy for as long as it takes.
	 */
	pace?: () => Promise<void>
	/**
	 * How many pixels a unit of the board becomes in the finished picture, for a picture made smaller
	 * than the board (a board's preview): pictures on the board go in at that size rather than their
	 * own. Without it they go in whole, as an export the user asked for wants them.
	 */
	pictureScale?: number
}
