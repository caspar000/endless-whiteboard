import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyBaseLogger } from 'fastify'
import type { Vault } from './vault.ts'

/** How many days' copies are kept. */
const KEEP = 14
const HOUR_MS = 60 * 60 * 1000
const COPY = /^vault-\d{4}-\d{2}-\d{2}\.sqlite$/

/**
 * A copy of the vault's database for each day: the board list, the accounts and everything kept outside
 * boards (skill trees, syllabi, the journal, practice), so a mistake can be undone from yesterday's. The
 * boards' own content isn't in it, nor their files, and it is on the same disk: it doesn't stand in for a
 * downloaded backup. Returns the file it made, or null when the day has one.
 */
export function copyVault(vault: Vault, dir: string, now = new Date()): string | null {
	mkdirSync(dir, { recursive: true })
	const path = join(dir, `vault-${now.toISOString().slice(0, 10)}.sqlite`)
	if (existsSync(path)) return null
	// Written beside it and renamed, so a copy cut short by a restart is never taken for a whole one.
	const partial = `${path}.partial`
	rmSync(partial, { force: true })
	vault.copyTo(partial)
	renameSync(partial, path)
	const copies = readdirSync(dir).filter((name) => COPY.test(name)).sort()
	for (const old of copies.slice(0, -KEEP)) rmSync(join(dir, old))
	return path
}

/** Copies at startup and looks again every hour, so a server restarted daily still makes one a day. */
export function scheduleDailyCopy(vault: Vault, dir: string, log: FastifyBaseLogger): () => void {
	const run = () => {
		try {
			const made = copyVault(vault, dir)
			if (made) log.info(`Copied the vault's database to ${made}.`)
		} catch (error) {
			log.error(error, 'Could not copy the vault’s database.')
		}
	}
	const first = setTimeout(run, 10_000).unref()
	const hourly = setInterval(run, HOUR_MS).unref()
	return () => {
		clearTimeout(first)
		clearInterval(hourly)
	}
}
