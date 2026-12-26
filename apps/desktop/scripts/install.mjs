/**
 * Builds Lifeboard.app and installs it, in place of the one there: `pnpm desktop:install`.
 *
 *   --to <folder>   somewhere other than /Applications
 *   --zip <file>    only packs the app into that file, for a release on GitHub
 *
 * The old app is asked to quit, as with ⌘Q, and the new one opens if the old one was running.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'

const BUNDLE_ID = 'net.darkroomlab.lifeboard'
/**
 * What Lifeboard is offered for under Open With, and takes on its Dock icon: what a board does something
 * with. `Alternate` keeps it from becoming the app that opens them.
 */
const documentTypes = [
	['Picture', ['jpg', 'jpeg', 'png', 'gif', 'svg']],
	['Video', ['mp4', 'mov']],
	['Book', ['pdf', 'epub', 'mobi', 'azw3', 'azw', 'fb2', 'fbz', 'cbz', 'cbr']],
	['Syllabus', ['yaml', 'yml']],
].map(([name, extensions]) => ({
	CFBundleTypeName: name,
	CFBundleTypeExtensions: extensions,
	CFBundleTypeRole: 'Viewer',
	LSHandlerRank: 'Alternate',
}))

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const folder = option('--to') ?? '/Applications'
const zip = option('--zip')
const { version, devDependencies } = JSON.parse(readFileSync(here('../package.json'), 'utf8'))

const work = mkdtempSync(join(tmpdir(), 'lifeboard-app-'))
try {
	// Only what runs. The bundles have every dependency in them, so there is no node_modules.
	const source = join(work, 'source')
	cpSync(here('../dist'), join(source, 'dist'), { recursive: true, filter: (path) => !path.endsWith('.map') })
	writeFileSync(join(source, 'package.json'), JSON.stringify({ name: 'lifeboard', productName: 'Lifeboard', version, type: 'module', main: 'dist/main.js' }))

	const [built] = await packager({
		dir: source,
		out: join(work, 'out'),
		name: 'Lifeboard',
		platform: 'darwin',
		electronVersion: devDependencies.electron,
		appBundleId: BUNDLE_ID,
		appCategoryType: 'public.app-category.productivity',
		appVersion: version,
		icon: here('../icon.icns'),
		darwinDarkModeSupport: true,
		extendInfo: { CFBundleDocumentTypes: documentTypes },
		asar: true,
		prune: false,
		quiet: true,
	})
	const app = join(built, 'Lifeboard.app')

	// A certificate keeps the app the same app to macOS from one build to the next, so permissions stay
	// granted. Without one it is signed for this Mac alone, which is enough to run it here.
	const identity = /"((?:Developer ID Application|Apple Development): [^"]+)"/.exec(run('security', ['find-identity', '-v', '-p', 'codesigning']))?.[1]
	run('codesign', ['--force', '--deep', '--timestamp=none', '--sign', identity ?? '-', app])
	run('codesign', ['--verify', '--deep', '--strict', app])

	if (zip) {
		run('ditto', ['-c', '-k', '--keepParent', app, resolve(zip)])
		console.log(`Lifeboard ${version} is packed in ${resolve(zip)}.`)
	} else install(app, identity)
} finally {
	rmSync(work, { recursive: true, force: true })
}

function install(app, identity) {
	// Copied next to the old one first, so there is never half an app in its place.
	const installed = join(folder, 'Lifeboard.app')
	const incoming = join(folder, '.Lifeboard.app.new')
	rmSync(incoming, { recursive: true, force: true })
	run('ditto', [app, incoming])
	const wasRunning = existsSync(installed) && quit(installed)
	rmSync(installed, { recursive: true, force: true })
	renameSync(incoming, installed)
	console.log(`Lifeboard ${version} is in ${installed}, signed ${identity ? 'with your certificate' : 'for this Mac only'}.`)
	if (wasRunning) run('open', [installed])
}

/** Quits the app at that path if it is running. Returns whether it was. */
function quit(path) {
	const running = () => {
		try {
			return run('pgrep', ['-f', `^${path}/Contents/MacOS/Lifeboard`]) !== ''
		} catch {
			return false
		}
	}
	if (!running()) return false
	run('osascript', ['-e', `tell application id "${BUNDLE_ID}" to quit`])
	for (let waited = 0; running(); waited++) {
		if (waited > 40) throw new Error('Lifeboard is still open. Quit it and run this again.')
		run('sleep', ['0.25'])
	}
	return true
}
