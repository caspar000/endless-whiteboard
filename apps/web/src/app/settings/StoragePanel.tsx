import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { getLastBackupAt, getLastServerBackupAt, setLastServerBackupAt } from '../../boards/boardIndex'
import type { BoardMeta } from '../../boards/boardIndex'
import { backupFileName, exportBackup, importBackup } from '../../persistence/backup'
import { getImportProgress, importDetail, importShare, subscribeToImportProgress } from '../../persistence/importProgress'
import { usePlatform } from '../../platform/PlatformContext'
import type { StorageEstimate } from '../../platform/PlatformAdapter'
import { restoreMissingSettings } from '../../server/restoreSettings'
import { getDownloadProgress, subscribeToDownloadProgress } from '../../server/boardDownloads'
import { startServerBackupDownload } from '../../server/serverVault'
import { desktop } from '../../desktop/desktop'
import type { BoardsApi } from '../useBoards'

const APP_VERSION = __APP_VERSION__

export function formatBytes(bytes: number | null): string {
	if (bytes === null) return 'unknown'
	if (bytes < 1024) return `${bytes} B`
	const units = ['KB', 'MB', 'GB']
	let value = bytes / 1024
	let i = 0
	while (value >= 1024 && i < units.length - 1) {
		value /= 1024
		i++
	}
	return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`
}

function daysSince(ts: number): number {
	return Math.floor((Date.now() - ts) / 86_400_000)
}

/**
 * Storage and backup panel (§4.4 "Quota"). The nag exists because Safari can evict IndexedDB for
 * sites that aren't installed — a one-click backup plus a visible "last backup N days ago" is the
 * mitigation the plan calls for, not a nice-to-have.
 */
export function StoragePanel({
	api,
	onImported,
}: {
	api: BoardsApi
	/** Called after a successful import so the caller can show the restored boards. */
	onImported?: () => void
}) {
	const platform = usePlatform()
	const [estimate, setEstimate] = useState<StorageEstimate | null>(null)
	const [lastBackup, setLastBackup] = useState<number | null>(null)
	const [lastServerBackup, setLastServerBackup] = useState<number | null>(null)
	const [busy, setBusy] = useState<'export' | 'import' | 'server' | 'restore' | null>(null)
	const importing = useSyncExternalStore(subscribeToImportProgress, getImportProgress)
	const [message, setMessage] = useState<string | null>(null)

	const refreshStatus = useCallback(async () => {
		setEstimate(await platform.estimateStorage())
		setLastBackup(await getLastBackupAt(platform.kv))
		setLastServerBackup(await getLastServerBackupAt(platform.kv))
	}, [platform])

	useEffect(() => {
		void refreshStatus()
	}, [refreshStatus])

	const onExport = async () => {
		setBusy('export')
		setMessage(null)
		try {
			const result = await exportBackup(platform, APP_VERSION)
			await platform.saveFile(backupFileName(), result.blob)
			setMessage(
				[
					`Exported ${result.boardCount} board${result.boardCount === 1 ? '' : 's'} and ${result.assetCount} image${result.assetCount === 1 ? '' : 's'} (${formatBytes(result.blob.size)}).`,
					...result.warnings,
				].join(' ')
			)
			await refreshStatus()
		} catch (err) {
			setMessage(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
		} finally {
			setBusy(null)
		}
	}

	const onImport = async () => {
		const file = await platform.openFile(['.zip', 'application/zip'])
		if (!file) return
		setBusy('import')
		setMessage(null)
		try {
			const result = await importBackup(platform, file)
			await api.refresh()
			// Land the user on the boards they just restored: staying on this panel means the import
			// reports success while the thing it produced is nowhere in sight.
			onImported?.()
			setMessage(
				[
					`Imported ${result.boardsImported} board${result.boardsImported === 1 ? '' : 's'} as copies.`,
					...result.warnings,
				].join(' ')
			)
			await refreshStatus()
		} catch (err) {
			setMessage(`Import failed: ${err instanceof Error ? err.message : String(err)}`)
		} finally {
			setBusy(null)
		}
	}

	const onServerExport = async () => {
		setBusy('server')
		setMessage(null)
		try {
			await startServerBackupDownload()
			// Counted when it starts: the browser runs the download from here, and doesn't say when it ends.
			await setLastServerBackupAt(platform.kv)
			setMessage(
				'The backup is downloading: your browser’s downloads show how far it has got. It holds every board in your vault with its pictures and files, and your trees, lists, journal and practice, so it can take a few minutes, and you can carry on meanwhile.'
			)
			await refreshStatus()
		} catch (err) {
			setMessage(`Server backup failed: ${err instanceof Error ? err.message : String(err)}`)
		} finally {
			setBusy(null)
		}
	}

	const onRestore = async () => {
		const file = await platform.openFile(['.zip', 'application/zip'])
		if (!file) return
		setBusy('restore')
		setMessage(null)
		try {
			const count = await restoreMissingSettings(file)
			await api.refresh()
			setMessage(count ? `Put back ${count.toLocaleString()} missing ${count === 1 ? 'record' : 'records'}. Nothing you have now was changed.` : 'Nothing was missing: everything in this backup is still here.')
		} catch (err) {
			setMessage(`Restore failed: ${err instanceof Error ? err.message : String(err)}`)
		} finally {
			setBusy(null)
		}
	}

	const { localBoards } = api
	const serverBoards = api.boards.filter((board) => board.vault === 'server')
	const staleBackup = lastBackup === null || daysSince(lastBackup) >= 7
	const staleServerBackup = lastServerBackup === null || daysSince(lastServerBackup) >= 7

	return (
		<section className="lb-settings">
			<h2>Storage &amp; backup</h2>

			<dl className="lb-settings__stats">
				<div>
					<dt>Used</dt>
					<dd>
						{formatBytes(estimate?.usage ?? null)}
						{estimate?.quota ? ` of ${formatBytes(estimate.quota)}` : ''}
					</dd>
				</div>
				<div>
					<dt>Durable storage</dt>
					<dd>{estimate?.persisted ? 'granted' : 'not granted'}</dd>
				</div>
				{!(api.hasServer && localBoards.length === 0) && (
					<div>
						<dt>Last backup</dt>
						<dd>
							{lastBackup === null
								? 'never'
								: daysSince(lastBackup) === 0
									? 'today'
									: `${daysSince(lastBackup)} days ago`}
						</dd>
					</div>
				)}
			</dl>

			{!estimate?.persisted && (
				<p className="lb-settings__warn">
					The browser has not granted durable storage, so it may evict this data to reclaim space.
					Keep a recent backup — and installing the app makes storage durable on iOS.
				</p>
			)}

			{staleBackup && localBoards.length > 0 && (
				<p className="lb-settings__warn">
					{lastBackup === null
						? 'You have never exported a backup.'
						: `Your last backup was ${daysSince(lastBackup)} days ago.`}
				</p>
			)}

			<div className="lb-settings__actions">
				{!(api.hasServer && localBoards.length === 0) && (
					<button className="lb-btn" onClick={onExport} disabled={busy !== null}>
						{busy === 'export'
							? 'Exporting…'
							: api.hasServer
								? 'Export boards not uploaded yet (.zip)'
								: 'Export backup (.zip)'}
					</button>
				)}
				<button className="lb-btn" onClick={onImport} disabled={busy !== null}>
					{busy === 'import' ? 'Importing…' : 'Import backup'}
				</button>
			</div>
			{importing && (
				<div className="lb-settings__progress" role="status" aria-live="polite">
					<p>
						Importing · {importDetail(importing)}. It carries on if you leave this page; the sidebar keeps
						count.
					</p>
					<div className="lb-progress" aria-hidden="true">
						<div className="lb-progress__bar" style={{ width: `${Math.round(importShare(importing) * 100)}%` }} />
					</div>
				</div>
			)}

			{desktop && <KeptBoards boards={serverBoards} />}

			{api.hasServer && (
				<>
					<h3>Server vault</h3>
					<p>
						The server keeps the only copy of its boards, and of your skill trees, syllabi, journal and
						practice. Download a backup now and then, and keep it somewhere that isn’t the server.
						Importing it adds its boards as copies. Restore puts back trees, lists and practice that
						have gone missing, and changes nothing you still have.
					</p>
					<dl className="lb-settings__stats">
						<div>
							<dt>Last server backup</dt>
							<dd>
								{lastServerBackup === null
									? 'never'
									: daysSince(lastServerBackup) === 0
										? 'today'
										: `${daysSince(lastServerBackup)} days ago`}
							</dd>
						</div>
					</dl>
					{staleServerBackup && serverBoards.length > 0 && (
						<p className="lb-settings__warn">
							{lastServerBackup === null
								? 'You have never downloaded a backup of the server’s boards.'
								: `Your last server backup was ${daysSince(lastServerBackup)} days ago.`}
						</p>
					)}
					<div className="lb-settings__actions">
						<button className="lb-btn" onClick={onServerExport} disabled={busy !== null}>
							{busy === 'server' ? 'Downloading…' : 'Download server backup (.zip)'}
						</button>
						<button className="lb-btn" onClick={onRestore} disabled={busy !== null}>
							{busy === 'restore' ? 'Restoring…' : 'Restore trees, lists and practice'}
						</button>
					</div>
				</>
			)}

			{message && <p className="lb-settings__message">{message}</p>}
		</section>
	)
}

/** The desktop app's own copy of every board (server/boardDownloads.ts), and how far it has got. */
function KeptBoards({ boards }: { boards: readonly BoardMeta[] }) {
	const progress = useSyncExternalStore(subscribeToDownloadProgress, getDownloadProgress)
	if (!progress.kept) return null
	const { running, failed } = progress
	const total = boards.length
	// One still waiting to upload is only here.
	const kept = boards.filter(({ id, waiting }) => waiting || progress.kept?.has(id)).length
	const complete = kept === total
	return (
		<>
			<h3>Boards on this Mac</h3>
			<p role="status">
				{complete
					? 'Every board is on this Mac with its files, and opens without the internet.'
					: `${kept} of ${total} boards are on this Mac with their files, and open without the internet.`}
				{!complete && running && ' The rest are downloading.'}
				{!running && failed && ' Something didn’t download. The app tries again every few minutes.'}
			</p>
			{!complete && (
				<div className="lb-progress" aria-hidden="true">
					<div className="lb-progress__bar" style={{ width: `${Math.round((kept / total) * 100)}%` }} />
				</div>
			)}
		</>
	)
}
