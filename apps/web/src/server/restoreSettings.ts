import { unzip } from 'fflate'
import { getVaultSettings, patchVaultSetting, pushVaultSetting, type VaultSettingKey } from './serverVault'

/** What a server backup holds beside its boards (`apps/server/src/exportZip.ts`). */
const SETTINGS_PATH = 'settings.json'

const isRecords = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/**
 * What a backup has that the vault lacks. Nothing the vault holds is replaced: a store it has is only
 * given the records it is missing, and a setting that isn't kept by id is only filled when it is absent.
 */
export function missingFrom(
	backup: Readonly<Record<string, unknown>>,
	vault: Readonly<Record<string, unknown>>
): { whole: Record<string, unknown>; records: Record<string, Record<string, unknown>> } {
	const whole: Record<string, unknown> = {}
	const records: Record<string, Record<string, unknown>> = {}
	for (const [key, value] of Object.entries(backup)) {
		if (value === null) continue
		const has = vault[key]
		if (has === undefined || has === null) whole[key] = value
		else if (isRecords(value) && isRecords(has)) {
			const lost = Object.entries(value).filter(([id, record]) => isRecords(record) && !Object.hasOwn(has, id))
			if (lost.length) records[key] = Object.fromEntries(lost)
		}
	}
	return { whole, records }
}

/** Reads one file out of a zip, without unpacking its boards and pictures. */
function readFromZip(data: Uint8Array, name: string): Promise<Uint8Array | undefined> {
	return new Promise((resolve, reject) => {
		unzip(data, { filter: (file) => file.name === name }, (error, files) => (error ? reject(error) : resolve(files[name])))
	})
}

/**
 * Puts back the skill trees, syllabi, journal, practice and other records a server backup has and the
 * vault doesn't. Resolves how many records and settings went back.
 */
export async function restoreMissingSettings(backup: Blob): Promise<number> {
	const bytes = await readFromZip(new Uint8Array(await backup.arrayBuffer()), SETTINGS_PATH)
	if (!bytes) throw new Error('This backup holds boards only. Download a new one from the server to get trees, lists and practice too.')
	const { whole, records } = missingFrom(JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>, await getVaultSettings())
	let count = 0
	for (const [key, value] of Object.entries(whole)) {
		if (await pushVaultSetting(key as VaultSettingKey, value)) count += isRecords(value) ? Object.keys(value).length : 1
	}
	for (const [key, set] of Object.entries(records)) {
		if (await patchVaultSetting(key as VaultSettingKey, { set, delete: [] })) count += Object.keys(set).length
	}
	return count
}
