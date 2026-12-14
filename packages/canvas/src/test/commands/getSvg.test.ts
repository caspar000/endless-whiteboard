import { DefaultDashStyle, SVG_PADDING, createShapeId, toRichText } from '@lifeboard/canvas-editor'
import { TestEditor } from '../TestEditor'

let editor: TestEditor

const ids = {
	boxA: createShapeId('boxA'),
	boxB: createShapeId('boxB'),
	boxC: createShapeId('boxC'),
}

beforeEach(() => {
	editor = new TestEditor()
	editor.setStyleForNextShapes(DefaultDashStyle, 'solid')
	editor.setStyleForSelectedShapes(DefaultDashStyle, 'solid')
	editor.createShapes([
		{
			id: ids.boxA,
			type: 'geo',
			x: 0,
			y: 0,
			props: {
				w: 100,
				h: 100,
				richText: toRichText('Hello world'),
			},
		},
		{
			id: ids.boxB,
			type: 'geo',
			x: 100,
			y: 100,
			props: {
				w: 50,
				h: 50,
			},
		},
		{
			id: ids.boxC,
			type: 'geo',
			x: 400,
			y: 400,
			props: {
				w: 100,
				h: 100,
				fill: 'pattern',
			},
		},
	])
	editor.selectAll()
})

it('gets an SVG', async () => {
	const svg = await editor.getSvg(editor.getSelectedShapeIds())

	expect(svg).toBeTruthy()
})

it('Does not get an SVG when no ids are provided', async () => {
	const svg = await editor.getSvg([])

	expect(svg).toBeFalsy()
})

it('Gets the bounding box at the correct size', async () => {
	const svg = await editor.getSvg(editor.getSelectedShapeIds())
	const bbox = editor.getSelectionRotatedPageBounds()!
	const expanded = bbox.expandBy(SVG_PADDING) // adds 32px padding

	expect(svg!.getAttribute('width')).toMatch(expanded.width + '')
	expect(svg!.getAttribute('height')).toMatch(expanded.height + '')
})

it('Gets the bounding box at the correct size', async () => {
	const svg = (await editor.getSvg(editor.getSelectedShapeIds()))!
	const bbox = editor.getSelectionRotatedPageBounds()!
	const expanded = bbox.expandBy(SVG_PADDING) // adds 32px padding

	expect(svg!.getAttribute('width')).toMatch(expanded.width + '')
	expect(svg!.getAttribute('height')).toMatch(expanded.height + '')
})

it('Matches a snapshot', async () => {
	const svg = (await editor.getSvg(editor.getSelectedShapeIds()))!

	const elm = document.createElement('wrapper')
	elm.appendChild(svg)

	expect(elm).toMatchSnapshot('Basic SVG')
})

it('Accepts a scale option', async () => {
	const svg1 = (await editor.getSvg(editor.getSelectedShapeIds(), { scale: 1 }))!

	expect(svg1.getAttribute('width')).toBe('564')

	const svg2 = (await editor.getSvg(editor.getSelectedShapeIds(), { scale: 2 }))!

	expect(svg2.getAttribute('width')).toBe('1128')
})

it('Accepts a background option', async () => {
	const svg1 = (await editor.getSvg(editor.getSelectedShapeIds(), { background: true }))!

	expect(svg1.style.backgroundColor).not.toBe('transparent')

	const svg2 = (await editor.getSvg(editor.getSelectedShapeIds(), { background: false }))!

	expect(svg2.style.backgroundColor).toBe('transparent')
})

describe('paced, for a picture drawn behind the user', () => {
	it('waits on the pace before each shape, and draws the same', async () => {
		const ids = editor.getSelectedShapeIds()
		let turns = 0
		let drawing = 0
		let most = 0
		const pace = async () => {
			turns++
			most = Math.max(most, ++drawing)
			await Promise.resolve()
			drawing--
		}
		const paced = (await editor.getSvg(ids, { pace }))!
		const plain = (await editor.getSvg(ids))!
		expect(turns).toBe(ids.length)
		// One shape at a time: the next waits for its turn.
		expect(most).toBe(1)
		expect(paced.outerHTML).toBe(plain.outerHTML)
	})

	it('leaves out a shape deleted while it waited', async () => {
		const ids = [...editor.getSelectedShapeIds()]
		let turn = 0
		const svg = await editor.getSvg(ids, {
			pace: async () => {
				if (turn++ === 0) editor.deleteShapes([ids[ids.length - 1]!])
			},
		})
		expect(svg).toBeTruthy()
	})

	it('gives the picture up when the pace rejects', async () => {
		await expect(
			editor.getSvg(editor.getSelectedShapeIds(), {
				pace: async () => {
					throw new Error('given up')
				},
			})
		).rejects.toThrow('given up')
	})
})
