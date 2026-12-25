import { Hint, Jump, Keys, Section, type SectionProps } from '../kit'

/** The Mac app (apps/desktop). No demo: it is this same app, in a window of its own. */
export function Desktop({ go }: SectionProps) {
	return (
		<>
			<Section title="What it adds">
				<p>
					Lifeboard for the Mac is this same app in a window of its own, with the boards on your server. What
					a page in a browser can’t have is the <Jump to="agent" go={go}>agent</Jump>: the Mac app runs your own
					Claude Code for the panel.
				</p>
				<p>
					It has the keys a browser keeps for itself. <Keys keys={['⌘N']} /> makes a board,{' '}
					<Keys keys={['⌘T']} /> opens a tab and <Keys keys={['⌘W']} /> closes one. With no tab left,{' '}
					<Keys keys={['⌘W']} /> puts the window away and the app keeps running. The Dock icon brings it back.
				</p>
				<p>
					Links to other sites open in your browser. Lifeboard → Server Address changes which server it shows.
				</p>
			</Section>

			<Section title="Installing it">
				<p>
					On your Mac, in Lifeboard’s own folder, run <code>pnpm desktop:install</code>. It builds the app and
					puts it in Applications. Changes to Lifeboard itself come from your server, as in a browser, so you
					run it again only when the sidebar says the desktop app is out of date.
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
