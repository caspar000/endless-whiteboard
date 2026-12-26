import { getAssetBridge } from '@lifeboard/node-kit'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { BookFormat } from '../formats'
import { loadReaderSettings } from './settings'
import type { Highlight, ReaderApi } from './types'

const PdfReader = lazy(() => import('./PdfReader').then((m) => ({ default: m.PdfReader })))
const FoliateReader = lazy(() => import('./FoliateReader').then((m) => ({ default: m.FoliateReader })))

const NONE: readonly Highlight[] = []
const nothing = () => {}

/**
 * A book to read, with no board behind it: the pages and their controls, for a window of another
 * extension. The reader on a board (`BookReaderOverlay`) adds the bar, the quotes and the clips.
 */
export function BookPane({
	fileSrc,
	fileName,
	format,
	startAt,
	pages,
	sayPage,
	onRelocate = nothing,
	onReady = nothing,
}: {
	fileSrc: string
	fileName: string
	format: BookFormat
	/** A page of the file for a PDF, a CFI for the rest, or ''. Read when it opens. */
	startAt: string
	/** Only these pages of the file: PDFs, which have pages. */
	pages?: { from: number; to: number }
	sayPage?: (page: number) => string
	onRelocate?: (location: string, fraction: number) => void
	onReady?: (api: ReaderApi) => void
}) {
	const [file, setFile] = useState<File | 'missing' | null>(null)
	const [settings] = useState(loadReaderSettings)
	useEffect(() => {
		let gone = false
		void getAssetBridge()
			.getBlob(fileSrc)
			.then((blob) => {
				// As a File: foliate goes by the name to tell one zip from another.
				if (!gone) setFile(blob ? new File([blob], fileName, blob.type ? { type: blob.type } : undefined) : 'missing')
			})
		return () => {
			gone = true
		}
	}, [fileSrc, fileName])

	if (file === 'missing') return <p className="lb-reader__notice">This book’s file isn’t on this device, and the server couldn’t be reached for it.</p>
	if (!file) return <p className="lb-reader__notice">Opening…</p>
	const shared = { file, initialLocation: startAt, viewMode: settings.viewMode, settings, highlights: NONE, onRelocate, onSelect: nothing, onReady, onHighlightClick: nothing }
	return (
		<div className="lb-reader__body lb-reader__body--pane">
			<Suspense fallback={<p className="lb-reader__notice">Opening…</p>}>
				{format === 'pdf' ? <PdfReader {...shared} {...(pages ? { pages } : {})} {...(sayPage ? { sayPage } : {})} clipping={false} onQuote={nothing} onClipDone={nothing} /> : <FoliateReader {...shared} />}
			</Suspense>
		</div>
	)
}
