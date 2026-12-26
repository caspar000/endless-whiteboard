import type { Editor } from '@lifeboard/canvas'
import { useEffect, useRef } from 'react'
import { desktop } from './desktop'

/** The canvas goes by type for pictures and videos. Books and syllabi go by name. */
const TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	svg: 'image/svg+xml',
	mp4: 'video/mp4',
	mov: 'video/quicktime',
}

const typeOf = (name: string) => TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? ''

/** Files dropped on the Dock together arrive one by one, a moment apart. */
const GATHER_MS = 200
/** How long a board may take to open before the files are given up. */
const OPEN_MS = 20_000

/**
 * Adds the files opened with the desktop app to the board in front, as if dropped in the middle of it.
 * With no board in front they go on a new one.
 */
export function useOpenedFiles(options: {
	/** The board list has loaded, so a board can be made. */
	ready: boolean
	onBoard: boolean
	editor: () => Editor | null
	newBoard: () => Promise<void>
}): void {
	const now = useRef(options)
	now.current = options
	const { ready } = options

	useEffect(() => {
		const files = desktop?.files
		if (!files || !ready) return
		let timer: ReturnType<typeof setTimeout> | undefined
		let adding: Promise<void> = Promise.resolve()
		const add = async () => {
			const opened = await files.take()
			if (!opened.length) return
			if (!now.current.onBoard) await now.current.newBoard()
			const deadline = Date.now() + OPEN_MS
			let editor = now.current.editor()
			while (!editor && Date.now() < deadline) {
				await new Promise((resolve) => setTimeout(resolve, 100))
				editor = now.current.editor()
			}
			if (!editor) throw new Error('No board opened to put the files on.')
			await editor.putExternalContent({
				type: 'files',
				files: opened.map(({ name, data }) => new File([data], name, { type: typeOf(name) })),
				point: editor.getViewportPageBounds().center,
				ignoreParent: false,
			})
		}
		const soon = () => {
			clearTimeout(timer)
			timer = setTimeout(() => {
				adding = adding.then(add).catch((error: unknown) => console.error('Lifeboard: could not add the files.', error))
			}, GATHER_MS)
		}
		// The app may have been started by opening one.
		soon()
		const stop = files.onWaiting(soon)
		return () => {
			clearTimeout(timer)
			stop()
		}
	}, [ready])
}
