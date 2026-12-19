import { PageCurl, type CurlSettings } from '@lifeboard/node-kit'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'

/**
 * Turning the notebook's pages. The spread being left is drawn to a picture, the notebook goes to the
 * next one, and the picture curls off it, as a page does in the book reader. Anything that goes wrong on
 * the way (no picture, or a slow one, or motion switched off) only costs the animation.
 */

/** Which way through the notebook: 1 towards the end, -1 back. */
export type Direction = 1 | -1

interface Turner {
	/** The spread in view, set by the Book. */
	spread: RefObject<HTMLDivElement | null>
	/** Goes somewhere else in the notebook, with `go`, and turns the page there. */
	turn: (direction: Direction, go: () => void) => void
}

const TurnContext = createContext<Turner>({ spread: { current: null }, turn: (_, go) => go() })
export const useTurn = () => useContext(TurnContext)

/** The reader's own page turn, as it comes. */
const CURL: CurlSettings = { turnMs: 580, curlAngle: 16, curlRadius: 5, pageShadow: true }
/** The longest a page may take to draw before it is turned without one. */
const PICTURE_MS = 400
/** After this the curl is taken away, whether it finished or not: a tab in the background never draws. */
const GONE_MS = CURL.turnMs + 400

interface Sheet {
	n: number
	texture: HTMLCanvasElement
	rect: DOMRect
	back: boolean
	paper: string
}

const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden

async function pictureOf(el: HTMLElement, rect: DOMRect): Promise<HTMLCanvasElement | null> {
	const slow = new Promise<null>((resolve) => setTimeout(() => resolve(null), PICTURE_MS))
	const draw = import('@zumer/snapdom').then(({ snapdom }) =>
		snapdom.toCanvas(el, { scale: rect.width / el.offsetWidth, dpr: Math.min(2, window.devicePixelRatio || 1), embedFonts: true, cache: 'auto', outerTransforms: false, outerShadows: false })
	)
	return Promise.race([draw, slow]).catch(() => null)
}

export function TurnProvider({ children }: { children: ReactNode }) {
	const spread = useRef<HTMLDivElement>(null)
	const [sheet, setSheet] = useState<Sheet | null>(null)
	const busy = useRef(false)
	const mounted = useRef(true)
	useEffect(() => {
		mounted.current = true
		// Loaded ahead, so the first turn doesn't wait for it.
		void import('@zumer/snapdom').catch(() => {})
		return () => {
			mounted.current = false
		}
	}, [])
	useEffect(() => {
		if (!sheet) return
		const timer = setTimeout(() => setSheet(null), GONE_MS)
		return () => clearTimeout(timer)
	}, [sheet])

	const turn = useCallback((direction: Direction, go: () => void) => {
		const el = spread.current
		if (!el || still()) return go()
		if (busy.current) return
		busy.current = true
		// What is being written is put down first, so it is in the picture and saved.
		if (document.activeElement instanceof HTMLElement && el.contains(document.activeElement)) document.activeElement.blur()
		const rect = el.getBoundingClientRect()
		void pictureOf(el, rect).then((texture) => {
			busy.current = false
			if (!mounted.current) return
			// Over the page before the next one is drawn under it.
			if (texture) flushSync(() => setSheet((was) => ({ n: (was?.n ?? 0) + 1, texture, rect, back: direction < 0, paper: getComputedStyle(el).getPropertyValue('--nb-paper-back').trim() || '#888' })))
			go()
		})
	}, [])

	const value = useMemo(() => ({ spread, turn }), [turn])
	return (
		<TurnContext.Provider value={value}>
			{children}
			{sheet &&
				createPortal(
					<div className="lb-nb-curl" style={{ left: sheet.rect.left, top: sheet.rect.top }}>
						<PageCurl
							key={sheet.n}
							texture={sheet.texture}
							textureWidth={sheet.texture.width}
							textureHeight={sheet.texture.height}
							width={sheet.rect.width}
							height={sheet.rect.height}
							back={sheet.back}
							paper={sheet.paper}
							settings={CURL}
							onDone={() => setSheet(null)}
						/>
					</div>,
					document.body
				)}
		</TurnContext.Provider>
	)
}
