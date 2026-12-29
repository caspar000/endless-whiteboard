import { spawn } from 'node:child_process'
import { environmentFor, findCommand } from '../findCommand.js'

export interface Ran {
	code: number | null
	out: Buffer
	/** The end of what it printed to stderr. */
	said: string
}

/** Runs a command to its end. Never through a shell: some of its arguments come from an agent. */
export function run(path: string, args: readonly string[], { input, timeout = 180_000 }: { input?: Buffer; timeout?: number } = {}): Promise<Ran> {
	return new Promise((resolve, reject) => {
		const child = spawn(path, args, { env: environmentFor(path), stdio: ['pipe', 'pipe', 'pipe'], timeout })
		const out: Buffer[] = []
		let said = ''
		child.stdout.on('data', (chunk: Buffer) => void out.push(chunk))
		child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
			said = `${said}${chunk}`.slice(-4000)
		})
		// It may stop before it has read everything.
		child.stdin.on('error', () => {})
		child.stdin.end(input)
		child.on('error', reject)
		child.on('close', (code) => resolve({ code, out: Buffer.concat(out), said }))
	})
}

export const YT_DLP = 'yt-dlp'
export const FFMPEG = 'ffmpeg'

export class Missing extends Error {}

/** The two programs this runs on, or what to tell the user when one isn't there. */
export function command(name: string): string {
	const path = findCommand(name)
	if (path) return path
	throw new Missing(`${name} isn't installed on this Mac. Tell the user to install it with Homebrew: brew install yt-dlp ffmpeg. It is noticed as soon as it is there.`)
}
