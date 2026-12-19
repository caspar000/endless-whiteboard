import { dailyMonths, dailyPages, dailySetup, dailyWeeks, journalErrands, journalLayouts, journalQuests, journalSheets } from '@lifeboard/journal'
import { vaultCache, type VaultStore } from './vaultCache'

/** The journal's records, kept as the feeds are (`vaultCache.ts`): the only copy there is, the vault's. */
const VAULT = vaultCache('daily', [
	{ key: 'dailySetup', cacheKey: 'lifeboard:dailySetup', get: dailySetup.get, replace: dailySetup.replace, listen: dailySetup.setPersistence },
	{ key: 'journalLayouts', cacheKey: 'lifeboard:journalLayouts', get: journalLayouts.get, replace: journalLayouts.replace, listen: journalLayouts.setPersistence },
	{ key: 'dailyPages', cacheKey: 'lifeboard:dailyPages', get: dailyPages.get, replace: dailyPages.replace, listen: dailyPages.setPersistence },
	{ key: 'dailyWeeks', cacheKey: 'lifeboard:dailyWeeks', get: dailyWeeks.get, replace: dailyWeeks.replace, listen: dailyWeeks.setPersistence },
	{ key: 'dailyMonths', cacheKey: 'lifeboard:dailyMonths', get: dailyMonths.get, replace: dailyMonths.replace, listen: dailyMonths.setPersistence },
	{ key: 'journalSheets', cacheKey: 'lifeboard:journalSheets', get: journalSheets.get, replace: journalSheets.replace, listen: journalSheets.setPersistence },
	{ key: 'journalQuests', cacheKey: 'lifeboard:journalQuests', get: journalQuests.get, replace: journalQuests.replace, listen: journalQuests.setPersistence },
	{ key: 'journalErrands', cacheKey: 'lifeboard:journalErrands', get: journalErrands.get, replace: journalErrands.replace, listen: journalErrands.setPersistence },
] as VaultStore[])

export const loadJournal = VAULT.load
/** On logging out, and when another vault answers than the one the cache is of. */
export const forgetJournal = VAULT.forget
export const applyRemoteJournal = VAULT.applyRemote
