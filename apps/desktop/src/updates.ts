import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createWriteStream, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { UpdateState } from '../../web/src/desktop/api.ts'
import { isOlder } from '../../web/src/desktop/version.ts'

const run = promisify(execFile)

/** The newest release `.github/workflows/desktop.yml` made. */
const LATEST = 'https://api.github.com/repos/caspar000/endless-whiteboard/releases/latest'
const TAG = 'desktop-v'
const ZIP = 'Lifeboard-mac.zip'

const FIRST_CHECK_MS = 10_000
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

export interface Release {
	version: string
	url: string
	size: number
	/** What GitHub worked out when the file was uploaded. */
	sha256: string
}

/** The release in GitHub's answer, or `null` when it isn't one of the Mac app's. */
export function parseRelease(raw: unknown): Release | null {
	const { tag_name: tag, assets } = (raw ?? {}) as { tag_name?: unknown; assets?: unknown }
	if (typeof tag !== 'string' || !tag.startsWith(TAG) || !Array.isArray(assets)) return null
	const zip = (assets as (Record<string, unknown> | null)[]).find((asset) => asset?.name === ZIP)
	const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(zip?.digest))?.[1]
	if (!zip || !sha256 || typeof zip.browser_download_url !== 'string' || typeof zip.size !== 'number') return null
	return { version: tag.slice(TAG.length), url: zip.browser_download_url, size: zip.size, sha256 }
}

/**
 * Waits for the app to quit, puts the new one in its place and opens it. The old one is moved aside and
 * comes back if the new one can't take its place. Its arguments are the process to wait for, the app, the
 * new app and the app moved aside, and then what else to give `open`.
 */
const SWAP = `
pid=$1 app=$2 new=$3 old=$4
shift 4
for _ in $(seq 240); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
kill -0 "$pid" 2>/dev/null && exit 1
rm -rf "$old"
mv "$app" "$old" && { mv "$new" "$app" || mv "$old" "$app"; }
open "$@" "$app"
rm -rf "$old" "$new"
`

export interface UpdatesOptions {
	version: string
	/** The installed `Lifeboard.app`, or `null` for a copy run from the repo, which has nothing to replace. */
	bundle: string | null
	bundleId: string
	onState: (state: UpdateState) => void
	/** Quits the app. `swap` runs on the way out. */
	quit: () => void
	/** Where to ask for the newest release, in place of GitHub. */
	latest?: string | undefined
	/** What the reopened app is given of this one's environment, as `NAME=value`. */
	environment?: readonly string[]
}

/**
 * Finds, downloads and installs a newer Lifeboard. Electron's own updater takes only apps signed with a
 * certificate from Apple, and ours has none. So this checks that the file is the one GitHub has, and that
 * what is in it is whole, is Lifeboard and is the version it said.
 */
export class Updates {
	state: UpdateState
	private release: Release | null = null
	private restarting = false
	private readonly options: UpdatesOptions

	constructor(options: UpdatesOptions) {
		this.options = options
		this.state = { state: options.bundle ? 'none' : 'off' }
	}

	/** Next to the app, so that moving it into place is one step on the same disk. */
	private beside(suffix: string): string {
		const bundle = this.options.bundle!
		return join(dirname(bundle), `.${basename(bundle)}.${suffix}`)
	}

	private set(state: UpdateState): void {
		this.state = state
		this.options.onState(state)
	}

	/** Looks now and then for as long as the app is open. */
	start(): void {
		if (!this.options.bundle) return
		// One that was downloaded and never restarted into.
		rmSync(this.beside('update'), { recursive: true, force: true })
		setTimeout(() => void this.check(), FIRST_CHECK_MS).unref()
		setInterval(() => void this.check(), CHECK_EVERY_MS).unref()
	}

	/** Resolves with what is wrong when it can't tell. */
	async check(): Promise<string | null> {
		if (!['none', 'available', 'failed'].includes(this.state.state)) return null
		try {
			const response = await fetch(this.options.latest ?? LATEST, {
				headers: { accept: 'application/vnd.github+json' },
				signal: AbortSignal.timeout(20_000),
			})
			if (!response.ok) return `GitHub answered with an error (${response.status}). Try again later.`
			const release = parseRelease(await response.json())
			if (!release) return 'The newest release has no Mac app in it.'
			// A download may have started in the meantime.
			if (this.state.state === 'downloading' || this.state.state === 'ready') return null
			this.release = release
			this.set(isOlder(this.options.version, release.version) ? { state: 'available', version: release.version } : { state: 'none' })
			return null
		} catch {
			return 'GitHub can’t be reached. Check your internet connection.'
		}
	}

	async download(): Promise<void> {
		const { release } = this
		if (!release || (this.state.state !== 'available' && this.state.state !== 'failed')) return
		const { version } = release
		this.set({ state: 'downloading', version, share: 0 })
		const work = mkdtempSync(join(tmpdir(), 'lifeboard-update-'))
		try {
			await this.prepare(release, work)
			this.set({ state: 'ready', version })
		} catch (error) {
			rmSync(this.beside('update'), { recursive: true, force: true })
			this.set({ state: 'failed', version, reason: error instanceof UpdateError ? error.message : 'The download didn’t finish.' })
		} finally {
			rmSync(work, { recursive: true, force: true })
		}
	}

	private async prepare(release: Release, work: string): Promise<void> {
		const { bundle, bundleId } = this.options
		try {
			accessSync(dirname(bundle!), constants.W_OK)
			accessSync(bundle!, constants.W_OK)
		} catch {
			// Also a copy opened from Downloads, which macOS runs from a place nothing can write to.
			throw new UpdateError('Lifeboard can’t change the folder it is in. Move it to Applications and open it from there.')
		}

		const zip = join(work, ZIP)
		await this.fetchZip(release, zip)
		await run('ditto', ['-x', '-k', zip, work])
		const app = join(work, 'Lifeboard.app')
		const info = async (key: string) =>
			(await run('plutil', ['-extract', key, 'raw', '-o', '-', join(app, 'Contents/Info.plist')])).stdout.trim()
		try {
			await run('codesign', ['--verify', '--deep', '--strict', app])
			if ((await info('CFBundleIdentifier')) !== bundleId || (await info('CFBundleShortVersionString')) !== release.version) throw new Error()
		} catch {
			throw new UpdateError('What was downloaded isn’t the app it should be, so it wasn’t installed.')
		}
		const staged = this.beside('update')
		rmSync(staged, { recursive: true, force: true })
		await run('ditto', [app, staged])
	}

	private async fetchZip({ url, size, sha256, version }: Release, to: string): Promise<void> {
		// Given up when nothing arrives for a while, however long the whole of it takes.
		const stalled = new AbortController()
		let timer = setTimeout(() => stalled.abort(), 60_000)
		try {
			const response = await fetch(url, { signal: stalled.signal })
			if (!response.ok || !response.body) throw new UpdateError(`GitHub answered with an error (${response.status}).`)
			const hash = createHash('sha256')
			let got = 0
			let shown = 0
			const count = async function* (this: Updates, chunks: AsyncIterable<Uint8Array>) {
				for await (const chunk of chunks) {
					clearTimeout(timer)
					timer = setTimeout(() => stalled.abort(), 60_000)
					hash.update(chunk)
					got += chunk.byteLength
					const share = Math.min(1, Math.floor((got / size) * 100) / 100)
					if (share > shown) this.set({ state: 'downloading', version, share: (shown = share) })
					yield chunk
				}
			}.bind(this)
			await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), count, createWriteStream(to))
			if (hash.digest('hex') !== sha256) throw new UpdateError('The download was damaged on the way.')
		} finally {
			clearTimeout(timer)
		}
	}

	restart(): void {
		if (this.state.state !== 'ready') return
		this.restarting = true
		this.options.quit()
	}

	/** Called as the app quits. What puts the new one in place outlives it. */
	swap(): void {
		if (!this.restarting) return
		const environment = (this.options.environment ?? []).flatMap((pair) => ['--env', pair])
		spawn('/bin/sh', ['-c', SWAP, 'sh', String(process.pid), this.options.bundle!, this.beside('update'), this.beside('old'), ...environment], {
			detached: true,
			stdio: 'ignore',
		}).unref()
	}
}

/** One whose message is for the user. */
class UpdateError extends Error {}
