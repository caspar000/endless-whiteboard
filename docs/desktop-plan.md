# Desktop app: implementation plan

Status: **Agreed 2026-12-25. All six phases are built and wait for review.** Written against `develop` at `c582e46`.

Lifeboard becomes a Mac app built with Electron. It shows the same boards as
`lifeboard.darkroomlab.net` and runs your own Claude Code in the agent panel, with no terminal and no
token. The web version stays for the phone and for other computers.

## Decisions

| Decision | Chosen |
|---|---|
| Shell | **Electron**, not Tauri as `README.md` and `docs/self-hosting-plan.md` say. The canvas is built and tested on Chromium, and the agent process is already Node |
| Where the interface comes from | **The server.** App and server always match, and one deploy updates both. The service worker keeps a copy for offline |
| Boards | **With a server, every board is a server board.** One made offline waits on the device and uploads by itself. No "move to this device", no "keep them here" |
| No server at all | Boards are local, as today. This stays for `pnpm dev`. **The desktop app itself always has a server** |
| Agent | **Your installed `claude`**, on your own login, limited to board tools and web search as today. Codex and OpenCode since phase 6 |
| Platform | **Mac, Apple Silicon**, for you. No notarization. Since 0.5.0 a button updates the shell (`apps/desktop/src/updates.ts`) |

## What was checked first

A throwaway Electron 45.8.2 app, outside this repo, in a hidden window, against an existing build:

| Question | Result |
|---|---|
| Does the service worker run, and does the app reload with the server stopped? | Yes to both |
| Does the canvas get the GPU? | Yes: WebGL2 on Metal, M1 Pro |
| Does storage persist? | Yes. Granted, with about 150 GB available |
| Does `packages/agent-host` run unchanged inside Electron? | Yes. The page connected and offered 51 operations |
| May a page from `https://lifeboard.darkroomlab.net` reach the agent on `127.0.0.1`? | Yes |
| Is `claude` on the `PATH` a Mac app gets? | **No.** The app has to look for it |
| Does Claude Code work from Electron on your subscription? | Yes: signed in, plan recognised, model list returned. No message was sent, so no turn has been tested |

Checked in phase 2, in a visible window: YouTube embeds play, and a board of 2,000 shapes runs at 60 fps as
in Chrome. A board that large and never opened before takes about 6 seconds to reach that, against 4.7 in
Chrome.

---

## Phase 1: one kind of board

Web app only, so it ships and is useful before the desktop app exists. It also gets every board onto the
server before you switch.

### Today

- A board made offline becomes a local board and **stays local until you move it by hand**
  (`useBoards.create`).
- Renaming, starring, colouring or deleting a server board offline **fails**: those calls go straight
  to the server.
- Imported backups become local boards, even with a server.
- Changes to saved queries and switched-off extensions made offline are overwritten by the server's copy.
  The journal, feeds, rankings and backlogs already keep unsent changes (`vaultCache.ts`).
- Edits made offline go up **only while that board is open**. Close it first, and they wait until you open
  it again.
- Logging out clears edits that haven't been uploaded, without asking.
- The agent sees only local boards, so with a server it can't list or open your boards.

### Changes

1. **Make offline boards server boards from the start.** The device picks the id, lists the board as
   waiting, and gives it an empty sync cache so it opens without the server. When the server answers, the
   app creates the board there under the same id and the open board sends its content through normal sync.
   Nothing is swapped while you're working on it.
2. **Queue changes to boards.** Create, rename, star, look and delete go into a queue kept on the device,
   show at once, and are sent in order. Repeating one after a dropped connection must be harmless, so
   "already exists" counts as created.
3. **Protect waiting boards.** `forgetBoardsNotOn` deletes the device's copy of any board missing from the
   server's list, which would include waiting ones. It must skip them.
4. **Upload what is still local.** Old local boards and imported backups go up through the existing move
   queue without asking. An open board closes behind "Uploading…" while it goes up, once you've stopped
   typing for a moment. The local copy goes only once the server has the board, as now.
5. **Tie waiting boards to the account.** They remember their vault, so logging in as someone else never
   uploads them to the wrong place.
6. **Keep offline changes to saved queries and switched-off extensions.**
7. **Remove the choice.** The "Move to server / Keep them here" offer, the "On this device" filter, "Move
   to this device" on cards and in ⌘K, and `moveBoardToDevice`. A waiting board shows **Waiting to
   upload**.
8. **Upload edits of closed boards.** When the server is back, the app sends what each closed board still
   holds, pictures first.
9. **Protect logging out.** It uploads what is waiting first, and asks before it deletes what can't go.
10. **Show the agent every board.**

If a board is deleted on one device while another has offline edits to it, the deletion wins.

**This affects everyone with an account on your server**, including anyone who chose "Keep them here".

**Files:** `useBoards.ts`, `BoardList.tsx`, `BoardCard.tsx`, `Sidebar.tsx`, `appCommands.ts`,
`boards/moveQueue.ts`, `boards/moveBoard.ts`, `server/serverVault.ts`, `vaultSettings.ts`, the Help and
settings text, and new files: `boards/serverBoards.ts` (the queue of changes), `boards/boardLock.ts`,
`server/boardUploads.ts` and `server/logOut.ts`.

**Done when**, against a real server (`e2e-server/`):

- a board made offline, with a picture on it, survives a reload and reaches a second browser once online;
- an offline rename, star and delete arrive;
- a connection cut halfway through leaves one board, not two;
- an old local board uploads by itself and loses nothing.

Stored data changes, so **download a server backup before this deploys**.

## Phase 2: the window

A new `apps/desktop` (`@lifeboard/desktop`): a main process and a small preload script, in TypeScript.

- **Server address.** `https://lifeboard.darkroomlab.net` by default, changeable in the app menu. If the
  very first launch can't reach it, a built-in page says so and offers Retry.
- **Login.** The server's own login page, in the window. The session cookie lasts 30 days, as in a browser.
- **Window.** One window that remembers its size and place. Opening the app again focuses it. The Mac's
  window buttons sit over the interface, so the sidebar makes room for them, and the empty part of the top
  edge drags the window.
- **Menu.** The standard Mac menus, plus the keys a browser keeps for itself: ⌘N new board, ⌘T new tab, ⌘W
  close tab. Each runs a command the app already has (`board.new`, `tab.new`, `tab.close`). Every shortcut in Settings → Keymap is tested against
  the menu, starting with ⌘Z, ⌘C, ⌘V and ⌘+/−.
- **Links.** Only your server loads in the window. Everything else opens in your browser. Embeds keep
  working inside boards.
- **Things Electron leaves out.** A right-click menu with spelling and copy/paste in text fields,
  save dialogs for downloads, and permission rules.
- **Safety.** The page gets no Node access. The preload exposes a short, typed list of functions, and only
  to your server's address.

The web app detects the shell through `window.lifeboardDesktop`, and nothing changes in a browser.

**Repo work.** The server runs `pnpm install` on this whole workspace, so Electron's 272 MB binary must
not download there or in CI. `pnpm build` at the root leaves the desktop app out.

**Done when** you can log in, edit a board, see it on your phone, quit, go offline, open it again and keep
working. I also measure frame rate beside Chrome on your largest board.

## Phase 3: Claude in the app

1. **Start and stop.** The app starts `agent-host` in an Electron utility process, restarts it if it
   crashes, and stops it on quit. It accepts connections only from your server's address, with a new token
   each launch.
2. **Find `claude`.** Look in the usual install folders, then ask your login shell, with a manual path in
   Settings → Agents. The SDK's own 293 MB copy of Claude Code is left out of the app.
3. **Connect the panel.** `devHost.ts` becomes "a host someone started for us", with two sources: the dev
   server and the desktop app. The panel already switches itself on when it finds one.
4. **Sign in.** Replace the terminal instructions and "restart the dev server" with a button that runs
   `claude auth login`, which opens Anthropic's page in your browser. Remove the token box.
5. **Survive version differences.** The handshake needs an exact version today, so a deploy could switch
   off the panel in an older desktop app. The host will accept a range, and the panel will say "Update the
   desktop app" when it is too old.
6. **Current models.** The picker has a fixed list: Fable 5, Opus 5, Sonnet 5 and Haiku 4.5. Your Claude
   Code already offers Opus 5.6, Fable 5.2, Sonnet 5.6 and Haiku 5.5. Read the list from Claude Code at
   start and keep the fixed one as a fallback.
7. **Say why when it doesn't work.** Separate messages for not installed, signed out, too old and crashed.

The limits stay as they are: board tools and web search, no shell and no files. Agent edits are normal
edits, so they sync and undo.

**Done when** the app, started from Finder rather than a terminal, answers a request, adds a node that
appears on your phone, and recovers after its agent process is killed.

Built with one addition: the panel's agent and an agent of your own over MCP are two connections, so both
can be on a board at once. Before, the panel's host took the only one.

## Phase 4: install it and leave the PWA

- Package `Lifeboard.app` with the existing icon and install it in `/Applications`.
- Sign it with the development certificate on this Mac. If macOS objects, sign it locally instead.
- One command builds and installs a new version. This is needed only when the shell or the agent
  changes; interface changes arrive from the server.
- Show the desktop app's version in Settings, and a notice when it is too old for the server.
- **Switch over:** open the PWA online once, wait until nothing says "Waiting to upload", log in to the
  desktop app, compare the board lists, then remove the PWA from the Mac. Theme, open tabs and
  shortcuts are kept per device, so you set those again.
- Update the README, Help, `docs/self-hosting-plan.md` and `docs/deploying.md`.

Built as `pnpm desktop:install`. Since 0.4.0 GitHub builds the app too and puts it on the Releases page
(`.github/workflows/desktop.yml`), signed without a certificate. The page behind it must be deployed first: the live one doesn't know the
desktop app yet, so its window buttons cover the sidebar and the agent panel stays off.

After this phase you have what you asked for. Phases 5 and 6 are extra.

## Phase 5: desktop features

- **Every board offline.** A browser opens a board offline only if it has opened that board before. The app
  downloads all boards and their files in the background, one at a time while you are idle, and checks for
  changes every five minutes. Settings → Storage says how far it has got (`src/server/boardDownloads.ts`).
- **Quick capture.** ⌃⌥N opens a small box over any app, and the text becomes a note at the foot of a board
  you pick. Settings → General changes the keys or turns them off.
- **Files.** Files dropped on the Dock icon, or opened with Open With, go on the board in front, or on a new
  board when none is.
- **Notifications** when the agent finishes while the window isn't in front.
- **Open at login**, off by default. The app then starts without its window.

## Phase 6: more agents

Built as `Agent` in `packages/agent-host/src/agent.ts`, with one class for each: `claude.ts`, `codex.ts` and
`opencode.ts`. Claude's is the code from before. The panel's model menu has an icon for each agent.

| | Codex | OpenCode |
|---|---|---|
| Runs through | `codex app-server` | `opencode acp`, the Agent Client Protocol |
| Gets the board's tools | in the same conversation | from a small MCP server on `127.0.0.1` with a new token each time |
| What limits it | `isolatedDynamicTools`: the model is offered the board's tools and nothing else | a rule that denies every tool but the board's and the web, and a home folder of its own |
| Checked before each use | that this version knows the option | that the tools it says are on are only those |
| Your own settings, MCP servers and instructions | not loaded | not loaded |
| Web | **none.** The option that limits it takes the web search away too | pages and search, public addresses only |
| Chats are kept by | Lifeboard, in `~/.lifeboard/agent/chats` | OpenCode, in a database of its own, and Lifeboard |

**The proof.** `codex.test.ts` and `opencode.test.ts` run the real programs against a model on the same
machine that asks for a shell, for files and for the user's settings. Everything is refused, nothing is
written, and only the board's tools run. The setup around them is as open as it gets: full access allowed,
an MCP server of the user's own, instructions of the user's own. CI installs both, so this runs before every
release.

What was found on the way: OpenCode reads `~/.opencode` even when told to use another settings folder, and
started an MCP server listed there. That is why it gets a home folder of its own.

Limits: an agent can't carry on another's chat, so picking another starts a new one. OpenCode can't be
signed in from the panel, only with `opencode auth login` in the Terminal. Several of its free models learn
from what they are sent, so the menu says so and Lifeboard never picks OpenCode by itself.

---

## Risks

| Risk | Answer |
|---|---|
| Phase 1 loses a board | The server has it before the local copy goes. Tests cut the connection at each step. You take a backup first |
| A bad deploy breaks the desktop app too | Same as the web today: roll back the deploy. The previous version keeps running until you accept the update |
| Someone who takes over the server could reach your Mac | The page gets no Node access, and the agent has no shell or files. They could still drive the agent on your boards |
| Electron needs security updates | Update it when the shell is rebuilt, at least every couple of months |
| Sharing the app later | Needs Apple's paid membership, notarization, and Anthropic's rules for products that run Claude Code |

## How the work ships

Each phase is a pull request into `develop`, checked in the running app, then a stop for your review.
Phases 1 to 3 change the web app too, so they reach you through a normal deploy, only when you say so.

## Settled with the user (2026-12-25)

1. The desktop app always has a server; it does not work without one.
2. Old local boards upload without asking, for every account.
