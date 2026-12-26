import { useState } from 'react'
import { desktop } from '../../desktop/desktop'
import { useDesktopUpdate } from '../../desktop/updates'

/** Whether there is a newer desktop app, and the button for it. */
export function DesktopUpdate() {
	const updates = desktop?.updates
	const update = useDesktopUpdate()
	const [answer, setAnswer] = useState<string | null>(null)
	const [checking, setChecking] = useState(false)
	if (!updates || update.state === 'off') return null

	const check = async () => {
		setChecking(true)
		setAnswer((await updates.check()) ?? 'This is the newest version.')
		setChecking(false)
	}

	return (
		<div className="lb-appearance__row">
			<div className="lb-appearance__label">Updates</div>
			<div className="lb-desktop-shortcut">
				{update.state === 'none' ? (
					<button type="button" className="lb-btn lb-btn--ghost" disabled={checking} onClick={() => void check()}>
						{checking ? 'Checking…' : 'Check for updates'}
					</button>
				) : update.state === 'downloading' ? (
					<span>
						Downloading {update.version}: {Math.round(update.share * 100)}%
					</span>
				) : update.state === 'ready' ? (
					<button type="button" className="lb-btn lb-btn--primary" onClick={() => updates.restart()}>
						Restart to update to {update.version}
					</button>
				) : (
					<button type="button" className="lb-btn lb-btn--primary" onClick={() => updates.download()}>
						{update.state === 'failed' ? 'Try again' : `Update to ${update.version}`}
					</button>
				)}
			</div>
			<p className="lb-appearance__hint" role="status">
				{update.state === 'failed'
					? update.reason
					: update.state === 'none'
						? (answer ?? 'Lifeboard looks for a new Mac app when it opens and every six hours.')
						: update.state === 'ready'
							? 'Lifeboard closes and opens again.'
							: 'You can go on working while it downloads.'}
			</p>
		</div>
	)
}
