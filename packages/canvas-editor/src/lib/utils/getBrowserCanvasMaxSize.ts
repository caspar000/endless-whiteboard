import canvasSize from 'canvas-size'

export type CanvasMaxSize = {
	maxWidth: number
	maxHeight: number
	maxArea: number
}

let maxSizePromise: Promise<CanvasMaxSize> | null = null

export function getBrowserCanvasMaxSize() {
	if (!maxSizePromise) {
		maxSizePromise = calculateBrowserCanvasMaxSize()
	}

	return maxSizePromise
}

/**
 * A canvas every browser makes: no side over 4,096 and no more than 16,777,216 pixels, which is iOS
 * Safari's limit and the smallest there is.
 */
const EVERY_BROWSER: CanvasMaxSize = { maxWidth: 4096, maxHeight: 4096, maxArea: 4096 * 4096 }

/**
 * The limits to hold a canvas of `width` by `height` to. One that every browser makes is held to
 * those limits, which it is within, and the browser is never asked for its own: finding them fills
 * canvases of up to 16,384 px a side, which kept the page busy for half a second the first time a
 * picture was drawn in a session (a board's preview, a pasted image).
 */
export async function getCanvasMaxSizeFor(width: number, height: number): Promise<CanvasMaxSize> {
	const { maxWidth, maxHeight, maxArea } = EVERY_BROWSER
	if (width <= maxWidth && height <= maxHeight && width * height <= maxArea) return EVERY_BROWSER
	return getBrowserCanvasMaxSize()
}

async function calculateBrowserCanvasMaxSize(): Promise<CanvasMaxSize> {
	const maxWidth = await canvasSize.maxWidth({ usePromise: true })
	const maxHeight = await canvasSize.maxHeight({ usePromise: true })
	const maxArea = await canvasSize.maxArea({ usePromise: true })
	return {
		maxWidth: maxWidth.width,
		maxHeight: maxHeight.height,
		maxArea: maxArea.width * maxArea.height,
	}
}
