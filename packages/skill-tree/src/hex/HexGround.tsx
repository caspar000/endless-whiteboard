import { computed, react, useEditor, useValue, type Computed, type Editor, type TLPictureLayer, type TLShapeId } from '@lifeboard/canvas'
import { useLayoutEffect, useRef } from 'react'
import { hexagonsShown } from '../treePrefs'
import { placeNames, type PlacedName } from './names'
import { buildScene, drawNames, drawScene, FAR, nameFont, NEAR, straight, wayTo, type HexScene } from './paint'
import { hexTrees } from './readBoard'

/**
 * The hexagon view (treePrefs.ts, `nodeShape`): under the board's shapes the ground, paths and faces of every
 * tree on it, and over them the names of its territories. It only looks: no shape changes, so
 * switching to it and back touches nothing saved, and each device has its own choice.
 */
export function HexGround() {
	const on = useValue('lifeboard:hex-ground', hexagonsShown, [])
	return on ? <Ground /> : null
}

export function HexNames() {
	const on = useValue('lifeboard:hex-names', hexagonsShown, [])
	return on ? <Names /> : null
}

function Ground() {
	const editor = useEditor()
	const canvas = useRef<HTMLCanvasElement>(null)
	useLayoutEffect(() => {
		const scenes = computed('lifeboard:hex-scenes', () => hexTrees(editor).map((tree) => buildScene(tree, editor.user.getIsDarkMode())))
		// The one node selected shows its way back to the middle, and its lines to other parts of the tree.
		const picked = computed('lifeboard:hex-picked', () => {
			const only = editor.getOnlySelectedShape()?.id
			const tree = only && hexTrees(editor).find((t) => t.map.nodes.has(only))
			return tree ? { tree: hexTrees(editor).indexOf(tree), way: wayTo(tree.map, only), extra: straight(tree.map, (l) => l.from === only || l.to === only) } : null
		})
		const stopDrawing = drawing(editor, canvas.current!, (g, zoom) => {
			const lit = picked.get()
			scenes.get().forEach((scene, i) => drawScene(g, scene, zoom, lit?.tree === i ? lit : null))
		})
		// How much a node says of itself goes by the zoom, for all of them at once (styles.css).
		const box = editor.getContainer()
		const stopZoom = react('lifeboard:hex-distance', () => {
			const zoom = editor.getZoomLevel()
			box.dataset.lbHex = zoom < FAR ? 'far' : zoom < NEAR ? 'middle' : 'near'
		})
		const layers = pictureLayers(editor, scenes, getComputedStyle(box).fontFamily)
		for (const layer of layers) editor.pictureLayers.add(layer)
		return () => {
			for (const layer of layers) editor.pictureLayers.delete(layer)
			stopDrawing()
			stopZoom()
			delete box.dataset.lbHex
		}
	}, [editor])
	return <canvas ref={canvas} className="lb-hexmap" aria-hidden />
}

function Names() {
	const editor = useEditor()
	const canvas = useRef<HTMLCanvasElement>(null)
	useLayoutEffect(() => {
		const font = getComputedStyle(canvas.current!).fontFamily
		const names = placed(editor, font)
		return drawing(editor, canvas.current!, (g, zoom) => zoom < 0.36 && drawNames(g, names.get().flat(), zoom, editor.user.getIsDarkMode(), font))
	}, [editor])
	return <canvas ref={canvas} className="lb-hexmap" aria-hidden />
}

/** Each tree's names, where they go. */
function placed(editor: Editor, font: string) {
	const measure = document.createElement('canvas').getContext('2d')!
	measure.font = nameFont(100, font)
	return computed<PlacedName[][]>('lifeboard:hex-names', () => hexTrees(editor).map(({ map, nodes, nameOf }) => {
			const inUse = new Set(nodes.filter((n) => n.look.state !== 'locked' && n.kind !== 'entry' && n.kind !== 'work').map((n) => n.id))
			return placeNames(map, nameOf, (text) => measure.measureText(text).width / 100, inUse)
		}))
}

/** The same for an export or the board's preview: the trees with a node in it, at the distance they are seen from now, as their labels are. */
function pictureLayers(editor: Editor, scenes: Computed<HexScene[]>, font: string): TLPictureLayer[] {
	const names = placed(editor, font)
	const layer = (place: TLPictureLayer['place'], draw: (g: CanvasRenderingContext2D, tree: number, zoom: number) => void): TLPictureLayer => ({
		place,
		draw(g, ids) {
			const inside = hexTrees(editor).flatMap(({ nodes }, i) => (nodes.some((n) => ids.has(n.id as TLShapeId)) ? [i] : []))
			for (const i of inside) draw(g, i, editor.getZoomLevel())
			return inside.length > 0
		},
	})
	return [
		layer('under', (g, i, zoom) => drawScene(g, scenes.get()[i]!, zoom, null)),
		layer('over', (g, i, zoom) => zoom < 0.36 && drawNames(g, names.get()[i]!, zoom, editor.user.getIsDarkMode(), font)),
	]
}

/** Keeps a canvas over the whole viewport drawn, in page coordinates: again on the next frame whenever something `draw` read changes. */
function drawing(editor: Editor, canvas: HTMLCanvasElement, draw: (g: CanvasRenderingContext2D, zoom: number) => void): () => void {
	const g = canvas.getContext('2d')!
	return react(
		'lifeboard:hex-draw',
		() => {
			const { x, y, z } = editor.getCamera()
			const { w, h } = editor.getViewportScreenBounds()
			const ratio = editor.getInstanceState().devicePixelRatio
			const [width, height] = [Math.round(w * ratio), Math.round(h * ratio)]
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width
				canvas.height = height
			}
			g.setTransform(1, 0, 0, 1, 0, 0)
			g.clearRect(0, 0, width, height)
			g.setTransform(ratio * z, 0, 0, ratio * z, ratio * z * x, ratio * z * y)
			draw(g, z)
		},
		{ scheduleEffect: onNextFrame() }
	)
}

/** Once a frame however often it is asked. */
function onNextFrame(): (run: () => void) => void {
	let waiting = false
	return (run) => {
		if (waiting) return
		waiting = true
		requestAnimationFrame(() => {
			waiting = false
			run()
		})
	}
}
