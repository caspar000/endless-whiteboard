import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { copyVault } from './dailyCopy.ts'
import { Vault } from './vault.ts'

describe('the daily copy', () => {
	it('is a whole database, made once a day, and the oldest go', () => {
		const dir = mkdtempSync(join(tmpdir(), 'lb-copy-'))
		const vault = new Vault(join(dir, 'vault.sqlite'))
		vault.setSetting('default', 'ext.practice.log', { a: { id: 'a' } })
		const copies = join(dir, 'copies')
		const day = (n: number) => new Date(Date.UTC(2027, 0, n, 12))

		const first = copyVault(vault, copies, day(1))!
		expect(copyVault(vault, copies, day(1))).toBeNull()
		const copy = new Vault(first)
		expect(copy.setting('default', 'ext.practice.log')).toEqual({ a: { id: 'a' } })
		copy.close()

		for (let n = 2; n <= 16; n++) copyVault(vault, copies, day(n))
		const kept = readdirSync(copies).filter((name) => name.endsWith('.sqlite')).sort()
		expect(kept).toHaveLength(14)
		expect(kept[0]).toBe('vault-2027-01-03.sqlite')
		vault.close()
	})
})
