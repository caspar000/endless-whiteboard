import { getDisabledExtensionIds, setDisabledExtensionIds } from '@lifeboard/node-kit'
import { persistDisabledExtensions } from '../extensions'
import { currentAccount } from '../server/accounts'
import { getVaultSettings } from '../server/serverVault'
import { replaceSavedQueries, savedQueries } from './savedQueries'
import { applyRemoteCardLayouts } from './cardLayouts'
import { applyRemoteSkillIndex } from './skillIndex'
import { applyRemoteFeeds } from './feeds'
import { applyRemoteCollections } from './collections'
import { applyRemoteJournal } from './journal'
import { applyRemoteExtensionStores, storesReadMark } from './extensionStores'
import { isSettingUnsent, sendSetting } from './unsentSetting'

/**
 * Saved queries, saved card layouts, the syllabus index, feeds, rankings, backlogs, the journal and switched-off extensions follow the vault, not the device:
 * they are part of how you work with your boards, so a new phone should not start from scratch.
 *
 * localStorage stays the cache, which is what lets the first render be right without waiting for the
 * network. Once the server answers, its copy wins, unless this device has a change it never took. A
 * setting it has never seen is seeded from this device, so the first device to connect brings what it had.
 */
export async function syncVaultSettings(): Promise<void> {
	const mark = storesReadMark()
	const remote = await getVaultSettings()

	if (remote.disabledExtensions === undefined || isSettingUnsent('disabledExtensions')) {
		sendSetting('disabledExtensions', getDisabledExtensionIds())
	} else if (Array.isArray(remote.disabledExtensions)) {
		const next = remote.disabledExtensions.filter((id): id is string => typeof id === 'string')
		// This runs on every window focus; an unchanged set must not re-render every toolbar.
		if ([...next].sort().join() !== getDisabledExtensionIds().sort().join()) {
			setDisabledExtensionIds(next)
			persistDisabledExtensions({ push: false })
		}
	}

	if (remote.savedQueries === undefined || isSettingUnsent('savedQueries')) sendSetting('savedQueries', savedQueries())
	else replaceSavedQueries(remote.savedQueries)

	applyRemoteCardLayouts(remote.cardLayouts)
	applyRemoteSkillIndex(remote)
	applyRemoteFeeds(remote, currentAccount.get()?.vault.id ?? null)
	applyRemoteCollections(remote, currentAccount.get()?.vault.id ?? null)
	applyRemoteJournal(remote, currentAccount.get()?.vault.id ?? null)
	await applyRemoteExtensionStores(remote, currentAccount.get()?.vault.id ?? null, mark)
}
