import { execFile } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'

/**
 * Where agents' command lines get installed. A Mac app is not started by a shell, so its `PATH` has only
 * the system's own folders and none of these.
 */
const FOLDERS = [
	join(homedir(), '.local', 'bin'),
	'/opt/homebrew/bin',
	'/usr/local/bin',
	join(homedir(), '.claude', 'local'),
	join(homedir(), '.opencode', 'bin'),
	join(homedir(), '.bun', 'bin'),
	join(homedir(), '.npm-global', 'bin'),
]

function runnable(path: string): boolean {
	try {
		accessSync(path, constants.X_OK)
		return true
	} catch {
		return false
	}
}

/** `name` in this process's `PATH` or the usual folders. Cheap enough to ask again and again. */
export function findCommand(name: string, path = process.env.PATH ?? ''): string | null {
	const folders = [...path.split(delimiter).filter(Boolean), ...FOLDERS]
	return folders.map((folder) => join(folder, name)).find(runnable) ?? null
}

const MARK = '__lifeboard__'

/**
 * `name` as the user's own login shell finds it, for an install only their shell setup knows about (nvm,
 * a custom prefix). Starting an interactive shell can take a second, so this is the second thing to try.
 */
export function findInShell(name: string): Promise<string | null> {
	const shell = process.env.SHELL || '/bin/zsh'
	return new Promise((resolve) => {
		// The mark tells the answer from whatever the shell's own setup prints.
		const script = `printf '\\n${MARK}%s\\n' "$(command -v ${name})"`
		const child = execFile(shell, ['-ilc', script], { timeout: 5_000 }, (_error, stdout) => {
			const line = stdout.split('\n').find((candidate) => candidate.startsWith(MARK))
			const path = line?.slice(MARK.length).trim() ?? ''
			resolve(path.startsWith('/') && runnable(path) ? path : null)
		})
		child.stdin?.end()
	})
}

/**
 * The environment to run a found command in. Its own folder goes on the `PATH`: one installed through npm
 * is a script that needs the `node` beside it.
 */
export function environmentFor(command: string | null): NodeJS.ProcessEnv {
	const folders = [...(command ? [dirname(command)] : []), ...(process.env.PATH ?? '').split(delimiter), ...FOLDERS]
	return { ...process.env, PATH: [...new Set(folders.filter(Boolean))].join(delimiter) }
}
