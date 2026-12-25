import { currentAccount } from '../server/accounts'
import { hasEverHadServer, pushVaultSetting, type VaultSettingKey } from '../server/serverVault'
import { readRaw, remove, write } from './vaultCache'

/**
 * Settings kept in localStorage and copied to the vault (saved queries, switched-off extensions), whose
 * change the server may not have taken yet. One that hasn't gone is marked, and the next time the vault
 * answers it is sent again rather than replaced by the vault's older copy. The mark names the vault the
 * change was made in, so it never goes into another. `vaultCache.ts` does the same for extensions' data.
 */
const KEYS = ['savedQueries', 'disabledExtensions'] as const satisfies readonly VaultSettingKey[]
type Key = (typeof KEYS)[number]

const markOf = (key: Key) => `lifeboard:unsent:${key}`
const vaultId = () => currentAccount.get()?.vault.id ?? ''

/** Which push of each setting is the latest: an older one finishing last must not clear the mark. */
const latest: Partial<Record<Key, number>> = {}

export function sendSetting(key: Key, value: unknown): void {
	// Before there is any server there is nothing to be behind of: the first one's copy wins.
	if (hasEverHadServer()) write(markOf(key), vaultId())
	const push = (latest[key] = (latest[key] ?? 0) + 1)
	void pushVaultSetting(key, value).then((taken) => {
		if (taken && latest[key] === push) remove(markOf(key))
	})
}

/** Whether this device has a change to it that this vault never took. */
export function isSettingUnsent(key: Key): boolean {
	const mark = readRaw(markOf(key))
	return mark !== null && (mark === '' || mark === vaultId())
}

/** Logging out. */
export function forgetUnsentSettings(): void {
	for (const key of KEYS) remove(markOf(key))
}
