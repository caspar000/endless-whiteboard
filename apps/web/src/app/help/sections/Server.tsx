import { Section, type SectionProps } from '../kit'

/**
 * Self-hosting, from the user's side. No demo: the interesting part is where a board lives, which a
 * picture of a board can't show. Command names are written out because they are the palette titles in
 * `appCommands.ts`; change them together.
 */
export function Server(_props: SectionProps) {
	return (
		<>
			<Section title="Where your boards live">
				<p>
					Without a server, every board lives in this browser, and nowhere else. That is how Lifeboard
					works out of the box, and it keeps working that way.
				</p>
				<p>
					With your own server, every board lives there. It opens in any browser you log in from, and
					edits show up on every open copy as they happen, including its images and book files.
				</p>
			</Section>

			<Section title="Boards that aren’t on the server yet">
				<p>
					A board you make offline waits on this device and uploads by itself when the server is back.
					Until then it has a cloud icon in the sidebar, and its card says <em>Waiting to upload</em>.
				</p>
				<p>
					Boards this browser had before it knew the server, and boards you import from a backup, upload
					by themselves too, one at a time. Each keeps its name, star, dates, tabs and preview. Its files
					go first, so a board never arrives without its pictures. If one is open, it closes for a moment
					while it uploads.
				</p>
				<p>
					Each card shows how far its upload has got, and the sidebar shows the whole batch. Reloading or
					closing the tab doesn’t lose it. If a board can’t upload, its card says why and offers{' '}
					<strong>Retry</strong>, and the rest carry on.
				</p>
			</Section>

			<Section title="People, vaults and sharing">
				<p>
					A server can hold more than one person. Each account is in a <strong>vault</strong>: its own,
					or one it was invited into. Everyone in a vault sees and edits all of its boards, like a shared
					drive.
				</p>
				<p>
					A vault has <strong>owners</strong> and <strong>members</strong>. Anyone in it can make an{' '}
					<strong>invite link</strong> in Settings → Account; a link works once, for a week. Owners can
					also create an account there directly. Its first login asks for a new password, so the owner
					doesn’t keep knowing it. Owners can make others owners, remove people, and rename the vault.
					Removing someone deletes their account, and what they made is credited to “a former member”.
					The server’s admin can also invite someone with a vault of their own, which they then own.
				</p>
				<p>
					The admin also has <strong>Settings → Server</strong> (or <em>Manage accounts and vaults</em> in
					⌘K): every account and vault on the server. There they create an account in any vault or a new
					one, set someone a temporary password when they’ve forgotten theirs, make others admins, and
					delete accounts and vaults. Deleting the last owner of a vault others are in asks who owns it
					next; deleting the last person in a vault asks whether the vault and its boards go too.
				</p>
				<p>
					To share a single board with someone outside your vault, use <strong>Share</strong> on its card
					or <em>Share this board…</em> in ⌘K. A view-only link lets them follow the board as it changes;
					an edit link lets them change it too. They open the link while logged in, and the board joins
					their list, marked with your vault’s name. Withdraw the link, or remove them in the same dialog,
					and it leaves them again. A board shared with you can be removed from your list, but not renamed
					or deleted.
				</p>
				<p>
					Logging out (Settings → Account) also clears the boards kept on that device for offline use. It
					uploads what is still waiting first, and asks you if something can’t go.
				</p>
			</Section>

			<Section title="Working together">
				<p>
					On a server board, everyone who has it open sees the others: a cursor with their name, and what
					they have selected. A shape’s <strong>…</strong> menu says who added it and who changed it last.
				</p>
				<p>
					<strong>Comments</strong> are for talking about the board on the board. Press <kbd className="lb-kbd">C</kbd>{' '}
					and click: on a shape, the thread is pinned to it and follows it; anywhere else, it stays where
					you put it. Reply in the thread, and <strong>Resolve</strong> it when it’s settled (anyone can
					reopen it). You can edit or delete what you wrote, not what others wrote. The comments button in
					the dock, or <kbd className="lb-kbd">⇧C</kbd>, lists every thread, open or resolved. Someone a
					board is shared with to view can comment too. Comments aren’t undo steps, and they come along in
					backups.
				</p>
			</Section>

			<Section title="What else follows you">
				<p>
					Saved queries and the extensions you have switched off belong to your vault, so a new device
					starts with them, and so does everyone else in it. Theme, grid, keyboard shortcuts and the sidebar stay per device.
				</p>
			</Section>

			<Section title="Limits worth knowing">
				<p>
					Boards work offline once they have been opened on a device: each is kept in the
					browser and opens from there, as you last saw it. What you change offline is kept there too,
					through reloads, and goes up to the server when it’s back; the corner of the board says how
					many changes are waiting. Someone else’s changes to the same shape meet yours field by
					field, and the last one to reach the server wins where both changed the same thing.
				</p>
				<p>
					You can also make, rename, star, recolour and delete boards offline. If someone deletes a board
					while you are changing it offline, it stays deleted. Boards you have never opened here wait
					for the server.
				</p>
				<p>
					The server holds the only copy of its boards. Settings → Storage has{' '}
					<strong>Download server backup</strong>, which saves every server board and its files as a
					zip that imports like any backup. It reminds you after a week.
				</p>
				<p>
					That zip also holds what lives outside boards: skill trees, syllabi, the journal, rankings and
					practice. If some of it goes missing, <strong>Restore trees, lists and practice</strong> in the
					same place puts back what isn’t there any more, and changes nothing you still have.
				</p>
			</Section>
		</>
	)
}
