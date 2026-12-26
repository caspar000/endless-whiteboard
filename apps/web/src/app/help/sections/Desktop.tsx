import { DESKTOP_DOWNLOAD } from '../../../desktop/desktop'
import { Hint, Jump, Keys, Section, type SectionProps } from '../kit'

/** The Mac app (apps/desktop). No demo: it is this same app, in a window of its own. */
export function Desktop({ go }: SectionProps) {
	return (
		<>
			<Section title="What it adds">
				<p>
					Lifeboard for the Mac is this same app in a window of its own, with the boards on your server. What
					a page in a browser can’t have is the <Jump to="agent" go={go}>agent</Jump>: the Mac app runs your own
					Claude Code, Codex or OpenCode for the panel.
				</p>
				<p>
					It has the keys a browser keeps for itself. <Keys keys={['⌘N']} /> makes a board,{' '}
					<Keys keys={['⌘T']} /> opens a tab and <Keys keys={['⌘W']} /> closes one. With no tab left,{' '}
					<Keys keys={['⌘W']} /> puts the window away and the app keeps running. The Dock icon brings it back.
				</p>
				<p>
					Every board is kept on the Mac with its files, so all of them open without the internet. A browser
					keeps only the boards it has opened. Settings → Storage says when the first download is done.
				</p>
				<p>
					Links to other sites open in your browser. Lifeboard → Server Address changes which server it shows.
				</p>
			</Section>

			<Section title="From other apps">
				<p>
					<Keys keys={['⌃⌥N']} /> opens a small box over whatever you are doing. Write a note, pick a board and
					press <Keys keys={['↵']} />. The note goes under everything else on that board, which doesn’t have
					to be open. <Keys keys={['⇧↵']} /> starts a new line and <Keys keys={['Esc']} /> closes the box.
				</p>
				<p>
					Drop pictures, videos or books on Lifeboard’s Dock icon, or choose Lifeboard under Open With in
					Finder. They go on the board in front, or on a new one if you aren’t on a board.
				</p>
				<p>When the agent finishes while you are in another app, a notification says so.</p>
				<p>Settings → General changes the shortcut, and can open Lifeboard when you log in to your Mac.</p>
			</Section>

			<Section title="Installing it">
				<ol>
					<li>
						<a href={DESKTOP_DOWNLOAD} target="_blank" rel="noreferrer">
							Download the latest version
						</a>{' '}
						on a Mac with Apple Silicon, and open the zip.
					</li>
					<li>Quit Lifeboard if an older one is open, and move the new one to Applications.</li>
					<li>
						Open it. macOS stops it the first time, because Apple hasn’t checked it. Go to System Settings →
						Privacy &amp; Security and click Open Anyway.
					</li>
				</ol>
			</Section>

			<Section title="Updating it">
				<p>
					When a new version of the Mac app is out, the sidebar shows <strong>Update to Lifeboard</strong> with its number.
					Click it to download the new version, and go on working. Then click <strong>Restart to update</strong>.
				</p>
				<p>
					It looks for one when it opens and every six hours. Lifeboard → Check for Updates looks now, and so
					does Settings → General. The app has to be in a folder it can change, such as Applications.
				</p>
				<p>
					Version 0.4.0 and older can’t do this. Download the latest one by hand once, as above. Most changes to
					Lifeboard come from your server and need no new Mac app.
				</p>
			</Section>

			<Section title="Moving over from a browser">
				<p>If you used Lifeboard in a browser on this Mac, or installed it from one, move over in this order.</p>
				<ol>
					<li>Open the old one while you are online, and wait until no board says “Waiting to upload”.</li>
					<li>Open the Mac app, log in, and check that All Boards shows the same number of boards.</li>
					<li>Remove the old one. In Chrome, open it and choose ⋮ → Uninstall Lifeboard.</li>
				</ol>
				<Hint>
					The theme, your open tabs and your own shortcuts are kept on each device rather than on the server, so
					you set those again in the Mac app.
				</Hint>
			</Section>
		</>
	)
}
