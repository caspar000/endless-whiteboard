/// <reference path="./pdf-worker.d.ts" />
import type * as PdfjsModule from 'pdfjs-dist'

export type Pdfjs = typeof PdfjsModule

let pdfjsPromise: Promise<Pdfjs> | null = null

/**
 * pdf.js, loaded once and lazily — it is by far the heaviest thing this extension touches, and most
 * sessions never open a PDF. Both the library and its worker URL are dynamic imports, so neither
 * lands in the app's entry chunk; Vite emits the worker as its own asset via the `?url` import.
 */
export function loadPdfjs(): Promise<Pdfjs> {
	pdfjsPromise ??= Promise.all([
		import('pdfjs-dist'),
		import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
	]).then(([pdfjs, worker]) => {
		// An `.mjs` workerSrc makes pdf.js spawn the worker as a module worker on its own.
		pdfjs.GlobalWorkerOptions.workerSrc = worker.default
		return pdfjs
	})
	return pdfjsPromise
}

/**
 * The wasm image decoders, by the file name pdf.js asks for. Scanned books store their pages as
 * JPEG 2000 or JBIG2, and pdf.js 6 decodes both only with these: without them every such page is
 * drawn as plain white, on the card and in the reader alike.
 */
const WASM: Record<string, () => Promise<{ default: string }>> = {
	'openjpeg.wasm': () => import('pdfjs-dist/wasm/openjpeg.wasm?url'),
	'jbig2.wasm': () => import('pdfjs-dist/wasm/jbig2.wasm?url'),
}

/**
 * Hands pdf.js the decoders when it asks for them.
 *
 * pdf.js would rather fetch them itself, from a `wasmUrl` folder holding each file under its own
 * name, but Vite renames every file it emits, so there is no such folder. With `useWorkerFetch` off
 * the worker asks this instead, by file name. The ICC colour module is left out: pdf.js only loads
 * it through `wasmUrl`, and without it colour-profiled images fall back to plain RGB.
 */
class BundledBinaryData {
	async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
		const load = kind === 'wasmUrl' ? WASM[filename] : undefined
		if (!load) throw new Error(`pdf.js asked for ${kind} ${filename}, which is not bundled`)
		const response = await fetch((await load()).default)
		if (!response.ok) throw new Error(`Could not load ${filename}: ${response.status}`)
		return new Uint8Array(await response.arrayBuffer())
	}
}

/** Opens a PDF. Every document goes through here, so every one can decode scanned pages. */
export async function openPdf(data: ArrayBuffer): Promise<ReturnType<Pdfjs['getDocument']>> {
	const pdfjs = await loadPdfjs()
	return pdfjs.getDocument({ data, useWorkerFetch: false, BinaryDataFactory: BundledBinaryData })
}
