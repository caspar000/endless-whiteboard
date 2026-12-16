/* eslint-disable react-hooks/rules-of-hooks */
import {
	useImageOrVideoAsset,
	BaseBoxShapeUtil,
	BlurUpImage,
	HTMLContainer,
	TLImageShape,
	TLOnDoubleClickHandler,
	TLShapePartial,
	Vec2d,
	imageShapeMigrations,
	imageShapeProps,
	toDomPrecision,
	useIsCropping,
	useValue,
	getGpuSnapshots,
	type GpuPrimitive,
	type SvgExportContext,
} from '@lifeboard/canvas-editor'
import { useEffect, useState } from 'react'
import { HyperlinkButton } from '../shared/HyperlinkButton'
import { SeeThroughRectangle, isImageSeeThroughAt } from './seeThrough'
import { usePrefersReducedMotion } from '../shared/usePrefersReducedMotion'

const loadImage = async (url: string): Promise<HTMLImageElement> => {
	return new Promise((resolve, reject) => {
		const image = new Image()
		image.onload = () => resolve(image)
		image.onerror = () => reject(new Error('Failed to load image'))
		image.crossOrigin = 'anonymous'
		image.src = url
	})
}

const getStateFrame = async (url: string) => {
	const image = await loadImage(url)

	const canvas = document.createElement('canvas')
	canvas.width = image.width
	canvas.height = image.height

	const ctx = canvas.getContext('2d')
	if (!ctx) return

	ctx.drawImage(image, 0, 0)
	return canvas.toDataURL()
}

async function getDataURIFromURL(url: string): Promise<string> {
	const response = await fetch(url)
	const blob = await response.blob()
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onloadend = () => resolve(reader.result as string)
		reader.onerror = reject
		reader.readAsDataURL(blob)
	})
}

/** @public */
export class ImageShapeUtil extends BaseBoxShapeUtil<TLImageShape> {
	static override type = 'image' as const
	static override props = imageShapeProps
	static override migrations = imageShapeMigrations

	override canLeavePage(_shape: TLImageShape) {
		return true
	}

	override getRenderKey(shape: TLImageShape) {
		// The crop preview (see `component`).
		return this.editor.isOnlySelectedShape(shape.id) &&
			this.editor.isInAny('select.crop', 'select.cropping', 'select.pointing_crop_handle')
			? 'crop'
			: ''
	}

	override isAspectRatioLocked = () => true
	override rendersAhead = () => true
	override canCrop = () => true

	/** Solid where the picture is, see-through where it isn't (./seeThrough.ts). */
	override getGeometry(shape: TLImageShape) {
		return new SeeThroughRectangle({ width: shape.props.w, height: shape.props.h, isFilled: true }, (point) =>
			isImageSeeThroughAt(this.editor, shape, point)
		)
	}

	override getDefaultProps(): TLImageShape['props'] {
		return {
			w: 100,
			h: 100,
			assetId: null,
			playing: true,
			url: '',
			crop: null,
			flipX: false,
			flipY: false,
			altText: '',
		}
	}

	component(shape: TLImageShape) {
		const containerStyle = getContainerStyle(shape)
		const isCropping = useIsCropping(shape.id)
		const prefersReducedMotion = usePrefersReducedMotion()
		const [staticFrameSrc, setStaticFrameSrc] = useState('')

		const asset = shape.props.assetId ? this.editor.getAsset(shape.props.assetId) : undefined
		// Where to load it from: the store's asset store decides (docs/fork-parity.md E10).
		const { url, placeholder } = useImageOrVideoAsset({ assetId: shape.props.assetId, width: shape.props.w })

		if (asset?.type === 'bookmark') {
			throw Error("Bookmark assets can't be rendered as images")
		}

		const isSelected = useValue(
			'onlySelectedShape',
			() => shape.id === this.editor.getOnlySelectedShape()?.id,
			[this.editor]
		)

		const showCropPreview =
			isSelected &&
			isCropping &&
			this.editor.isInAny('select.crop', 'select.cropping', 'select.pointing_crop_handle')

		// We only want to reduce motion for mimeTypes that have motion
		const reduceMotion =
			prefersReducedMotion &&
			(asset?.props.mimeType?.includes('video') || asset?.props.mimeType?.includes('gif'))

		useEffect(() => {
			if (url && 'mimeType' in (asset?.props ?? {}) && asset?.props.mimeType === 'image/gif') {
				let cancelled = false
				const run = async () => {
					const newStaticFrame = await getStateFrame(url)
					if (cancelled) return
					if (newStaticFrame) {
						setStaticFrameSrc(newStaticFrame)
					}
				}
				run()

				return () => {
					cancelled = true
				}
			}
		}, [prefersReducedMotion, asset?.props, url])

		return (
			<>
				{url && showCropPreview && (
					<div style={containerStyle}>
						<div
							className="tl-image"
							style={{
								opacity: 0.1,
								backgroundImage: `url(${
									!shape.props.playing || reduceMotion ? staticFrameSrc : url
								})`,
							}}
							draggable={false}
						/>
					</div>
				)}
				<HTMLContainer
					id={shape.id}
					style={{ overflow: 'hidden', width: shape.props.w, height: shape.props.h }}
				>
					<div className="tl-image-container" style={containerStyle}>
						{/* An <img> rather than upstream's background image, so the alt text reaches
						    assistive tech, as in today's tldraw. Blurred until the picture has loaded. */}
						<BlurUpImage
							className="tl-image"
							src={(!shape.props.playing || reduceMotion ? staticFrameSrc : url) || null}
							placeholder={placeholder}
							alt={shape.props.altText}
							style={{
								// Flipped images (stored since tldraw 2.4) draw mirrored.
								transform: `scale(${shape.props.flipX ? -1 : 1}, ${shape.props.flipY ? -1 : 1})`,
							}}
							draggable={false}
						/>
						{asset?.props.isAnimated && !shape.props.playing && (
							<div className="tl-image__tg">GIF</div>
						)}
					</div>
					{'url' in shape.props && shape.props.url && (
						<HyperlinkButton url={shape.props.url} zoomLevel={this.editor.getZoomLevel()} />
					)}
				</HTMLContainer>
			</>
		)
	}

	/** Drawn by the GPU layer as its element shows it (docs/gpu-renderer-plan.md, phase 4c). */
	override toGpu(shape: TLImageShape): GpuPrimitive[] | null {
		return getGpuSnapshots(this.editor).get(shape) ?? null
	}

	indicator(shape: TLImageShape) {
		const isCropping = useIsCropping(shape.id)
		if (isCropping) {
			return null
		}
		return <rect width={toDomPrecision(shape.props.w)} height={toDomPrecision(shape.props.h)} />
	}

	override async toSvg(shape: TLImageShape, ctx: SvgExportContext) {
		const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
		const asset = shape.props.assetId ? this.editor.getAsset(shape.props.assetId) : null

		// A picture that ends up smaller than the board (a preview) takes the picture at the size it is
		// drawn there, the copy the board itself shows at that size: a preview of a board of photos took
		// every one whole, and turning that into pixels held the page for half a second.
		const assetW = asset && 'w' in asset.props ? asset.props.w : 0
		const resolveAs = ctx.pictureScale && assetW
			? { screenScale: (shape.props.w * ctx.pictureScale) / (assetW * this.editor.getInstanceState().devicePixelRatio) }
			: { shouldResolveToOriginal: true }
		let src = (await this.editor.resolveAssetUrl(shape.props.assetId, resolveAs)) || asset?.props.src || ''
		if (src && !src.startsWith('data:')) {
			// An exported SVG can't load anything: remote images, and the `blob:` URLs an app's asset
			// store resolves to (Lifeboard's does), go in as data URIs.
			src = (await getDataURIFromURL(src)) || ''
		}

		const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
		image.setAttributeNS('http://www.w3.org/1999/xlink', 'href', src)
		const containerStyle = getContainerStyle(shape)
		const crop = shape.props.crop
		if (containerStyle.transform && crop) {
			const { transform, width, height } = containerStyle
			const croppedWidth = (crop.bottomRight.x - crop.topLeft.x) * width
			const croppedHeight = (crop.bottomRight.y - crop.topLeft.y) * height

			const points = [
				new Vec2d(0, 0),
				new Vec2d(croppedWidth, 0),
				new Vec2d(croppedWidth, croppedHeight),
				new Vec2d(0, croppedHeight),
			]

			const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
			polygon.setAttribute('points', points.map((p) => `${p.x},${p.y}`).join(' '))

			const clipPath = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath')
			clipPath.setAttribute('id', 'cropClipPath')
			clipPath.appendChild(polygon)

			const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
			defs.appendChild(clipPath)
			g.appendChild(defs)

			const innerElement = document.createElementNS('http://www.w3.org/2000/svg', 'g')
			innerElement.setAttribute('clip-path', 'url(#cropClipPath)')
			image.setAttribute('width', width.toString())
			image.setAttribute('height', height.toString())
			image.style.transform = transform
			innerElement.appendChild(image)
			g.appendChild(innerElement)
		} else {
			image.setAttribute('width', shape.props.w.toString())
			image.setAttribute('height', shape.props.h.toString())
			g.appendChild(image)
		}

		// Mirrored as the canvas draws a flipped image.
		const { flipX, flipY, w, h } = shape.props
		if (flipX || flipY) {
			g.setAttribute('transform', `matrix(${flipX ? -1 : 1} 0 0 ${flipY ? -1 : 1} ${flipX ? w : 0} ${flipY ? h : 0})`)
		}

		return g
	}

	override onDoubleClick = (shape: TLImageShape) => {
		const asset = shape.props.assetId ? this.editor.getAsset(shape.props.assetId) : undefined

		if (!asset) return

		const canPlay =
			asset.props.src && 'mimeType' in asset.props && asset.props.mimeType === 'image/gif'

		if (!canPlay) return

		this.editor.updateShapes([
			{
				type: 'image',
				id: shape.id,
				props: {
					playing: !shape.props.playing,
				},
			},
		])
	}

	override onDoubleClickEdge: TLOnDoubleClickHandler<TLImageShape> = (shape) => {
		const props = shape.props
		if (!props) return

		if (this.editor.getCroppingShapeId() !== shape.id) {
			return
		}

		const crop = structuredClone(props.crop) || {
			topLeft: { x: 0, y: 0 },
			bottomRight: { x: 1, y: 1 },
		}

		// The true asset dimensions
		const w = (1 / (crop.bottomRight.x - crop.topLeft.x)) * shape.props.w
		const h = (1 / (crop.bottomRight.y - crop.topLeft.y)) * shape.props.h

		const pointDelta = new Vec2d(crop.topLeft.x * w, crop.topLeft.y * h).rot(shape.rotation)

		const partial: TLShapePartial<TLImageShape> = {
			id: shape.id,
			type: shape.type,
			x: shape.x - pointDelta.x,
			y: shape.y - pointDelta.y,
			props: {
				crop: {
					topLeft: { x: 0, y: 0 },
					bottomRight: { x: 1, y: 1 },
				},
				w,
				h,
			},
		}

		this.editor.updateShapes([partial])
	}
}

/**
 * When an image is cropped we need to translate the image to show the portion withing the cropped
 * area. We do this by translating the image by the negative of the top left corner of the crop
 * area.
 *
 * @param shape - Shape The image shape for which to get the container style
 * @returns - Styles to apply to the image container
 */
function getContainerStyle(shape: TLImageShape) {
	const crop = shape.props.crop
	const topLeft = crop?.topLeft
	if (!topLeft) {
		return {
			width: shape.props.w,
			height: shape.props.h,
		}
	}

	const w = (1 / (crop.bottomRight.x - crop.topLeft.x)) * shape.props.w
	const h = (1 / (crop.bottomRight.y - crop.topLeft.y)) * shape.props.h

	const offsetX = -topLeft.x * w
	const offsetY = -topLeft.y * h
	return {
		transform: `translate(${offsetX}px, ${offsetY}px)`,
		width: w,
		height: h,
	}
}
