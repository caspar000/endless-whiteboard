/**
 * Vite's `?url` import, declared by hand so this package typechecks without depending on
 * `vite/client` types. The app's Vite build resolves it to the emitted worker asset's URL.
 */
declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
	const url: string
	export default url
}

/** pdf.js's wasm image decoders, emitted by Vite the same way. See `pdfjs.ts`. */
declare module 'pdfjs-dist/wasm/openjpeg.wasm?url' {
	const url: string
	export default url
}
declare module 'pdfjs-dist/wasm/jbig2.wasm?url' {
	const url: string
	export default url
}
