import { Power } from 'lucide-react'
import { useEffect, useState, type KeyboardEvent } from 'react'
import type { DesktopPreferences, PreferenceValues } from '../../desktop/api'
import { desktop } from '../../desktop/desktop'
import { globalShortcut } from '../../desktop/shortcut'
import { formatKbd } from '../paletteItems'
import { Toggle } from './controls'

/** What the desktop app keeps for this Mac: the quick capture shortcut, and opening at login. */
export function DesktopCard() {
	const preferences = desktop?.preferences
	const [values, setValues] = useState<PreferenceValues | null>(null)
	useEffect(() => void preferences?.get().then(setValues), [preferences])
	if (!preferences || !values) return null
	const change = (next: Parameters<DesktopPreferences['set']>[0]) => void preferences.set(next).then(setValues)

	return (
		<section className="lb-settings">
			<h2>On this Mac</h2>
			<div className="lb-appearance__card">
				<CaptureShortcut values={values} onChange={(captureShortcut) => change({ captureShortcut })} />
				<Toggle
					label="Open at login"
					hint="Lifeboard starts with your Mac and waits in the Dock without a window."
					icon={Power}
					checked={values.openAtLogin}
					onChange={(openAtLogin) => change({ openAtLogin })}
				/>
			</div>
		</section>
	)
}

function CaptureShortcut({ values, onChange }: { values: PreferenceValues; onChange: (shortcut: string | null) => void }) {
	const [listening, setListening] = useState(false)
	const { captureShortcut: shortcut, captureShortcutWorks: works } = values

	const onKeyDown = (event: KeyboardEvent) => {
		event.preventDefault()
		event.stopPropagation()
		if (event.key === 'Escape') return setListening(false)
		const keys = globalShortcut(event.nativeEvent)
		if (!keys) return
		setListening(false)
		onChange(keys)
	}

	return (
		<div className="lb-appearance__row">
			<div className="lb-appearance__label">Quick capture</div>
			<div className="lb-desktop-shortcut">
				{listening ? <span>Press the keys…</span> : shortcut ? <kbd className="lb-kbd">{formatKbd(shortcut, true)}</kbd> : <span>Off</span>}
				<button
					type="button"
					className="lb-btn lb-btn--ghost"
					aria-label="Change the quick capture shortcut"
					onClick={() => setListening(true)}
					onKeyDown={listening ? onKeyDown : undefined}
					onBlur={() => setListening(false)}
				>
					{listening ? 'Listening' : 'Change'}
				</button>
				{shortcut && (
					<button type="button" className="lb-btn lb-btn--ghost" onClick={() => onChange(null)}>
						Turn off
					</button>
				)}
			</div>
			<p className="lb-appearance__hint">
				{shortcut && !works
					? 'Another app already uses these keys. Choose others.'
					: 'Opens a small box over any app. What you write there goes to a board you pick.'}
			</p>
		</div>
	)
}
