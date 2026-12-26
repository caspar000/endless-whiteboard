# @lifeboard/desktop

The Mac app: one Electron window on the Lifeboard server's own page. The interface, the boards and the
offline copy are the web app's, so a deploy updates this app too. The plan is in `docs/desktop-plan.md`.

## Files

- `src/main.ts` starts everything and answers the page's messages.
- `src/window.ts` is the window and the rules for what may load in it.
- `src/preload.ts` puts `window.lifeboardDesktop` on the server's pages. Its type is in
  `apps/web/src/desktop/api.ts`, next to the code that uses it.
- `src/agentHost.ts` runs `packages/agent-host` as a process of its own, starts it again when it stops, and
  tells the page where it is. Lifeboard → Server Address also changes which page may connect to it.
- `src/quickCapture.ts` and `static/capture.html` are the quick capture box and its shortcut. The page writes
  the note (`apps/web/src/desktop/quickCapture.ts`).
- `src/updates.ts` finds a newer release on GitHub, downloads it, checks it and puts it in the app's place.
  The page shows how far it is (`apps/web/src/desktop/updates.ts`).
- `src/openedFiles.ts` holds files the Mac hands to the app until the page takes them. The types it is offered
  for are in `scripts/install.mjs`.
- `src/menu.ts` and `src/contextMenu.ts` are the menu bar and the right-click menu.
- `static/connect.html` is the page for when the server can't be reached.

## Installing it

Download the [latest release](https://github.com/caspar000/endless-whiteboard/releases/latest/download/Lifeboard-mac.zip)
and move it to Applications. macOS stops a copy that a browser downloaded until you click Open Anyway in
System Settings → Privacy & Security, because the app isn't notarized. `.github/workflows/desktop.yml` makes
a release when `main` gets a new version of this package, so raise `version` in `package.json` when you
change the app. A pull request into `main` that forgets goes red.

Since 0.5.0 the app updates itself from there. Electron's own updater takes only apps signed with a
certificate from Apple, so `src/updates.ts` does it. It asks GitHub for the newest release, compares the
download with the SHA-256 GitHub lists for it, and checks the signature, bundle id and version of what is in
it. A script then waits for the app to quit, moves the new one into place and opens it. The page can start a
check, a download or a restart, and can't choose what is installed. `LIFEBOARD_DESKTOP_LATEST` asks another
address for the newest release, for tests.

`pnpm desktop:install` from the repo root builds `Lifeboard.app`, signs it, and puts it in `/Applications`
in place of the one there. It signs with a certificate from your keychain when there is one, so macOS sees
the same app each time. `--to <folder>` installs somewhere else. The icon comes from the web app's
`gen:icons`.

## Working on it

`pnpm install` leaves out Electron's own 270 MB binary, because the server and CI never need it. Fetch it
once for running from the repo; installing fetches its own copy:

```sh
pnpm --filter @lifeboard/desktop electron:download
```

`pnpm --filter @lifeboard/desktop start` opens the app. It keeps its login and boards in
`~/Library/Application Support/Lifeboard (development)`, apart from the installed app's. Choose the server
under Lifeboard → Server Address.

`pnpm --filter @lifeboard/desktop test:e2e` drives the app against a throwaway server. It opens windows
for a few seconds each. Playwright's Electron launcher never sees a first page that comes from the service
worker, so tests that open a used profile attach over the debugging port (`relaunch` in `e2e/app.ts`).

The agent test uses the Codex and OpenCode installed here with a model that runs in the test, so it costs
nothing. `LB_REAL_CLAUDE=1` adds a test with the Claude Code installed here. It spends a few short Haiku turns.

A key pressed in the window goes to the page first, and to the menu bar only if the page leaves it. The
app's own keymap therefore wins over the menu's keys.
