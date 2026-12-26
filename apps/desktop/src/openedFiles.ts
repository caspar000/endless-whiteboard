import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import type { OpenedFile } from '../../web/src/desktop/api.ts'

/**
 * Files given to the app by the Mac, dropped on its Dock icon or opened with it. They wait here until the
 * page takes them, since the Mac may start the app for one.
 */
export class OpenedFiles {
	private paths: string[] = []
	private readonly onWaiting: () => void
	private readonly onProblem: (message: string, detail: string) => void

	constructor(onWaiting: () => void, onProblem: (message: string, detail: string) => void) {
		this.onWaiting = onWaiting
		this.onProblem = onProblem
	}

	add(path: string): void {
		this.paths.push(path)
		this.onWaiting()
	}

	/** Reads them, and forgets them. */
	async take(): Promise<OpenedFile[]> {
		const paths = this.paths
		this.paths = []
		const files: OpenedFile[] = []
		for (const path of paths) {
			try {
				files.push({ name: basename(path), data: new Uint8Array(await readFile(path)) })
			} catch (error) {
				this.onProblem(`“${basename(path)}” couldn’t be read.`, error instanceof Error ? error.message : String(error))
			}
		}
		return files
	}
}
