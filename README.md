# Lifeboard

An infinite-canvas whiteboard where **every element is a typed node** — not just stickies and images,
but markdown notes, properties on any shape, and live table views computed over them. Node types
arrive as **extensions** (toggleable in Settings, each its own package), so the set of things a board
can hold is open-ended by design.

Think Notion-style databases on an endless whiteboard, local-first and fast.

```
pnpm install
pnpm dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `pnpm dev` | Vite dev server |
| `pnpm build` | Production build (also writes `apps/web/stats.html` for bundle inspection) |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm test` | Vitest units (properties, facts, table queries, collections, registry, snapshot fixtures) |
| `pnpm test:e2e` | Playwright, against the **production build**. Serves on 4173; set `LB_E2E_PORT` to run two checkouts at once |
| `pnpm --filter @lifeboard/web gen:icons` | Regenerate PWA icons from `public/favicon.svg` |
| `pnpm desktop:install` | Build the Mac app and put it in Applications. GitHub builds it too, for the [latest release](https://github.com/caspar000/endless-whiteboard/releases/latest). `apps/desktop/README.md` |
| `pnpm agent` | Run the agent host by hand. Rarely needed, since the desktop app and `pnpm dev` start one |

## The two screens

**Home** — a sidebar (All Boards / Recents / Favourites / Storage, with live counts) beside a grid of
board cards, modelled on Freeform's board browser, with a search box over the grid that narrows it by board name. Each card's preview is that board's own thumbnail,
drawn from the live editor once the board is off screen and the user is idle, in light and dark at once. A board with no
current preview (imported, moved from another device, made by an agent) gets one drawn in a hidden editor off screen,
one board at a time (`canvas/ThumbnailBackfill.tsx`); only empty boards keep the dotted-paper placeholder. Server
boards' previews are stored on the server, so every device has them; the board list says when each was drawn, and
that time is in the image's address, so the browser keeps it and an unchanged preview shows with no request. Star a board to pin it to
Favourites. A card's actions (star, rename, share, move, delete) are icon buttons over its preview, named
in a CSS tooltip (`.lb-tip`), that show on hover; a touch screen gets a ⋯ there instead. Delete asks
first, in a small card over the preview.

**On a Mac** the app has a window of its own (`apps/desktop`, docs/desktop-plan.md): Electron, showing the
server's own page, so a deploy updates it too. It adds the Mac's menu bar and window, the keys a browser keeps
for itself (⌘N, ⌘T, ⌘W), and the process behind the agent panel. It keeps every board and its files for use
offline (`src/server/boardDownloads.ts`), where a browser keeps the boards it has opened. ⌃⌥N opens a box over any
app for a note to a board you pick, files dropped on the Dock icon go on the board in front, and a notification
says when the agent is done. The page learns it is in there from
`window.lifeboardDesktop` (`src/desktop/`), and says in the sidebar when the installed app is too old for it.

**On a phone** (below 768px, docs/mobile-plan.md) the chrome is laid out for a thumb: a menu button,
the open board's name (tap it to switch boards) and the agent button across the top; the sidebar and the
agent as cards over the board; a dock of Hand/Select, Sticky, Pen/Eraser, Shapes, Text and More. Boards
open in **Hand**, where nothing on the board can change, so panning with a thumb never moves a shape by
accident; making something returns to Hand, and a long press is the deliberate way into Select
(`canvas/phoneMode.ts`, `canvas/PhoneDock.tsx`). Safari will not keep a Blob in IndexedDB in some
sessions, so pictures and previews are stored as bytes (`platform/WebPlatformAdapter.ts`), and a WebKit
project in the e2e suite (`e2e/webkit.spec.ts`) keeps it that way.

**A second press switches a tool's kind** (`canvas/toolCycles.ts`). Pressing a tool's key while that
tool is on, or clicking its dock button again, goes to the next kind: Select ⇄ Hand, sticky ⇄ pinned
note, pen ⇄ eraser, the arrow's kinds, the shapes one after another (R, a key of their own now). One dock
button stands for each pair or set, with a small triangle in its corner, on the desktop dock and the
phone's alike (`canvas/cycleButtons.tsx`); its icon shows the kind the next click makes, and a tool comes
back as it was last left. "Again" has no timing: it means "while that tool is on". Hand's 2 and the
eraser's 7 still work as keys of their own.

**A board's colour and icon** are the small square beside its name on its tab, its sidebar row and its
card. Clicking the square (or ⌘K → *Change board colour and icon…*) opens a picker: a search box, the
icons by category, and a row of colours with a default and a custom one. The icons are Tabler's outline
set (about 4,700, MIT), searched by name, category and Tabler's tags plus words of our own for a few
hundred suggested ones, so "gym" finds the dumbbell and "car engine" the engine. They live in
`app/boardLook/tablerIcons.json`, written by `scripts/build-board-icons.mjs` and loaded only when an
icon is first needed. A board stores the icon's name, so the names are stored data; boards that stored
one of Lucide's names before the move show Tabler's nearest (`RENAMED` in `boardIcons.ts`). Before
Tabler's categories come two **icon packs**, each a tab of its own in the board picker and in the inline
picker the daily page and skill nodes use: *Activities*, 67 sport pictograms (Material Symbols and
Material Design Icons, Apache-2.0, one from Temaki, CC0), and *Everyday*, 87 things done around the day,
from a toothbrush to the bins (Fluent Emoji High Contrast, MIT, and a few from Tabler). Their icons are
named `<pack>:<name>` (`activities:swimming`) so they never meet Tabler's, rank first in search when as
close, and each brings its own `viewBox`. They are picked by hand in `scripts/build-icon-packs.mjs`,
which writes `app/boardLook/iconPacks.json` from the `@iconify-json/*` packages. Every
colour is drawn as the default is, a gradient into a hue 40° on (`boardGradient`), and the swatches
sit at the default's softness. Both are saved with the board's name, in the board index or the
server's `boards` table, and changing them does not count as editing the board.

Both screens share the same chrome, and it floats: the page runs edge to edge and the sidebar, the
dock and the dice tray are rounded surfaces held off the window edge. On every screen, the open boards
hang from the top edge beside the sidebar as folder labels, each flaring into the edge with a curved
tail, after a pinned **All Boards** label; Settings, Help and the board list start below them. **+**
opens a New tab on the board list, which turns into the board picked or made there; ⌘-click or
middle-click a board to open it in a tab behind. Drag a label to move it, right-click it to close it,
the others or those to its right, or to **split** it with another tab: the two side by side as cards,
the first on the left and any more stacked on the right (⌥-click a board to open it beside), with a
line between them to resize. A split is one label in the row; the focused pane is the tab in front, and
its board takes the keys while the other keeps drawing, and keeps an open edit (a book being read)
open. A board can be open in several tabs: **Duplicate tab** and **Duplicate beside** on a tab's menu,
⌥-click on the board in front, or picking an open board in a New tab. Its first tab has the board's
editor; each other tab gets an editor of its own on a live copy of that one's store
(`BoardCopy` in `canvas/Board.tsx`, the copy board embeds use), so each has its own camera and
selection while edits go to the one board. Boards keep their editors through every change
of a split, since panes are placed by position (`app/SplitPanes.tsx`). The tabs are per window (`sessionStorage`) and copied to `localStorage`, so the app opened again
starts with the last window's tabs, on the page it last showed (`restoreLastPlace` in `app/useTabs.ts`), and a
server board where this device last looked at it (`canvas/boardCamera.ts`; a local board has that from tldraw); only the eight
boards shown last stay mounted (`app/tabsModel.ts`, `docs/tabs-plan.md`). A phone
shows the board pill in their place, on every screen too. <kbd>⌘\</kbd> slides the sidebar away and
leaves a round button in its corner; under 1024px it starts that way and opens over the board. The
board runs under all of it, so zoom to fit, quick look and panning a shape into view frame inside
what the chrome leaves (`Editor.setSafeInsets`).

On a board, the round button in the top right corner opens **the agent panel** (<kbd>⌘⇧A</kbd>), which
takes its place down the right-hand side. Both also show beside an extension's page (Practice, the Library), and a window of an extension that tells the agent what it shows (`agentContext`) has a ✦ button that opens the panel beside it. It runs an agent against the board you are looking at — ask it to research
something and add what it finds, and you watch the nodes appear. It gets the board operations and the
web and nothing else: no shell, no filesystem. Every change is a normal undo step. The desktop
app runs the **Claude Code**, **Codex** or **OpenCode** installed on your Mac with your own subscription, picked in the
model menu, and the panel has a button for signing in. Codex has no web search here, because limiting it to the board
takes that away too;
in development `pnpm dev` runs it, and a page in a browser has none. Its composer carries a **model** and a
**reasoning** picker, so a request that is really three tool calls does not get answered at the effort
a coding agent would spend on writing code; changing either steers the conversation already running
rather than starting a new one. Beside them is a **context-window ring**, because a full window has no
error message — it just quietly forgets the top of the conversation. A running turn shows one live
line — `Working for 1m 4s` — and folds its work behind `Worked for 1m 12s` once it settles, keeping the
reply; long requests collapse behind **Show full message**; runs of tool calls group into one row; and a
tick per question down the right edge jumps you back through the conversation. Replies render as
markdown, the box grows as you type, and a tool call opens to show what it was given. Every message carries the board
on screen and your current selection, so “name these” needs no explaining and the agent never opens a
turn by asking what it is looking at. See [`packages/agent-host`](packages/agent-host/README.md).

**Board** — the endless canvas on dotted paper, with the bottom dock in four groups: getting around
(select, hand, frame, relation), making marks (sticky, pen, eraser, shapes, text, image), looking
(relation view, tracing), and the node types. Digits `1`–`9` run left to right along it. The node
types sit behind the last button — a **searchable grid**, registry-driven, so a new type or an
extension's arrives in it without widening the dock; right-click offers "Add to board" for placing
one at the pointer instead. Frames, notes, shapes and text can be dragged out of the dock onto the
board (`canvas/dockDrag.ts`). The relation tool's row picks a curved or an elbow arrow; an elbow runs
only across and down, routed around the shapes it joins (`canvas-editor`'s `elbow-arrow.ts`). A right
drag pans from any tool, and a right click opens the menu. Settings → Canvas holds the
person's own ways of working: the wheel pans or zooms (either way round), locked shapes can be
selected, new shapes can keep their size on screen at any zoom (dynamic size), and Export / Copy as
PNG come out at 1×–3× and trimmed to the drawing if wanted. Extensions can add kinds of geo shape
(`Extension.geoTypes`), which join the dock's shape picker. Pasting
knows a few things besides text and pictures: a Mermaid flowchart becomes shapes joined by bound
arrows (`canvas`'s `utils/mermaid`), `<iframe>` embed code becomes the embed, Excalidraw content
comes in as shapes, a link pasted onto selected shapes becomes their link, and any other link becomes
a link card.
Double-clicking empty canvas is tldraw's default action. Double-clicking the active board's tab
renames it.

**Boards inside boards** (`node.boardEmbed`, `canvas/boardEmbed/`, docs/metaboard-plan.md) — a board
can hold other boards as resizable boxes, from ⌘K's *Embed board…*, a tab dragged down onto the board,
or the node picker's **Board**. An embed big enough on screen draws its board live, and double-clicking
it works on that board in place: the dock becomes the embedded board's, Esc deselects and then leaves,
a click outside leaves. Small embeds and those past the first six show the board's preview picture. On
a phone the board's name above an embed opens it. Embeds are core, not an extension: the node is in
node-kit, and the app gives it its look through `setBoardEmbedView`.

**Notes on paper** — a sticky note looks like one: flat paper with the crease of its glued strip and
a soft shadow where it lifts off the board. The row above the sticky button switches to a **pinned
note**, a larger note held up by a push pin, for the thing on a board that should stand out. Both
take the same colours and text, `{…}` expressions included, and dragging a corner scales either,
text and all; the drawing is in
`packages/canvas/src/lib/shapes/note/paper.ts`.

**Quick look** — tap <kbd>Space</kbd> on any shape (a node, picture, note, frame, group, box or
drawing) and the camera zooms onto it while the rest of the board blurs. It is the real node, so it can still be edited in place.
<kbd>←</kbd>/<kbd>→</kbd> step through the selection, or, with one node selected, through its
neighbours in reading order. A frame counts as one slide. <kbd>Esc</kbd> or a click on the blur puts
the camera back. Holding Space still pans. A node type sets how far it zooms with
`NodeDefinition.quickLook` (see `apps/web/src/canvas/quickLook.ts`).

A board with a skill tree or a book has a second round button there, for **Learning** (<kbd>⌘⇧L</kbd>): Practice, the
Library and Flashcards in a panel, for the trees on that board alone. They are `Extension.panels`, drawn by
`app/BoardSidePanel.tsx` in the agent panel's place, and each is its page's own component given the nodes the
board's trees start from (`rootsOn` in `@lifeboard/skill-tree`). What they show belongs to skills and not to
the board, so a tree on two boards has one history. Only a source keeps which boards it was put on
(`Source.boards`). The agent's panel opens over this one and gives the place back. In the sidebar the pages of
all four learning extensions are one row, and one tab (`ExtensionPage.group`).

**Practice** (`packages/practice`) — the skill trees as things to practise, planned in
`docs/learning-plan.md`. It is a page (`#/practice`, `log`, `log/add`, `skills`, `skill/<id>`), three
windows (a session, free practice, a skill) and no node types. A skill is any node of a chosen tree that
asks for a tick by hand, and the text of the tick is its test. The log is the only record of what was done.
`readLog` in `rules.ts` works out each skill's XP, rank and fading from it, so an edited entry or a
changed number corrects everything, and nothing is ticked in the tree. The tree hears how a skill stands
through `TreeSource.standing`, and draws it on every board. A set is graded Missed, Got it, Clean or
Effortless and earns XP. An exercise with a `count` (reps, seconds or metres) is counted instead: each good rep pays, the share
of good ones gives the grade (`worthOf` and `gradeOf` in `rules.ts`), reps judged one by one (`Counted.reps`) each pay by their own grade, and a set can hold values such as a weight. Its sets can be warm-ups, go on
to the most you can do, or take several exercises in turn, planned per step (`Step.plan`, `Step.with`). XP carries a skill from Iron to Diamond, and Bronze opens what grows from it. After a
month without practice it loses XP slowly, never below Bronze. The rules, their reasons and every number are in
`docs/practice-xp-plan.md`, and the numbers are settings. Exercises and routines are written in a syllabus
(`exercises:` and `modules:`, `packages/syllabus/src/teaching.ts`) and reach Practice through
`TreeSource.exercises` and `TreeSource.modules`, so neither package imports the other. An assessment of an area
and a monthly check-up are in `assess.ts`. What someone could do before the log is a line in it as well
(`before.ts`, kind `before`): a rank as of a day, set in the Skills list, a skill's window or by the agent
(`practice.before`). Reviews are put together only when someone opens the Review window, the skills left longest first. A running session is kept in the browser's local storage, so a reload finds
it paused. The rest is in the stores named `ext.practice.*`, which the server syncs without knowing them.

**Character** (`packages/character`) — where someone stands in each area of life they follow, planned in
`docs/character-plan.md`. A page (`#/character`, `a/<attribute>`, `g/<group>`, `edit`), a window that takes a
result, and no node types. No score is stored. `standing.ts` works each one out from the results
(`ext.character.results`), the practice log and the trees, so a corrected result or a changed table corrects
everything. A result becomes a place on a bell curve through its measure (`measures.ts`), and that a score from 0 to
100 (`model.ts`). `tables.ts` holds the published numbers, each beside its source. A measure without a source
gets no score, only a history. A tree counts by the rank of the skills that grow from the connected node
(`howFar` in Practice), and never past S, because it can't show how you compare with others. The attributes and views the
app comes with are in `defaults.ts`, and the vault holds only what the user changed. Practical is empty on purpose.

**Library** (`packages/library`) — what you learn from, as a page (`#/library`, `source/<id>`), a window a
source opens in, and a part of every skill's window (`registerSkillPart` in `@lifeboard/skill-tree`). A
place is a stored link or a citation. `places.ts` reads citations from the titles and addresses of syllabus
items each time and stores none of them, so a renamed item follows. `citations.ts` has what counts as one, and when two names are the same book
(`Volume 1` is `1`). The agent proposes names and page numbering with `library.edit`.
Printed pages become file pages through the source's `offset`. PDFs open in `BookPane`, the book reader
without its board, held to the cited pages. Articles are saved as a list of text blocks, never as HTML.
"Show its skills on the tree" sets `lightNodes` in `@lifeboard/skill-tree`.

**Flashcards** (`packages/recall`, Recall in the code) — cards and quizzes for the skills Practice knows. A
page (`#/flashcards`, `skill/<id>`, `all/<id>`), a quiz window, and two parts of Practice's: the steps of a
theory skill with the cards a review asks (`registerTheory`), and the list of cards in a skill's window. A card
is a question and the ideas a good answer covers, each checked by itself. `check.ts` makes the first guess from
the words, and the person or the agent (`recall.answers`, `recall.check`) changes it. The answers on screen are in
`sheet.ts`, unsaved. A theory skill is known by its log like every other: a `quiz` item counts unless the skill
was first read that same day (`readLog`). Cards are in `ext.recall.cards`. A whole tree's cards come in from a
JSON file (`importCards.ts`): skills are named by their ids in the tree's file, the count is shown first, and
a card the vault has under the same question is changed in place, grade kept.

**New Field** (`packages/fields`) — a skill tree for a whole field, drafted from sources in stops, as a
page (`#/new-field/<draft>`) and no node types. A draft is areas and their skills, each with where it is from
and who wrote it (`draft.ts`). Skills are sorted by five steps of difficulty, which are not nodes. `field.write` refuses whatever belongs to a later stop, so only the person moves
on. Approving the first area makes the tree (`plant.ts`); later areas are added to it one at a time and never
overwrite a skill changed since. Drafts are in `ext.fields.drafts`.

**How a skill tree is made** is written down in `packages/skill-tree/guide/SKILL.md`: what counts as an area and
a skill, how difficulty runs through an area, sources, exercises, locks and modules, and a list to check by. In
the app it is the agent skill *Skill trees* (see *Agents*), which each person can change for themselves. The same
file is this repository's `skill-tree` skill, through a link in `.claude/skills`, so there is one copy to keep right.

**Slides and Mind Maps** (`packages/study-boards`) — boards of ordinary shapes, made by `slides.make`,
`mindmap.make` or by hand. A slide is a frame whose `meta` says where it is from. Presenting is the app's, not
the extension's (`PresentOverlay.tsx`), because it shares Quick look's camera, and it works on any board with
frames. A mind map is `node.topic` shapes joined by elbow arrows, and an arrow is what says a topic grows from
another. `topics/layout.ts` places them. What a folded topic puts away names that topic in its `meta`, so hiding
is one lookup (`Extension.shapeVisibility`, which arrows go through too). The node type is part of the board
schema, so this one is in `SHIPPED_EXTENSIONS`.

**Journal** (`packages/journal`) — an extension with a page of its own (`Extension.pages`: a route, a
sidebar row and a tab), switched off in Settings → Extensions like the others, which hides its sidebar
row and commands and keeps its data. It has no node types, so the app registers it rather than
`SHIPPED_EXTENSIONS`. Its page there edits the areas, week cycles and numbers (`JournalSettings.tsx`, the
Inspector's `PageSettings`). It sits beside the boards rather than on one, as an open traveler's notebook
(`Book.tsx`): two loose 110 × 210 mm pages side by side, one page on a phone, with tabs on the left edge for
Quests, Day, Week, Month and Life and on the right edge for the pages next to this one (`tabs.tsx`). What the
pages are of and what can be done with them (`head`) is beside them too, or in rows of a fixed height over them
in a window under 980 px, so the notebook is the same size in every section. Keep it that way: nothing a
section adds round the pages may take room from them. `JournalScreen.tsx` chooses the sheet from the route (`#/journal`,
`#/journal/<day>`, `week`, `week/<day>`, `weeks`, `month`, `month/<day>`, `months`, `life`, `quests`,
`quests/archive`, `quest/<id>`; the `#/daily…` links from before still open). Turning a page (`turn.tsx`)
draws the spread being left with snapdom and curls that picture off with the book reader's `PageCurl`;
when it can't be drawn within 400 ms the page turns without it.

Any paper between the widgets can be written on, drawn on or have a picture taped to it (`Paper.tsx`).
That is kept per sheet in `journalSheets` (`sheets.ts`, keyed `day:<date>`, `week:<Monday>`,
`month:<first day>`, `quest:<id>`, `life` or `quests`), apart from the sheet's own record, so a tab still
running an older app can't drop it. Pictures and drawings are files in the asset store, a drawing as JSON
strokes (`ink.ts`), so `usedFiles` and the server's `gc.ts` both read these records.

**Quests** (`quests.ts`) share the notebook with the dated pages and nothing else: no quest shows on a day
or in a review. `journalQuests` has a record per quest (kind, objectives, reward, state, tracked, and its
own spread's widgets, saved as they are changed) and `journalErrands` one per errand. The contents and the
archive are `QuestsScreen.tsx`, a quest's spread `QuestScreen.tsx`.

**Life** (`LifeScreen.tsx`) is a 90-year life in weeks, a row per year of
age and a box per week, filled in from the birthday kept in the journal's setup (`lifeWeek` in `model.ts`). The **daily page** (DARK-17) is
two facing pages a day, built from widgets on a grid of 2 × 12 cells a page (the date and week cycle, blocks of icon
tasks to cross out, the day's tasks, the focus of the day, physical numbers, fasting and food photos, a
fasting timer, a daily pick, notes), with the week's days as tabs. The Library and Inspector edit the layout, and share
their parts: the Inspector (DARK-21) uses the Library's `Rail` of tabs (Contents, Layout, Look, or with
nothing selected Areas, Week, Numbers), its cards, rows and fields, and its `lb-daily-lib__*` styles; Done leaves
the page alone to fill in. The **weekly review** and the **monthly review** are the same screen
(`DailyScreen` with `kind` `review` or `month`): four pages, two spreads, whose widgets
(`reviewWidgets.tsx`, `monthWidgets.tsx`) are edited with the same Library and Inspector. Finish sets `reviewed` on the week's or the month's plan, which `WeekList.tsx` lists
them by. Each weekly review reads the one before it: the last question's answer comes back with whether
it was done (`answers.followed`), and an area's empty goal shows last week's next. A week belongs to the
month its Thursday is in (`weeksOfMonth`), and the monthly review is written from its weeks: their
reviews side by side, a habit calendar, numbers by week, the rotation check, and the goals and cycles
of the month to come (`MonthPlan.goals`, shown on that month's weekly creative cards).
Nothing about it is fixed in the code: the areas, the week cycles (chosen by hand each week), the numbers,
the kinds of fast, the icon tasks, the block templates, the log lists and every layout are one `dailySetup`
record, and `defaultSetup` is only where a vault starts. The notebook's layouts are a record of their own
(`journalLayouts`): a vault from before it shows the setup's old ones put on the new pages (`notebook.ts`),
and the setup keeps those untouched. Changes made on a page wait in a draft
(`layoutDraft`, in memory) until Save asks, as a calendar does about a repeating event, whether they are
for *only this page* (a layout kept for that day alone, `withPageLayout`) or *this and all future pages*
(`withLayoutFrom`, which also carries the changes into layouts saved for later days, field by field,
keeping what those days changed for themselves). Earlier pages are never touched. The reviews' layouts
are dated the same way (`reviewLayouts` by a week's Monday, `monthLayouts` by a month's first day; the
layout functions take the page's `PageKind`), so a review from before a change reads as it was written.
`setup.review` repeats the newest weekly layout for a tab still running the app from before that. A block follows its
template until its page changes its tasks, which then become its own (`config.contents`). Only the
Library's Templates section (a template's editor, opened over the list) changes a template, and deleting one leaves its blocks as they were. Up to 1024px wide the editing page shows one panel at a time (`data-panel` on `.lb-daily`); on a phone the panels are a sheet over the page, opened from a fixed edit bar (`.lb-daily-dock`), and widgets are selected on a tap, not a touch, so scrolling doesn't select. The setup, a page per day (`dailyPages`, by date) and a plan
per week (`dailyWeeks`, by Monday) and a plan per month (`dailyMonths`, by its first day) are vault data, saved as the feeds' are. Food photos are content-addressed
files like a board's pictures, so both clean-ups that delete unused files read the daily pages too
(`boards/deleteBoard.ts`, the server's `gc.ts`). The daily pick draws from any item source with a seed
of the date, so every device draws the same, and files its stamps on a board through the kit's
`ItemStamps.stamp` (`itemMarks.ts`), which the randomizer implements, so neither imports the other. The fasting timer
(DARK-20, `fasting.ts`) keeps a fast on the page of the day it was started (`DayPage.fast`, its start
and end in milliseconds), and a later page shows one still running into it (`shownFast`, a week back at
most). Its ring follows the fasting app's (github.com/caspar000/fasting-app): the zones' colours by the
hour, a lap per goal or per day, drawn as conic gradients masked to a ring so it scales with its cell.

## Nodes & extensions

The live node types ship as extensions — each a bag of node definitions the app registers at startup
and the user can toggle in **Settings → Extensions**:

| Extension | Node | What it holds | Toolbar |
|---|---|---|---|
| **Markdown Notes** (`@lifeboard/note-markdown`) | `node.markdown` | Markdown with Obsidian-style live preview. Grows with its content. | <kbd>m</kbd> |
| **Tables & Views** (in node-kit) | `node.table` | One card, four views of the same question: a table (grouping, filters, totals), one big number, a kanban, or a calendar. The last two *arrange the real cards on your board* — drop a sticky in a lane and it takes that status; set the status anywhere and it walks into the lane by itself. | — |
| **Books** (`@lifeboard/book-reader`) | `node.book`, `node.quote` | A dropped PDF/EPUB/MOBI/FB2/CBZ/CBR as a cover card, a full-screen reader that remembers its place — its whole bar on single keys (<kbd>t</kbd> contents, <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> layout, <kbd>c</kbd>/<kbd>⇧c</kbd> clip, <kbd>,</kbd> settings) — and passages taken out of it as quote cards linked back to the page. | — |
| **Dice** (`@lifeboard/dice`) | `node.roll` | A tray down the edge of the canvas. Click `d6` twice and a `d12` and your cursor is holding `2d6 + 1d12`; click the board and real polyhedra tumble and settle *on the paper*, in 3D, where you dropped them. Or type `> roll 2d20 + 10` into ⌘K. A roll leaves nothing behind unless you ask it to — then it lands as a card whose total is a property. | — |
| **Syllabus** (`@lifeboard/syllabus`) | `node.skillItem`, `node.track`, `node.upNext` | One syllabus in your vault (entries, their works, and tracks that order them), shown on any board as a list, Up next or a card, so a tick anywhere is a tick everywhere. A tick records the day and puts nothing on the board (DARK-14 stopped filing a write-up note beside it): a work ticked counts as done everywhere, and fills the skill nodes it is tagged to. The list is the whole outline in reading order, folding each entry to its works, with a search that opens the entries whose works match. An entry can hold entries of its own, so one list has sections (the music production syllabus is one list with a section per branch); a tree draws the entries at their skill nodes and leaves the sections out. Ranking a work on a Ranking Tiers card ticks it (`rankedTick.ts`, by id from a syllabus track, else by title and creator). With skill trees on, a tree can be made from a syllabus (the tree its file came with, or a path of its entries lit in any order), its entries are drawn in a tree and its works ticked fill and light the nodes they are tagged to (`buildIndex`: a work done is evidence, written up or not). Its Settings page lists every syllabus in the vault, to rename, pause, add or remove (with the trees made from it), and their entries, to rename, reorder, add or remove. A whole syllabus imports from YAML as a dashed draft: a list per track and nothing else (a tree in the file waits with the syllabus until one is made from it), and a bar over the board to Confirm or Discard it. None is built in: [`syllabi/`](syllabi) holds Adler's 137-entry list, /mu/core's 1111 recordings, and the film, theatre and games trees (151 entries, directors with their films; 138, playwrights, practitioners and stagecraft; 122, studios and designers with their games; Russian and Georgian people and works under their own names), a balisong tree whose first five modules have exercises for Practice, and an Art tree for Practice (`art.yaml`: 31 areas of drawing and painting, 2,699 skills with one exercise each and what its four answers mean, 14 modules, and a list that cites 86 books by page), each a file to drop on a board. A work can carry a `cover` (an `https:` link, or a path the web app serves); /mu/core's albums all have one, from Deezer or the Cover Art Archive where they have the album and otherwise cut from the chart into `apps/web/public/covers/mucore/` (`syllabi/mucore_covers.py` writes both). The syllabus is a source for the randomizer too (`randomizerSource.ts`): any track's works, an album as album, artist and year on its cover. See [`docs/skill-tree-plan.md`](docs/skill-tree-plan.md). | — |
| **Skill trees** (`@lifeboard/skill-tree`) | `node.skill`, `node.skillTree`, `node.skillEntry` | Constellations of skill nodes that light up as their requirements are met: other nodes unlocked (`node:`, the nodes it grows from, a line drawn from each; `needs:`, nodes it also waits for with no line, so a tree with locks across its branches still draws as a tree), a tick by hand, or what another extension teaches them (the syllabus adds items done and works ticked, through `sources.ts`). Trees live in the vault and come into it only when made, in its Settings page or ⌘K: from a syllabus, several under a shared root, or empty; one command takes a tree off the open board and leaves it in the vault, another deletes it from the vault and every board. Each board shows a view of a tree from a root you pick, laid out as a maze of hexagons and drawn as bubbles joined by lines or as a map of coloured territories (Settings or ⌘K, per device), and trees hang from other trees' nodes. Mastery, built in its Settings page, is you, your pillars and every tree hung under them (one tree can hang under several), each pillar listing its trees beneath it. A tree made from one syllabus goes by that syllabus's name. | — |
| **Zettelkasten** (`@lifeboard/zettelkasten`) | `node.zettel`, `node.zettelSource`, `node.zettelIndex`, `node.zettelRef` | A box of index cards in the order you put them, as Luhmann kept his. A box is a board of its own (*New box*), holding its cards and nothing else. Each note takes its number from where you write it: behind the card in front it continues that card's line (25a, then 25b), or branches off it when the line already goes on (25a1). It opens on the stack, the front card with the next ones peeking out behind it, flipped through by scroll, swipe or arrow keys; Notes link to each other with `[[25a]]` in the text or the card's **+**, which also files a note under a keyword and cites a source; a card shows who links to it. The index at the front lists the keywords, the sources (c1, c2…) sit at the back. The chain view reads a note's train of thought down the middle with the notes it links to beside it, and turns the path along a link when one is clicked. The graph draws the box as dots joined by order and by links, laid out by `d3-force` in a chunk of its own. The agent gets operations of its own (`zettelkasten.box.read`, `zettelkasten.note.place`, `.link`, `.file`, `.cite`…), by the same rules. A book or quote on any board has *Cite in a box…*, which makes it a source in the box you pick (or finds the one there). A note can be shown on any other board (*Put on a board…*, or copy and paste): it stays in its box, followed live and written through while the box is mounted (the board bridge's new `mount` opens it in a tab behind). *Table* lays every card out, a column per top-level note. Notes never move, and a deleted note's number is never given out again. See [`docs/zettelkasten-plan.md`](docs/zettelkasten-plan.md). | — |
| **Feeds** (`@lifeboard/feeds`) | `node.feed` | YouTube channels and RSS feeds in one card, newest first, filed under categories you make: chips across the top show everything or one category. Sources, categories and what you've watched live in your vault, each a board's (DARK-14): every card on that board agrees, and another board has its own. Those from before are copied to each board with a feed card as it opens (`claimFeeds`), and a feed several boards follow is read once for all (`refresh.ts`). A video opens on YouTube in a new tab (or plays in the card) and is marked watched; its dot marks it by hand. Open cards read their sources every quarter of an hour through the server (`apps/server/src/externalText.ts`, since YouTube sends no CORS headers), which refuses any address that isn't on the internet. Each platform is a provider (`providers/registry.ts`); Reddit and X are listed as coming soon. Feeds is also a source for the randomizer (`randomizerSource.ts`): a board's feeds, or one of its categories, never one channel alone. | — |
| **Randomizer** (`@lifeboard/randomizer`) | `node.randomizer` | A card that picks at random from whatever it is given, and waits for that until it has it: a list typed into it (double-click, one per line, anything at all) or another extension's source, such as a feed's videos or a syllabus's works (/mu/core's albums). Sources are the kit's (`registerItemSource`, `node-kit/src/itemSources.ts`), so the card never imports one and no source needs the randomizer: any extension offers lists there and any card reads them, and turning one off leaves the rest working. A card can shuffle several sources as one list: their keys share the `source` string, one to a line, and an item in more than one is in the shuffle once (`itemsFrom`). A source's entries can carry weights (a weighted ranking's), and then the draw goes by them. Shuffle flips the cover like a departure board, a clack per flap, longer the longer the list but never past five seconds, and the title rattles through letter tiles to the pick. Stamp what you have heard, seen or read: Liked and Disliked leave the shuffle, Unsure stays, each a dated postmark on the cover. Where a shuffle lands costs no undo entry; a stamp is an ordinary edit. A source's items are stored on the card only once stamped or given a cover. Everything stamped is also kept in the vault (`stamped.ts`, kept up from each board a randomizer is open on), each stamp on the board it was given on (DARK-14), and offered as a source on that board, a list per source and stamp: Liked on /mu/core, Unsure on /mu/core. The global lists from before (Everything I liked) are gone: a randomizer, ranking or backlog set to one is moved onto its board's list of everything stamped there, as the board opens (`scopeToBoard`). A stamp a ranking's tier gives is filed under the ranking's own card key and its board (`stampOutside`), and every randomizer card on that board counts it among its own (`withRankings`): out of the shuffle when it is Liked or Disliked, on the cover, never stored on the card. Two stamps of one day go by when each was given (`at`). A card drawing from a ranking leaves those stamps out (`ItemSource.ranked`): its items are ranked on purpose. Stamps are postmarks 80% of the cover. The window is square unless the card is set to another shape (`aspect`, DARK-13), and a cover still loading shows a placeholder, never the last picture. | — |
| **Ranking Tiers** (`@lifeboard/ranking-tiers`) | `node.ranking` | The items of any source sorted into tiers you name ("Heavy rotation" to "Rarely" by default, each with a colour and an icon; Settings changes what new cards start with). What you stamped on a randomizer (Liked, Unsure, Disliked) and haven't put in a tier waits in a rank queue, newest first, with a switch per stamp for what it shows (`splitUnranked`); the never stamped are in an Unranked block above it, closed to one line or open with a search. Each tier can give the covers put in it a stamp (`Tier.stamp`, none until you set it), and dropping a cover back on Unranked takes back the stamp the ranking gave. An item put in its first tier is announced to the other extensions (`itemRanked`). Every change a card makes to its ranking, with the stamp and the syllabus tick that came with it, is a step on its board's undo stack (`changeRanking`, `Editor.recordOutside`). Each tier takes a background, a border and an icon from its ⋯ menu (`tierLook.tsx`). The card draws as banded rows of same-size covers that wrap, or as a bookcase (`ShelfView.tsx`, DARK-14 design 1A): a shelf a tier with a brass nameplate, the queue as a record crate on top, a full shelf folding into a "+N" stack. Covers dragged or moved with the arrow keys. Any one tier is offered to the board's randomizers; with weighted shuffle on, each tier has a weight (a die, 1 to 5), its odds and a bar of its share, and the whole ranking is offered too, its entries carrying those weights. Rankings are vault data (`rankings`), each a board's (`boardId`, claimed by the board showing it when it opens); the card holds only its ranking's id. Each ranking chooses its covers' shape and stamp badges. | — |
| **Journal** (`packages/journal`) | — | A notebook beside the boards (sidebar → Journal): quests and errands, two pages a day, weekly and monthly reviews, and your life in weeks, with paper to write on, draw on and tape pictures to. Its Settings page holds the areas you rotate through, the week cycles made of them, the numbers you track and the review day. | — |
| **Practice** (`@lifeboard/practice`) | — | The skills on your trees as things to do (sidebar → Learning → Practice, or a board's Learning panel for its own trees): sets that you grade or count (reps, seconds, metres, with a weight or whatever else you fill in) and that earn XP and ranks from Iron to Diamond, warm-ups, circuits and a rest clock, routines from the syllabus or your own, free practice, a monthly check-up, one log you can correct, and a window per skill, opened by clicking its node (a double-click opens the node's menu), with its exercises, sources, notes and recordings. It never reminds you and never says something is due. Its Settings page holds the trees you practise and every number behind the XP. | — |
| **Character** (`@lifeboard/character`) | — | You as a character sheet (sidebar → Character): each area of your life as a letter from E to SSS on one chart, in groups you choose. Results (lifts, runs, a jump, the scale, a chess rating) are compared with published tables named on the page, and everything else goes by the skill trees you connect. | — |
| **Library** (`@lifeboard/library`) | — | Books, videos, saved articles and paper books (sidebar → Learning → Library, or a board's Learning panel for its own sources). Each opens at the pages or seconds that teach a skill, by your links and by what your syllabi already cite. A book on a board goes in without uploading it again (`boardBooks.ts`): the card and the source name the same stored file. | — |
| **Flashcards** (`@lifeboard/recall`) | — | Questions for the skills you practise (sidebar → Learning → Flashcards, or a board's Learning panel for its own skills). You write the answer, it is checked idea by idea, and you grade it. A quiz of a theory skill's cards makes the skill known. Nothing is ever due. A tree's cards can be imported from a JSON file (⌘K → *Import flashcards from a file…*). | — |
| **New Field** (`@lifeboard/fields`) | — | A skill tree for a new field, drafted by the agent from your sources or written by you (sidebar → Learning → New Field). You approve the areas, then the skills of one area at a time. What no source backs is marked. | — |
| **Slides and Mind Maps** (`@lifeboard/study-boards`) | Topic | Slides are frames, and Present shows them one at a time. A mind map grows both ways from its middle, folds, and links its topics to pages and skills. Made by the agent, or by hand from ⌘K or a skill's window. | — |
| **Backlog** (`@lifeboard/backlog`) | `node.backlog` | Media you mean to get to, from anywhere: typed, a cover dragged from another card (the kit's `setDraggedItem`), or a whole source kept as one collection, a square stack the size of an album, listing what the source holds now. A syllabus track's card dropped on it adds its track (`ItemSource.fromShape`, the node's `drop` spec) and goes back where it was. A backlog set to Music or Film (`media`) searches online from its + (`lookup.ts`, through `NetworkBridge`, no API keys): albums in iTunes and MusicBrainz, which answer a browser themselves, and Deezer through the server's text proxy; films in Wikidata (its search matches a title in any language) with the poster from the film's Wikipedia article. MusicBrainz turns away about half its callers when busy, so it is tried up to four times, a second apart, and results show as each service answers. Each backlog is a source itself, collections opened out. Vault data (`backlogs`), each a board's (DARK-14): only cards on its board are offered it. | — |
| **Lists** (`@lifeboard/lists`) | `node.list` | What there is to choose from, where a backlog is what you chose. A list is a line in the vault (`savedLists`: a name, a filter and where its items are, `model.ts`), never the items, so its length doesn't matter. The items are either a list the server keeps or a file in the asset store made from a paste or a CSV (`parse.ts`, `own.ts`), which the server's `gc.ts` knows to keep. Both come as the same index and rows (`format.ts`: fields, their options, pictures), so filtering, searching and drawing have one implementation and no code about any one list. A filtered version is a second record over the same items. The server's side is `apps/server/src/lists.ts`, which fetches a list on the first request for it, keeps a gzipped file per option of its first field under `<data dir>/lists`, and renews it after a month. A new one is one more `ListMaker`; the one there is now is `launchbox.ts`, every game in LaunchBox's database, whose zip a browser can't read itself. Lists belong to the vault, not a board, and each is a source for backlogs, randomizers and rankings; a List card dropped on a backlog adds its list. | — |

Turning an extension off removes its tools, menu entries and shortcuts; **its shapes stay on your
boards and keep rendering**, because enablement hides types from creation UI without ever touching
the schema. Any shape — ours or tldraw's — can carry typed properties (`price: ₾2399`); a view's *rows*
are pure derivations, computed from the board and never written back to it, so undo history stays clean
and there are no feedback loops. A kanban or a calendar additionally writes **position** — it stands
your real cards in its lanes — under one rule that keeps that safe: position is an *output* of a view
and never an input to one, so membership is always the query's answer and never what a shape overlaps.
See `docs/views-plan.md`.

A shape's properties show on a **property card** that hangs below it, never inside it. The card
follows the shape but isn't part of its geometry: arrows, snapping and the selection box ignore it,
and only kanban and calendar lanes leave room for it. Each shape's card is in one of two modes,
toggled with `⌥⇧P`, ⌘K or the context menu: *display* (badges, a value-only line, chips, bars)
or *source* (every property with its name). A node can have its own layout instead of the
automatic one: rows of left, centre and right slots holding properties (as text, badges, chips, an
icon, a bar, stars or a checkbox), tables, separators and labels. "Edit card layout…" on the shape's
menu opens the properties panel's Display tab, where you build one by hand, or "Edit as YAML" for
longer ones; the card follows as you edit. Select several cards with the same layout and they change
together. Every card owns its layout: save one under a name (saved layouts belong to the board) and apply
it to a selection, mark it *Auto* so every card on the board with exactly the properties of the card it
was saved from gets it, now and whenever another card comes to have them, copy and paste a card's layout from the right-click menu, or apply it to every
card on the board with exactly the same properties ("Apply to matching"), and each card gets a copy. An agent reads and writes layouts as the same YAML (`property.layout`, `property.set-layout`).
See `docs/property-display-plan.md`.

One core type ships outside any extension: `node.boardEmbed`, a board shown inside another (see
**Boards inside boards** above). It can't be turned off.

Two legacy types (`node.item`, `node.rollup`) remain registered but hidden: store migrations rewrite
them into notes-with-properties and tables the first time an old board loads.

## Layout

```
apps/web/                 the app (Vite + React 19 + TS strict, PWA)
  src/app/                routing, home screen (sidebar + card grid)
  src/app/settings/       the settings page: its rail of tabs, and the extension pages under one
  src/app/help/           the help page: sections.tsx is the whole contents, one file per section
  src/agent/              the agent bridge: wire protocol, board capability, prefs, the socket, chat
  src/app/AgentPanel.tsx  the agent panel — the transcript and composer down the right-hand side
  vite/agentHost.ts       dev-server plugin that starts the agent host, so the panel needs no setup
  src/app/boardLook/      a board's colour and icon: the badge, the picker, the icon catalogue
  src/app/appCommands.ts  the app's own commands — where ⌘K's app and canvas verbs are registered
  src/app/CommandPalette.tsx  ⌘K, as a view over the command registry
  src/boards/             board index, delete sequencing, first-run demo
  src/canvas/             <Board> wrapper, dotted paper, toolbar, selection toolbar, debug badge
  src/canvas/insertNode.ts  placing a node, + the "Add <node>" commands generated from the registry
  src/extensions.ts       the composition root — which extensions this build ships, and their toggles
  src/platform/           PlatformAdapter: storage, files and outbound requests, behind one interface
  src/persistence/        asset store, downscaling, thumbnails, backup zip, tldraw-internals wrapper
packages/node-kit/        @lifeboard/node-kit — the smart-node system (the SDK)
  src/registry.tsx        NodeDefinition + registry + createNodeShapeUtil  ← the load-bearing seam
  src/commands.ts         Command + registry — every command surface reads this one table
  src/operations.ts       Operation + registry — the parameterised table agents drive the app through
  src/extensions.ts       Extension: the unit the app composes, users toggle, and plugins ship as
  src/fields.ts           field types, coercion, currency formatting
  src/facts.ts            the "what data does this node expose" contract
  src/itemSources.ts      lists any extension offers and any card reads: a feed, a syllabus track, a backlog
  src/nodes/*/            item, rollup (legacy, schema-only), table (+ its extension)
packages/note-markdown/   @lifeboard/note-markdown — the markdown note, as a default extension
packages/book-reader/     @lifeboard/book-reader — books & quotes: import, reader, Open Library
packages/dice/            @lifeboard/dice — the dice tray, and the 3D roll (three.js + cannon-es)
packages/skill-tree/      @lifeboard/skill-tree — skill trees, and the sources other extensions feed them through
packages/syllabus/        @lifeboard/syllabus — syllabus items, tracks, Up next, YAML import; a source for skill trees
packages/zettelkasten/    @lifeboard/zettelkasten — a Zettelkasten box: Luhmann's ids, the stack, the table layout, links and the index, the chain, the graph
packages/feeds/           @lifeboard/feeds — YouTube and RSS feeds in a card, your own categories, a provider per platform
  src/three/               the roll: solids, physics, keyframes, the scene. Loaded on first throw only
packages/journal/         @lifeboard/journal — the notebook: quests.ts and model.ts are the data and its rules, the rest the screens
packages/practice/        @lifeboard/practice — rules.ts works out every skill from the log, plan.ts fills in a routine, session.ts runs one, assess.ts tests an area, the rest the screens
packages/character/       @lifeboard/character — tables.ts and measures.ts compare a result with others, model.ts turns that into a score, standing.ts works out each attribute, the rest the screens
packages/library/         @lifeboard/library — places.ts finds where each skill is taught, add.ts takes in files, videos and articles, the rest the screens
packages/recall/          @lifeboard/recall — flashcards: check.ts reads an answer, run.ts goes through cards, quiz.ts makes theory known, the rest the screens
packages/fields/          @lifeboard/fields — new fields: draft.ts is the draft, operations.ts what the agent may write in it, plant.ts makes the tree, the rest the screens
packages/study-boards/    @lifeboard/study-boards — slides.ts draws a deck, topics/ is the mind map: map.ts on the board, layout.ts where each topic stands
packages/randomizer/      @lifeboard/randomizer — the randomizer card: lists, the split-flap shuffle and its sounds, stamps
packages/ranking-tiers/   @lifeboard/ranking-tiers — tiers for any source's items, weighted for a randomizer if you want
packages/backlog/         @lifeboard/backlog — one card gathering media from any source, and a source itself
packages/lists/           @lifeboard/lists — long lists to choose from, the server's or your own, and the format they share with the server
packages/mcp-server/      @lifeboard/mcp-server — the MCP server agents connect to (Node, not bundled)
packages/agent-host/      @lifeboard/agent-host — runs Claude Code, Codex or OpenCode behind the in-app agent panel
apps/server/              @lifeboard/server — the self-hosted server: login, board index, live sync rooms
apps/desktop/             @lifeboard/desktop — the Mac app: an Electron window on the server's own page
syllabi/                  syllabus YAML to drop on a board, and the scripts that write film, theatre and games, and /mu/core's covers
packages/schema/          @lifeboard/schema — the shipped extensions and the board schema app and server share
packages/canvas-editor/   @lifeboard/canvas-editor — fork of tldraw 2.0.0-alpha.19's editor (Apache-2.0, see NOTICE)
packages/canvas/          @lifeboard/canvas — the fork's shapes, tools and UI
packages/canvas-assets/   @lifeboard/canvas-assets — the fork's icons, fonts and translations
apps/canvas-lab/          the fork on its own, where each phase of docs/canvas-fork-plan.md is checked
deploy/darkroomlab/       the stack that runs apps/server on the Hetzner box (Arcane + Caddy)
docs/canvas-fork-plan.md  the fork's plan, phase by phase, with what was built
docs/fork-parity.md       what the fork has and lacks against tldraw 5
docs/tldraw-api-notes.md  the tldraw API surface the app was written against (5.5.2)
```

`node-kit` is a package, not a folder, because it is exactly the code that becomes the plugin SDK,
gets reused by a future sync server for schema/validation, and runs unchanged outside a browser.
`note-markdown` is the first extension extracted through that SDK: it reaches the host only through
node-kit's public barrel, which is what proves the SDK surface is sufficient for an extension
written outside the host.

## How extensions work

An `Extension` is a named bag of contributions — node definitions, and optionally commands — with
an id, a display name, an icon and a version for the Settings card:

- **Composing.** `apps/web/src/extensions.ts` is the composition root: one `registerExtension` line
  per extension this build ships. `Board.tsx` imports it first, so the registry is populated before
  any module reads it at module scope.
- **Toggling.** Settings is a rail of tabs (Obsidian's shape), one of which is Extensions: a card
  per extension with a switch, and each card opens the extension's own page — long description, the
  switch again, and a "what it adds" list *derived from the manifest* (node types, commands, agent
  operations, file types it opens, context-menu actions), so a third-party extension gets the same
  page for free.
  Off means *stop offering*: the node picker's tile, context-menu entry and shortcut disappear — live, no
  board remount — but the extension's shape types stay registered with the schema, so existing
  boards keep opening and its shapes keep rendering. The disabled set persists in localStorage.
- **Reactivity.** The registry owns its own tiny store (`subscribeToNodeDefinitions` +
  `useSyncExternalStore`), deliberately not a tldraw atom: under Vite's dev prebundling the SDK and
  the app can hold two copies of tldraw's signal library, and dependency tracking never crosses
  that boundary.
- **Writing one.** A new package with a `NodeDefinition` (props validators, migrations from v1, a
  component, an icon, optionally a `kbd` letter), wrapped in an `Extension`, plus a
  `TLGlobalShapePropsMap` augmentation for its type. Everything else — shape util, tool, its tile in
  the dock's node picker, menus, properties, tables — follows from the registry.
- **Chrome, not only content.** An extension can also contribute a `CanvasOverlay` — a component the
  board renders in tldraw's `InFrontOfTheCanvas` slot, above the shapes. That is how the dice tray
  exists at all, and it is what an extension needs to put a *control* on the canvas rather than a shape
  on it. Same enablement rule as everything else: switching the extension off takes the overlay off
  screen live, with no board remount. An overlay takes no props on purpose — it reads the editor from
  context and its own state from its own module — so the seam cannot grow a field per feature. It must
  also not put a hit-target over the board: `InFrontOfTheCanvas` is a *sibling* of `.tl-canvas`, which
  is where tldraw binds its wheel gesture, so a transparent layer there silently breaks pan and zoom
  (see `packages/dice/src/DiceOverlay.tsx`, which claims its click from a capture-phase `window`
  listener for exactly this reason).
- **A kind of board, not only things on one.** `Extension.boardKinds` lets an extension say what a
  board *is*: a Zettelkasten box has its own dock in place of the drawing tools, holds only its own
  shape types, and keeps other extensions' overlays off it (node-kit's `boardKinds.ts`). What makes a
  board one is written into its own document record by the kind's `create`, so it travels with the
  board; the board index and the server's `boards` table know nothing of kinds. The app makes one
  as an ordinary board and hands the kind its editor on the first open (`boards/pendingKind.ts`), and
  `holdBoardToKind` puts a drawing tool back to Select and takes a disallowed shape off as this device
  makes it, whichever door it came through. Switching the extension off makes its boards ordinary.
- **Records of its own.** `Extension.stores` names stores of records an extension keeps outside any board
  (`extensionStore('ext.<extension>.<store>', read)`, node-kit's `stores.ts`). The app does the rest
  (`app/extensionStores.ts`): a copy in IndexedDB, each change sent to the vault by the records it
  touched, unsent changes kept and sent again, other tabs kept in step, and the files a record names as
  `asset:<hash>` kept from the clean-up. The server takes any key of that form, so a new store needs no
  change there. Two devices that both wrote offline keep both.
- **Panels beside a board.** `Extension.panels` open in the agent panel's place, about the board in front
  (node-kit's `panels.ts`). A panel says which boards it has something for (`shows`), and the panels of one
  `group` share a round button and a frame. `openPanel(id, path)` opens one, and gives `false` on a board
  that has no use for it, so a link can fall back to the extension's page. Each keeps its place per board.
- **Windows over the app.** `Extension.windows` are panels that stay while you move between boards and
  pages (`openWindow(id, params)`, node-kit's `windows.ts`): `side` is docked at the right like the agent
  panel, and the board makes room for it. `wide` covers most of the app. Either can be minimised to a bar. The app draws the frame
  (`app/ExtensionWindows.tsx`), and closes it when the extension is switched off.
- **Additions to the text editors.** `Extension.textExtensions` hands TipTap extensions to every text
  editor the board draws (stickies, text, labels), collected once when a board opens, since swapping a
  text editor's extensions tears it down under the caret. That is how a box's cards get their `[[`
  menu. Such an addition must decide for itself which shapes it applies to and must add no schema: a
  box writes its links as plain `[[25a]]` text, as `{…}` expressions are written, so search, export and
  copy carry them, and a board without the extension still reads.

## An extension's own settings

Everything on an extension's page in Settings is *derived* from its manifest — what it adds, what
happens if you turn it off — which is the point of the manifest being the unit of packaging. But an
extension with preferences of its own had nowhere to put them, and "add a tab to the app's Settings" is
not something a runtime-loaded plugin can be allowed to do.

`Extension.settings` is the seam: the host owns the page, the extension owns one panel on it, rendered
above the derived sections because a setting is something you came to change and a contribution list is
something you came to read. Dice is the first user — colour, colourful dice with a per-die override,
edges, and whether a roll leaves a card behind. Its preferences live *outside* the lazily-loaded 3D
chunk so the panel needs no three.js, and the numerals are deliberately **not** a setting: `inkOn` picks
light or dark from the body's luminance, because a dark die with dark numbers is unreadable in a way
choosing could only get wrong.

## Commands that take an argument

`Command` is a *button*: `run(ctx)` with no arguments, which is what lets every surface render one
without knowing what it does. Some verbs genuinely take an argument, though, and the palette is where it
is already being typed — `> roll 2d20 + 10` is one string, and splitting it into a command and a prompt
would make it two interactions.

So there is a third table beside the commands and the operations: **`CommandSource`**
(`packages/node-kit/src/commands.ts`). Given the palette's query it returns however many ordinary
commands that query deserves — usually none. What varies is *how many commands exist*, not what a
command is, so keybindings still bind to commands, the Help page still lists what exists, and the
palette needs no notion of arguments at all. Extensions contribute them through
`Extension.commandSources`, under the same enablement rule as everything else. `Command` also gained
`hint` (secondary text) and `runnable` (shown, but inert), which is what lets `> roll` teach its own
syntax instead of answering with silence.

Worth knowing how this differs from an operation's **drill-in**: a drill-in collects declared
parameters one page at a time, which is right when the arguments are a known list. A source is right
when the argument is a *language* — dice notation is not a form.

## The dice roll

Two decisions carry the whole thing, and both are visible in `packages/dice/src/three/`.

**The random number comes first; the physics is theatre.** A face is drawn from `crypto.getRandomValues`
with rejection sampling (`% 20` over a byte is biased ~7% against rolling well, which is exactly the
number anyone using this cares about). Only then is the throw simulated — headlessly, to completion,
*before a frame is drawn* — and the die **renumbered** so that whichever face it happened to land on
carries the value already drawn. Nobody can tell, and three things fall out of it: the roll is provably
uniform rather than however cannon-es happens to be biased; a cocked die is discarded and re-thrown
invisibly rather than read at an angle; and `prefers-reduced-motion` is "skip the animation", not a
second code path with its own idea of what was rolled.

**Nothing simulates during playback.** The simulation records positions and orientations per tick, and
the render loop interpolates two of them. Forty dice cost the same per frame as one, and no dropped
frame can change where anything lands. The physics runs on the click; the animation is a recording.

The world is measured in **page units** and the camera's frustum comes from
`editor.getViewportPageBounds()` every frame, so the dice land where you released them, scale when you
zoom, and stay put when you pan — with no mapping code, because there is no mapping. The one flip
between page space (y down) and the scene (y up) lives in `three/space.ts`; read its comment before
touching a coordinate, because negating an axis is a *reflection* and renders the dice as though seen
from under the board. three.js and cannon-es are a **158 KB-gzip chunk loaded on the first throw** and
never before, which is the only reason the tray can be on by default.

One thing that is not obvious and cost a day: a cannon-es `ConvexPolyhedron` caches *world-space*
vertices on the shape, so sharing one between dice makes them collide against each other's geometry.
It presents as the numbers on the dice not matching the result card, worse with more dice — not as a
physics fault. Build a hull per body.

## The dice icons are the dice

`packages/dice/src/dieOutline.ts` projects the same vertex and face tables the rolling dice are built
from — keeping the silhouette and the visible creases — so the icon in the tray is a true picture of the
solid that rolls, and a die added later gets a correct icon without anyone drawing one. It pulls in no
three.js, which is what lets the tray, the palette, Settings and the result card share one component.
The numeral is centred and haloed so it stays readable over the facets and on a die of any colour, and
is dropped below 18px where it would only be a smudge.

## Agents (MCP)

A coding agent can drive a board — create boards, add nodes, set properties, draw relations, query
— through `@lifeboard/mcp-server`. Off by default; see that package's README for setup.

- **Two tables, not one.** A `Command` is a *button*: `run(ctx)` takes no arguments and returns
  nothing, which is right for a palette row and wrong for an agent. Operations
  (`packages/node-kit/src/operations.ts`) are its sibling — named parameters in, a structured answer
  out, a readable failure when something is wrong. `commandFromOperation` projects an operation onto
  a command, so capability both a person and an agent should have is authored once. An operation
  that *needs* arguments still projects: the command becomes a doorway, and ⌘K generates one
  question per required parameter from `ParamSpec` — its `choices` become rows, its `description`
  becomes the prompt. Which operations are worth a palette row is a curated list
  (`app/operationCommands.ts`); how they are *asked for* is generated.
- **The schema is generated.** `ParamSpec` declares arguments as data; the TypeScript type `run`
  receives *and* the JSON Schema the agent is shown both come from it, so they cannot drift.
- **It runs in the live editor.** The app connects out to the server (a tab cannot listen on a
  port), and operations act on the mounted tldraw editor — so the property sidecar, store
  migrations, auto-height and rendering all behave exactly as they do by hand, and you watch it
  happen. One `markHistoryStoppingPoint` per operation means ⌘Z takes an agent back one action at a
  time. `board.delete` is the exception and asks for confirmation: it is the only operation with no
  undo entry to return to.
- **Nothing is hardcoded.** The MCP server holds no list of tools — the tab reports what it offers
  and the server projects it, so an extension that contributes an operation contributes a tool.
- **It can see the board, not only read it.** `view.look` renders the board — everything, the
  viewport, the selection, or named shapes — and returns the pixels as an image content block beside
  the JSON (`OperationResult.images`). Coordinates cannot say what a photograph shows or whether a
  layout is aligned; this is the only thing that can. `view.selection` answers the other half of it:
  what the user is pointing at when they say "these ones".
- **It draws the board's own shapes too.** `node.insert` takes tldraw's `text`, `note`, `geo` and
  `frame` beside the registered node types (`packages/node-kit/src/nodes/native.ts`) — a small table
  of *how to create one*, deliberately not registry entries, since registering `text` there would
  replace tldraw's own shape util with an imitation of it.
- **You can watch it work.** Operations report what they touch to a presence channel
  (`agentPresence.ts`); the board draws a cursor there with the verb on it and rings the shapes
  involved (`canvas/AgentPresence.tsx`). node-kit owns the channel and the app owns the drawing, so
  the SDK stays free of the DOM.
- **Some changes ask first.** An operation with a `propose` (`skill.tree.change`, `skill.syllabus.change`, `practice.teach`, `practice.before`, `practice.unlog`, `practice.recount`, `practice.routine.change`, `character.result`, `character.connect`,
  `library.link`, `library.edit`…) says in words what it would do. Called by an agent it does nothing yet: the call is
  kept in the store `ext.lifeboard.proposals` (`node-kit/src/proposals.ts`) and runs when the person
  accepts it in *Changes from the agent* (`app/Proposals.tsx`). Node types whose shapes stand for vault data
  set `agentEdits`, so `node.update` and `node.delete` are not a way round it.
- **An import never deletes, so clearing up has its own tools.** `skill.syllabus.read` lists the vault's syllabi and
  what a rebuilt tree left behind, and `skill.syllabus.change` (`packages/syllabus/src/changeSyllabus.ts`) adds,
  changes and deletes syllabi, entries, exercises and modules, on a copy first so it can say what would happen.
  Practice is kept under node ids: `practice.move` puts it under another, and `practice.unlog`
  deletes lines of the log by day, skill or entry.
  A logged set keeps the minutes and the normal set its exercise had that day; `practice.recount` gives it the new ones.
- **Agent skills are instructions it opens when a task calls for them** (`node-kit/src/agentSkills.ts`,
  Settings → Agents). An extension brings one with `agentSkills` in its manifest, and a person writes their
  own. `agent.skill.open` names those that are on in its `liveDescription`, so an agent sees them in the tool
  list whatever version of the host it runs in. Each opening is kept with the message it was for.
  `agent.skill.write` is a proposal. A person's change to a built-in one is stored with a hash of the version
  it was made from, so an update of the app never overwrites it, and the page says when there is a newer one.
  Stores: `ext.lifeboard.agent-skills` and `ext.lifeboard.agent-skill-uses`.
- **It reads and looks at YouTube videos, and that part runs on the Mac.** `agent-host/src/hostBridge.ts` adds the
  host's own tools to the page's: `video.fetch`, `video.read` and `video.look` (`agent-host/src/video/`), on yt-dlp and
  ffmpeg from Homebrew. One request at a time, 12 seconds apart in the background, each video kept in
  `~/.lifeboard/agent/videos` and the queue with them. A refusal rests the Mac's own address for 15 minutes, then longer
  each time. Once the user has agreed (`video.vpn`), `routes.ts` meanwhile goes through Mullvad: `mullvad.ts` registers
  a device on the account the Mullvad app is logged in to and runs sing-box, a WireGuard client that needs no
  administrator, as a proxy on this Mac for the fetcher alone. The Mac's own routes, Tailscale included, are never
  touched, so don't replace it with `mullvad connect`. The key is in `~/.lifeboard/agent/mullvad.json`. While the
  tunnel is open the host sends `vpn` with the server, and the panel shows it (`AgentVpnChip.tsx`); its close button
  sends `vpn.stop`.
  A sheet of stills is one picture up to 1568 pixels wide, the times drawn by `stills.ts` because
  Homebrew's ffmpeg can't write text. Notes on videos are page operations, `skill.video.note` and `skill.video.notes`,
  kept in the vault (`ext.syllabus.video-notes`).
- **Long answers to an agent come in parts.** Claude puts a tool result that is too long in a file the in-app agent
  can't open. `pageOf` in node-kit cuts a list by its size, and the operation takes `from` and gives `next`.
- **It knows what else is open.** `agent/lookingAt.ts` adds a line for the extension page and each
  open window to every message, from their `agentContext`. An extension's `openLink` opens its own `#/`
  links from an answer over what is on screen, and its `answers` are buttons under each answer.
  A button of an extension's own can put a message in the chat (`agentAsker` in node-kit, null while no
  agent is ready).
- **Two connections.** The panel's agent and an agent of your own are separate WebSockets
  (`agent/bridge.ts`), so both can be on the board at once. Read-only holds for both.
- **Consent and reach.** Loopback only, token *and* `Origin` checked, off by default, with a
  read-only mode that withholds every operation that would change anything. See the package README
  for what each gate is actually worth.

## The note's live preview

Writing is the default action, so the note is worth understanding. The editor is **CodeMirror 6**
with our own live-preview decorations (`@lifeboard/note-markdown`, `livePreview.ts`): markdown
renders in place, and the raw syntax appears only on the lines the selection touches — hiding
markers under the caret would mean typing into characters you cannot see.

Two things about it are load-bearing:

- **The document is never transformed.** It stays the markdown string, byte for byte — which the
  property system, the table pipeline, backup export and the note's props migrations all rely on.
  Decorations are presentation only: marker characters are `Decoration.replace`d, delimited spans
  get a class, a task's `[ ]` becomes a real checkbox widget. (This is also why CodeMirror over a
  block editor: BlockSuite/Lexical/ProseMirror make markdown a lossy serialisation of their own
  document model.)
- **One editing session is one undo entry.** The session owns the text and commits to `props.md`
  once, so board-level undo never steps through keystrokes.

Display mode renders through `react-markdown` + GFM (no raw HTML — there is no injection surface to
sanitise), with `remark-breaks` so Enter always starts a visible new line.

## Bringing boards over from Apple Freeform

`apps/freeform-import` turns Freeform's boards into a Lifeboard backup. Import that in Settings →
Storage → Import backup; the boards arrive as copies beside the ones already there, and go up to your
server by themselves if you have one.

```sh
pnpm --filter @lifeboard/freeform-import convert -- --list                # what each board holds
pnpm --filter @lifeboard/freeform-import convert -- --out ~/Desktop/freeform.zip
pnpm --filter @lifeboard/freeform-import convert -- --board Moodboard     # only some boards
```

It reads a copy of Freeform's database and its files where they are, and changes nothing; quit
Freeform first. macOS keeps Freeform's folder private, so the terminal running it needs Full Disk
Access.

Freeform has no export of its own, so this reads its storage, a format worked out from the records
(`src/crdt.ts` describes it). Text keeps its size, bold, italic, underline, strikethrough, links,
lists and alignment; sticky notes keep their colour and fit their text as Freeform does; pictures
keep their crop; link cards keep their title, description and preview picture, kept as files so a
dead link still shows them; PDFs and epubs become books with a cover. A sticky wider than it is tall
becomes a pinned note, which takes any proportion. Drawings and lines are left out, and the report
says how many.

## Things worth knowing before you change something

**Adding a node type** means writing a `NodeDefinition`, wrapping it in an `Extension`, and adding
one `registerExtension` line to the composition root — nothing else. Shape util, canvas tool, its tile
in the dock's node picker, keyboard shortcut, context-menu entry, the Settings card and table
participation all follow from the registry. There is deliberately no per-node-type branching in the UI.

**Shift scales a node, no Shift resizes it** (DARK-7). Every node made by `createNodeShapeUtil` takes
a Shift-drag on a handle as a scale: the box and its content grow together, as a sticky note's do,
while a plain drag resizes and the content lays itself out again. The two compose: the content is laid
out at `w / scale` and drawn `scale` times over (`nodeScale.ts`), and auto-height multiplies what it
measures by the scale. The scale lives in the shape's meta (`lifeboard:scale`) rather than its props,
so no node type needed a migration and a node without it is at 1. It is a CSS transform, which the
GPU reader refuses, so a scaled node is drawn by the page. A node whose content is measured in the
board's own units opts out with `scalable: false` and only resizes: the table, whose kanban and
calendar stand real cards in lanes worked out from its `w` and `h`.

**An untitled board you leave untouched is deleted** (DARK-12). A board made with "New board" is
marked untouched in this device's store (`boards/untouchedBoards.ts`) until something is done to it: a
rename, a colour or icon, any change made in the page, or a change to its shapes, bindings, files or
comments that sync brings from another device. An edit undone still counts. Leaving it while marked, for another
board, home, settings or help, or by closing its tab, deletes it as the Delete button would, and a
reload keeps the mark (one key per board, `untouched:<id>`, so windows can't write back each other's
marks). `deleteIfUntouched` checks before it deletes, and again after reading the board: the mark,
nothing on the board, and the name and look it was made with, read from the server for a server board.
A server board then goes through `DELETE /api/boards/:id?ifUntouched`, which the server refuses (409)
unless the board was never renamed or changed by any device (its `updatedAt` is still its `createdAt`,
which every rename and room change moves past), is untitled with no look, and has nothing in its room,
checked and deleted in one step: an edit another device made, even one it put back, keeps it. Anything it can't check
keeps the board. Kinds of board, the demo, imports, an agent's boards and boards made on another device
are never marked. An e2e test that makes a board and leaves it before changing anything finds it gone:
`createBoard(page, name)` renames on the tab first, and `keepBoard(page)` puts something on it.

**Lists cards share are the kit's, not any extension's** (DARK-11). Feeds, the Syllabus, the
Randomizer's stamps, rankings and backlogs offer their lists through `registerItemSource`
(`node-kit/src/itemSources.ts`), and the randomizer, Ranking Tiers and Backlog read whatever is there.
No extension imports another, so any of them can be off, or missing, and the rest carry on. A source
made of sources (a backlog holding a ranking) reads them through `sourceEntries`, which gives a key
asked for again while it is being read nothing, so a list that holds itself can't loop. A cover dragged
from one card to another travels as the kit's `ITEM_DRAG_TYPE`. What one extension says about another's
items goes through the kit too (`node-kit/src/itemMarks.ts`, DARK-13): a ranking says an item was ranked
(`itemRanked`) and the syllabus reacts, and the randomizer says what an item's latest stamp is and takes
new ones (`registerItemStamps`) for a ranking's badges, filters and tiers. Rankings, backlogs and the stamped list
are vault data, saved as the feeds' are (`apps/web/src/app/vaultCache.ts`).

**A menu over a card says so** (DARK-13). A node is clipped to its box unless it is being edited, so a
menu a card opens near its bottom edge was cut off by it. A card with its own menu calls `useCardPopup`
(`node-kit/src/cardPopup.ts`) while it is open: the factory then stops clipping that node, the app's CSS
lifts it over the shapes around it, and the GPU layer leaves it to the page. The card and its menus
(marked `data-card-popup`) are also measured into the GPU scene's `lifted` boxes, so a shape the layer
would draw over them goes to the page too, on a board crowded enough for the layer to be up. A new card
with a menu or a popover of its own does the same, or its menu is clipped the way the ranking's tier
menu was.

**Shapes are drawn two ways** (docs/gpu-renderer-plan.md). The page draws them, as elements, until
more than 64 that the GPU could draw are on screen; then a WebGL2 layer above the shapes takes those
over (`auto`, the default; `?renderer=dom|gpu|auto` or `localStorage['lifeboard:renderer']` force one).
The GPU doesn't redraw a shape from its props: `toGpu` reads what its element shows back from the page
(`gpu/snapshots.ts`), and the reader refuses what it can't copy exactly, leaving that shape to the page.
So a new node type is GPU-drawn by default and costs nothing in looks if the reader gets it wrong,
only speed; `gpu: false` on its definition keeps it in the page. The rule that holds it together is
**parity**: `e2e/parity.spec.ts` screenshots boards both ways and fails past 0.07% of pixels differing
(0.6% at 25% zoom and below). It needs a real GPU, so it runs locally (`LB_PARITY=1`), not in CI.
Without WebGL2, on WebKit below pixel ratio 2, or with the context lost, the page draws everything.

**On a big board, shapes leave the page.** Past 2,000 shapes (`LEAVE_PAGE_ABOVE`), a shape whose util
says `canLeavePage` is unmounted, not just hidden, while it's off screen or the GPU draws it; each
mounted one costs some fifty kilobytes and eight elements. Only shapes that keep no state and draw from
their own record may (core shapes do; a node type opts in with `canLeavePage` on its definition, and a
shape whose text has a `{…}` never does). Whatever else a component draws from (a zoom past which it
looks different, a selection state) goes in `getRenderKey`, so the GPU's copy is read again when that
changes. Code that needs a shape's element asks for it with `requestShapeElement` and releases it;
`getShapeElement` gives the mounted ones without a page-wide query. Culling, the page's bounds and
"back to content" ask `editor._boundsIndex` rather than each shape's computeds, which is what lets a
shape off screen cost about 2 KB: anything that asks every shape on the board for its geometry undoes
that, so go through the index.

**What the GPU read is kept between sessions** (`gpu/snapshotCache.ts`), for shapes that can leave the
page, so a big board is read once rather than on every open. Each entry is keyed on the build, the
theme, the render key and the shape's record. A deploy starts over, but a change to the reader in the
dev server doesn't: bump `READER_VERSION` in `gpu/snapshots.ts`, or turn the cache off with
`localStorage['lifeboard:gpu-cache'] = 'off'`. Pictures are kept as recipes (`gpu/recipes.ts`), plain
data drawn by `drawRecipe`, so a new kind of picture needs a recipe or it's read again every time.
Whatever changes many shapes' snapshots at once does it in one `transact`: the scene goes through every
shape near the screen when one changes, so 20,000 sets one at a time took half a minute.

**The GPU layer draws once a frame**, from a `ResizeObserver` (`gpu/GpuLayer.tsx`): after the frame's
animation callbacks and layout, before it paints. Drawing on every change queued a frame on the GPU
per input event once it fell behind, and putting a draw off to the next animation frame left the layer
a frame behind changes made in one (the reader hands shapes over from one). How far the shapes around
the screen are from being drawn by it is `getGpuSnapshots(editor).readiness` and
`getGpuScene(editor).picturesLeft`; the board's "Preparing board" pill (`canvas/BoardPreparingPill.tsx`)
shows them, and is the quickest way to tell a slow pan on an unprepared board from a slow one on a
ready board.

**Work behind the user is paced, and a pause is measured before it is fixed** (docs/performance-plan.md,
phase 7). Anything that isn't an answer to the user's last input runs through canvas-editor's
`backgroundWork.ts`: a few milliseconds a task (`backgroundPace`), none while they are doing something,
and a step that can't be split waits for a quiet moment (`whenQuiet`). A board's preview is drawn this
way: its shapes copied one after another (`TLSvgOptions.pace`), the redraw in the other theme and the
SVG becoming pixels each when the user has stopped for 2.5 s, and given up the moment its board comes
on screen (`saveBoardThumbnail`'s `signal`). New background work goes the same way, or it becomes the
next pause someone feels while typing.

**A board's shapes come onto the page in turns** (`Pacing` in canvas-editor's `shapeElements.ts`). What
is on screen mounts with the board, up to 80 shapes in that task; the rest follow a frame's worth at a
time, the ones off screen only while the user is still. A board that isn't big still ends up with every
shape mounted, so a pan finds them there. A board hidden behind another tab for 20 s lets go of its
shapes off screen that can leave the page (`canLeavePage`) and takes them back when shown, so eight
open boards don't each hold every shape. Code that needs an element right after a board opens asks for
it (`requestShapeElement`), as on a big board. `localStorage['lifeboard:paced-mount'] = 'off'` mounts
everything at once.

**The GPU layer stands by on a board that could want it** (`GpuScene.standby`): in the page, hidden,
its shaders linked by the browser off the page's thread, so the zoom out that brings it up doesn't wait
130–270 ms for them. And `auto` counts the shapes on the screen itself, not the ones culling keeps:
while the camera moves that is four times as many, which brought the layer up on the first wheel event
of every pan across a board of thirty shapes on screen.

**A board is drawn again only for its own changes.** The shell draws on every tab switch and palette
key; `BoardSlot` (app/App.tsx) and the memoised `BoardCanvas` keep that from reaching the boards, whose
props are the same from one render to the next (`onEditor` is one function for the whole session). A
server board's count of unsent edits moves twice per keystroke and goes to its status pill through a
signal, not through the board. Passing a board a prop that is new on every render undoes this: check
with the React profiler that typing a letter draws the note and nothing else.

**⌘⇧K is ⌘K with `>` already typed** — one command (`view.palette.commands`) rather than a special
case, so it is rebindable like every other key. The palette's open state is its *seed*, not a boolean,
which is what lets the second key switch an already-open palette into command mode instead of closing
it.

**⌘K has four modes**, one prefix apart: boards by default, `>` for commands, `@` to find a shape
on the open board by name and animate-zoom to it, `=` to ask the board a question. The last one is why the palette is not just a
command list — on an endless canvas the thing you are looking for is usually off-screen, and
`shapeLabel` already names every shape, ours and tldraw's alike (`properties/labels.ts`). Find mode
reads `getPageFacts`, so it costs a cached map read rather than an index that has to be maintained.
A command that needs arguments opens a stack of pages instead of running (Raycast's shape); Escape
and Backspace-on-empty both go back exactly one step — a question, then the command, then closed.

`=` runs the *same* evaluator and the same completion menu the `{…}` expressions in notes use
(`collections/expressions.ts`, `collections/suggest.ts`) — one vocabulary, two doors to it. Two
things happen to an answer: Enter copies it, and the row below writes the **question** onto the
board as a text shape, which then keeps answering itself. That is why `expressionForBoard` spells
the scope out before either: what you previewed and what the dropped shape computes have to be the
same string, and a default living in the evaluator could not have travelled with it.

**A question can be given a name.** `= sum cash page as runway` files it, and `{runway}` then works
in any note on any board — one namespace, and the name appears in the `{…}` menu beside `sum` and
`count`. A named query is *textual*: it stands for an expression and is expanded before evaluation,
so there is no interpreter, no arguments and no evaluation order — nothing can be computed that
could not be written out. Extensions contribute them through `Extension.queries`; the user's own
live in localStorage and load after the extensions, so a name you chose beats one a plugin shipped.
Two rules keep a name from changing what a board already says: verbs and source keywords are refused
at registration (you are told as you type), and **a property always wins** — so a query can only ever
resolve a `{…}` that resolved to nothing before it existed.

**Extensions can add *behaviour*, not just things.** Two contracts, deliberately kept apart
(`packages/node-kit/src/hooks.ts`). A **hook** is a reaction — `onBoardOpen`, `onShapeCreate`,
`onPropertyChange` — where every enabled extension's handler runs and none of them can claim the
event. A **claim** is `fileImports` and its new sibling `contentImports`, where exactly one extension
gets the dropped content, because two extensions both turning a dropped link into a shape would
produce two shapes. The issue this came from listed `onDrop` alongside the reactions; it is a
different promise, so it lives next door. `Extension.clipboard` is both at once, by kind: its
before-copy and before-paste hooks pass the content along every enabled extension (any may change
it, any may stop it), while a raw paste is a claim the first to return `false` wins
(`extensionClipboardHooks`).

Reactions are **synchronous and fire inside the store change that triggered them**, which is what
puts a hook's write in the *same* undo entry — ⌘Z after creating an auto-tagged note takes back the
note and its tag together. They are wired to tldraw's side effects rather than to the app's creation
helpers, because `insertNode` is one of six ways a shape appears (dock, context menu, paste,
duplicate, import, agent) and a hook on the helpers would silently miss five. One flag stops a hook's
own writes re-entering any hook: hooks react to what the user did, not to each other.

The property-sidecar merge that makes copying shapes between boards work is an `onShapeCreate` hook
(`canvas/Board.tsx`), which is what proves the fire point covers a paste. No extension claims dropped
content today: a dropped link used to become a note with a `Link` property, and is now a link card
(see *A link is a card that opens it*).

**Adding a command** means one `registerCommand` call — an id, a title, a group, optionally a `when`
predicate and a default `kbd`. `packages/node-kit/src/commands.ts` is the one table every command
surface reads: today the ⌘K palette renders it *and* the Help page's shortcut list is generated from
it, so a binding is documented by the command existing rather than by someone remembering to add a
row. A user-rebindable keymap and generated tldraw overrides are each one more implementation over
the same rows. The palette contains no per-command branching, for the same reason the dock contains
none per node type. Extensions contribute through `Extension.commands`, and disabling one hides its
commands exactly as it hides its nodes.

Two rules that fall out of this. `when` is *availability*, not existence — the palette applies it
(Duplicate is not offered with an empty selection) and the Help page deliberately does not, because a
reference documents what exists. And anything derived from a node type — the generated "Add …"
commands in `canvas/insertNode.ts` — is registered with that node's owner (`getNodeOwner`), so one
extension toggle takes the node and everything generated from it out of the UI together.

**Keys come from the command table, and the user gets the last word.** `Command.kbd` is the
*default*; `packages/node-kit/src/keymap.ts` layers the user's answer over it, and one capture-phase
`window` listener (`app/useKeymap.ts`) is the whole of dispatch. That listener runs *before* tldraw's
own — tldraw binds to `document.body` in the bubble phase — so a claimed chord never reaches it and
nothing has to be deleted from tldraw's action map. Which matters: tldraw builds that map once per
mount, so the alternative design needed a board remount per rebinding, and remounting inside the
persistence throttle discards the pending write along with the camera and the undo history.

Three consequences worth knowing. A chord the table does *not* claim falls through untouched, so
every tldraw shortcut that is not a command — group, align, select-all — keeps working and simply
is not rebindable yet; adding a delegating command for one is how that changes. A command's *retired*
default is claimed and swallowed, because tldraw still has its own binding for ⌘Z and letting it
through would make a rebinding look ignored. And the commands tldraw also implements now **delegate
to its action** (`canvas/tldrawUi.ts`) rather than reimplementing it — which fixed a real bug: the
palette's "Duplicate" never did what ⌘D does, since tldraw's offsets the copy, marks history and
keeps stepping when held.

**⌘ and Ctrl are one modifier** in the keymap's vocabulary, which is what lets a single binding work
on both platforms — and is what ⌘K already did before any of this.

**A full-screen surface binds its own keys**, outside the table and deliberately so. The reader
(`packages/book-reader/src/reader/keys.ts`) is the case: it covers the canvas, has no text to type and
no shortcut behind it to work around, so its bar answers to bare letters — and a command in the table
would be wrong twice over, since ⌘K's dispatcher refuses non-chrome commands while a shape is being
edited, which reading a book *is*. What that surface does owe is reach: reader keys are dispatched from
one handler list with **two sources**, the window and each of the book's own section iframes, because
clicking a paragraph moves focus into a document the window never hears from again. The real event is
forwarded rather than a synthetic copy, so `preventDefault` still suppresses the iframe's own scrolling.

**The palette blurs the board while it is open.** tldraw reads keys off the *document* and gates
them on `editor.getIsFocused()`, so `App.tsx` passes `null` to `focusOnly` whenever `paletteOpen` is
set. Without that, every letter typed into the palette would also switch the canvas tool underneath
it. ⌘K itself is a capture-phase `window` listener rather than a tldraw action, because that same
focus gate would make an action dead everywhere except an open board.

**Frames are outlines, not cards.** `Board.tsx` replaces the built-in `frame` util with
`FrameShapeUtil.configure({ showColors: true, getCustomDisplayValues })` — the first flag registers the
frame's existing `color` prop as a real `DefaultColorStyle` style prop (so the border, heading and label
all derive from it and `setStyleForSelectedShapes` reaches it), the second blanks the fill. Replacing a
built-in works because `<Tldraw>` merges `shapeUtils` by shape type. No migration: `color` was always in
the schema, `showColors` only decides whether it is a *style* prop and what renders from it.

**Rounded corners for frames and images** come from Settings → Appearance, on at `sm` by default. A
`data-roundness` attribute on `<html>` resolves to `--lb-shape-radius`, which reaches the frame's `<rect>`
(via the SVG `rx`/`ry` geometry properties) and the image's container. A CSS variable rather than props,
because both elements belong to tldraw. Deliberately in shape units, not screen pixels: unlike the frame's
border width, a corner radius is part of the shape and should scale with it.

**Colour is one swatch, for anything that has one.** The selection toolbar shows a single swatch that
opens a palette above it, mirroring the dock's pen expansion. Which shapes get it comes from tldraw's own
`getSharedStyles().get(DefaultColorStyle)` rather than a list of types, so a shape we don't know about
gets the control for free. The swatch is a **ring** when the colour only paints an outline (a frame, a
`fill: 'none'` rectangle) and a **filled dot** when it paints an area (a sticky) — restricted to `frame`
and `geo`, because a pen stroke has a `fill` prop too but its colour is ink either way.

**A geo shape has a second colour: its fill** (`canvas/shapeFill.ts`). tldraw gives a shape one colour
and derives the fill from it, so "black border, blue inside" is not expressible in its props. The fill
colour therefore lives in `shape.meta` — free-form, no migration — and reaches the picture through
`GeoShapeUtil`'s `getCustomDisplayValues`, which already hands the stroke and the fill to the renderer
as separate colours. Transparent is tldraw's own default and is written out as a value rather than left
absent, because a partial cannot delete a `meta` key and because "explicitly transparent" has to be
distinguishable from "never set". Geo shapes only: a pen stroke's fill is ink either way. The *next*
shape's fill colour cannot ride on `setStyleForNextShapes` (that is style props only), so it is a
session preference applied by the util's `onBeforeCreate` — guarded on the geo tool actually drawing,
or a pasted rectangle would pick it up.

**The canvas chrome is customised through `canvasComponents` in `canvas/Board.tsx`**: our paper
replaces tldraw's `Background` (rather than enabling grid mode, which would also snap movement), the
bottom dock replaces its `Toolbar`, the selection toolbar renders `InFrontOfTheCanvas`, and the
`MenuPanel`/`StylePanel`/`Grid` slots are removed — each removal has a comment in the file saying
why. Double-click on empty canvas is deliberately tldraw's own again: claiming it board-wide meant
every near-miss left a note behind.

**Things that appear rise into place one after another.** A list or grid gets `lb-stagger` and its
children arrive `--mo-stagger` apart, up to the sixteenth (`styles.css`); the card grid, sidebar rows
and tabs always do, and lists that change as you type (⌘K, the node picker, the colour-and-icon picker)
only on opening, through `useStaggerIn`. A board opening for the first time does the same with the
shapes on screen, in reading order and in at most sixteen waves (`canvas/boardEntrance.ts`). Only
opacity and `translate` animate: a shape is placed by its inline `transform`, and a card lifts on hover
with one. Reduced motion sets the stagger to zero along with every duration.

**A link is a card that opens it** (`canvas/linkPreview/`). A dropped or pasted link becomes a square
poster, as in Freeform: the page's picture fills it, its name and site sit on a band along the bottom.
A click anywhere opens the link in a new tab, after a double-click's wait; shift or ⌘ selects, a drag
selects and moves (the fork's `PointingShape` selects a click-taking shape when it's dragged), and a
double-click opens the inspector beside it. On a phone in Hand, a tap opens it too (`canvas/phoneMode.ts`),
while a drag pans and a double tap is Quick look. It is tldraw's bookmark record with our util over it, so
the schema is unchanged and Freeform's cards look the same. A browser can't read another site's page,
so the server does (`GET /api/link-preview`, `apps/server/src/linkPreview.ts`): it connects only to
public addresses, checked as it connects and on every redirect, and gives back the name, picture and
icon, which the app keeps as the board's own files (`/api/link-preview/image`). Without a server a card
is named by its domain. What the page says is the bookmark asset, shared by every card of the address;
what someone changed on one card (its name, picture, crop) is that card's `meta.linkPreview`, which is
why asset GC also walks shape `meta`. The square resizes only in proportion.

**A picture shows blurred until its bytes have arrived.** Each upload keeps a ThumbHash of the picture
(about 35 characters) in the asset record's `meta.thumbhash`, so it travels with the board. `BlurUpImage`
(canvas-editor) shows it at once and swaps to the picture once that has decoded; a picture with no
ThumbHash fades in instead. The blur is in the placeholder image, never a CSS `filter`, because the GPU
layer can't draw filters. Replacing a picture's bytes (remove background) has to replace its ThumbHash too.
See docs/image-loading-plan.md.

**Board thumbnails are drawn while you are idle, never on the way out of a board.** An export of a
couple of hundred notes blocks the page for ~400 ms, and awaiting one before each navigation made
every tab switch lag by that much. Instead, a board that changed since its last preview is redrawn
once it is off screen and nothing has been typed or clicked for a moment; unchanged boards are never
redrawn (`isThumbnailStale` in `persistence/thumbnails.ts`), across reloads too: a preview drawn after
the board's last `updatedAt` is current. So closing a local board moves its `updatedAt` only if it was
edited (`trackBoardActivity`). Another device leaves a server board it sees changed to the device that
changed it for five minutes, showing the old picture meanwhile. A closed tab's editor stays mounted until
its preview is drawn. A preview draws at most the board's 120 largest shapes: the cost is by the shape, and at
a card's size the rest are specks. A hidden board's host is `visibility: hidden`, which a copy of a shape would carry, so the exporter
makes each shape visible for the moment it reads it (`shown` in canvas-editor's `exportShapeFromDom`);
without that, previews come out as empty paper.

**An embedded board is a second editor inside the embed's shape** (`canvas/boardEmbed/LiveBoard.tsx`).
It runs on an in-memory store mirrored from the board's own (`mirrorStore.ts`): the open tab's store
when the board is open, otherwise one it loads itself under its own session id, so it never moves the
board's camera. Its element is counter-scaled (`scale(1 / (outer zoom × node scale))`) and its camera
zoom multiplied back, so text stays sharp at any zoom; tldraw measures its element only once a second,
so the embed calls `updateViewportScreenBounds` itself. While an embed is entered the outer editor
keeps `isFocused`: clearing it runs `editor.complete()` (`defaultSideEffects`), which ends the editing
that *is* the entering. `focusedEditorOf` tells the keymap and the palette which editor has the keys.
An embedded editor has no GPU layer: its scene is `disabled`, not `shown` false, which would tell
the paced mount (`Pacing` in `shapeElements.ts`) the board is hidden and keep shapes off screen out of
the page. At most six embeds are live (`liveBudget.ts`), the largest on screen first and none narrower than 200
px, plus the one entered; an embedded editor's own embeds are always pictures, and a board can't show
itself. A preview of a board leaves the live board out (`data-export-skip`) and shows the embed's
picture under it.

**The shape type id is `node.markdown`, but the product calls it a Note.** Renaming a persisted type
id needs a store-scoped migration rewriting every record, for a cosmetic gain. `NOTE_NODE_TYPE`
(exported by `@lifeboard/note-markdown`) is the name to use in code.

**Changing a node's props requires a migration.** `apps/web/src/persistence/snapshot-fixtures.test.ts`
loads a real snapshot from every released schema and fails if a migration is missing — verified to
catch it. See `src/persistence/fixtures/README.md` for how to add a fixture.

**The canvas is our fork, `@lifeboard/canvas`:** tldraw 2.0.0-alpha.19 (Apache-2.0) moved onto
today's MIT data packages (`docs/canvas-fork-plan.md`). It keeps tldraw's names (`Editor`, `ShapeUtil`,
`<Tldraw>`), so "tldraw" in this README means the fork; `docs/fork-parity.md` lists what it still lacks
against tldraw 5. The app compiles against the fork's declarations, not its sources, because those use
upstream's looser compiler settings: `pnpm types:canvas` builds them, and runs on install and before
`pnpm typecheck`. The local IndexedDB naming in `persistence/tldrawLocalDb.ts` is pinned by a test that
reads the fork's persistence source.

**`@tldraw/store` carries a patch** (`patches/@tldraw__store@5.5.2.patch`, registered in
`pnpm-workspace.yaml`). Its diff squash checked a growing diff for keys once per diff, which made a
transaction with thousands of small writes quadratic; the patch checks once. Upgrading the store means
re-applying it with `pnpm patch`, or dropping it if upstream has fixed the loop.
`bulkRelations.bench.test.ts` (`LB_BENCH=1`) shows whether it is still needed.

**Large boards stay fast because per-shape work is kept off shared signals.** A signal visits every
reactor below it when it changes, so anything each shape reads (am I edited, selected, culled; an
arrow's bindings) goes through a per-shape atom (`IdFlags`, `IdValues` in
`canvas-editor/src/lib/editor/derivations/idFlags.ts`) rather than a computed over shared state.
`docs/performance-plan.md` has the measurements and the tests that guard it.

**Aggregations must not recompute while dragging.** `e2e/perf.spec.ts` asserts exactly zero
re-aggregations during a drag on a 500-node board. In dev, a badge in the bottom-left shows the
counters live. If that number starts climbing during drags, the facts `isEqual` stage has been broken.

**The canvas persists on a 350 ms throttle.** It flushes when the page is left or hidden, but a mounted
editor holds the last edit in memory for up to that long. Two consequences the app works around: leaving a board keeps its editor mounted briefly so the write lands (`DRAIN_MS` in
`app/App.tsx`), and backup export waits out the window before reading from disk. Both are load-bearing
— removing either silently loses the last edit.

**No storage or file APIs outside `platform/` and `persistence/`.** That rule keeps everything
an embedding or another shell would replace in one adapter (`PlatformAdapter`).

## Deliberate deviations from the original plan

- **tldraw 5.x (now 5.5.2), not v4.** v4 was current when the plan was written. Every API the plan relies on
  exists in 5.x; the deltas are recorded in `docs/tldraw-api-notes.md`.
- **Markdown editing is source-based (CodeMirror 6 with live-preview decorations), not TipTap.**
  Markdown is the source of truth, so editing the string is lossless — a rich-text editor
  round-trips through its own AST and quietly reformats what it doesn't model. It also avoids the
  two-ProseMirror focus conflict the plan flagged as a risk. Display still uses `react-markdown` +
  GFM as planned.
- **Money is per shape, and conversion is opt-in.** A `financial` value carries its own currency
  (`lifeboard:propUnits` on the shape); the property definition's unit is only the default a new value
  inherits. Rates come from open.er-api.com once per provider-update window, cached in KV, and a stale
  table is used and labelled rather than failing a total — `rateBetween` returns `null` for an unknown
  currency instead of 1, because treating an unconvertible value as one-to-one is how a total comes out
  confident and wrong. Per column you choose what to show the total in and which currencies take part;
  per table you can hand-enter rates that beat the fetched ones. Money is converted *before* it is
  reduced, sorted or filtered — reduced first, `max` picks the largest number regardless of currency —
  and grouping by a money column's currency gives a subtotal per currency with nothing converted at all.
- **A `link` property type.** A title and a URL, on any shape. Stored as one string in markdown's own
  link syntax (`[title](url)`) rather than as an object, because property values are bounded to JSON
  scalars — `areValueRecordsEqual` compares one level deep, and that shallowness is what keeps dragging
  free of rollup recomputes. The panel edits it as two boxes; on the card the title is a link that opens
  in a **new tab**, which is what makes it clickable at all, since markdown links inside a note stay
  inert precisely because navigating away would take the board with it. The URL is scheme-allow-listed
  (`http`, `https`, `mailto`) in `properties/url.ts` rather than denied, because a `javascript:` or
  `data:` href built from typed text runs script in the app's own origin. A rejected URL still shows its
  title — as plain text, never as a link.
- **Light and dark themes, plus "system".** Settings → Appearance. Dark is the default and the
  original design. Every colour in `styles.css` goes through a `--lb-*` token, so a theme is a palette
  swap: `:root` is dark and `:root[data-theme='light']` overrides it, with `data-theme` always a
  resolved `light` or `dark` (`app/useTheme.ts` does the resolving, and `index.html` repeats it inline
  so a light-mode load doesn't flash dark). tldraw follows via its user preference rather than the
  `colorScheme` prop, which would remount every editor. Thumbnails are drawn in both themes at once and
  kept per theme (`thumb:<theme>:<id>`, and one file per theme on the server), so a theme change draws
  nothing. The theme not on screen is drawn from the hidden board put in that theme just for the export:
  `editor.user.setDarkModeOverride` for the canvas (the colour preference is shared by every editor, so
  changing it would flip the board on screen too) and `data-lb-theme` on its container for the app's
  tokens, which styles.css also applies to that attribute. So no rule may pick a colour by
  `:root[data-theme]` alone. A tab behind another is `visibility: hidden` as a whole; the exporter makes each shape
  visible while it reads it, and before the board is drawn in the other theme it lets go of its shapes
  off screen (`releaseHiddenShapes`), since every mounted shape draws again for the change. The home screen's
  hidden editor is told the app's theme on mount: the canvas's colour preference only follows the app
  once a board has been open.
- **Grid and snapping are two settings, not one.** tldraw has a single `isGridMode` flag that both
  draws its grid and snaps dragging to it, and it is *per-board session state* — which is how one board
  ends up with a grid the others don't have, since ⌘' is easy to hit by accident. Settings → Canvas
  owns all of it app-wide instead: **Grid** on/off (on by default), **Grid style** (our dotted paper or
  tldraw's, ours by default), and **Snap to grid** (off by default). The grid is drawn from tldraw's
  `Background` slot with `Grid: null`, because tldraw only renders its own grid while `isGridMode` is on
  — going through that slot would re-couple the two. `isGridMode` is therefore used purely as the
  snapping flag, and tldraw's ⌘' action is removed so it can't drift per board again.
- **The canvas style panel is removed.** None of the node types have style props, so it only ever
  applied to tldraw's built-in shapes. Their colour and size now come from tldraw's defaults.

## Status

MVP milestones 1–10 are implemented and verified, plus the property system, tables, collections,
inline expressions, the extension split, the command registry and ⌘K palette, the keymap, the
agent/MCP surface, and dice: **~1,340 unit tests across seven packages**, and Playwright suites
covering board CRUD, per-board persistence, note editing and undo granularity, live aggregation, image
downscaling/dedupe/GC, backup round-trip, offline operation, the zero-recompute guarantee, dotted
paper, board thumbnails, the palette, an agent building a board end to end over the real bridge, and a
3D dice roll in a production build.

Self-hosting is built and deployed (`docs/self-hosting-plan.md`): `apps/server` serves the app
behind a login and syncs server boards live between devices, with their images, files and previews.
It holds several people: each account is in a vault (its own, or one it was invited into) whose boards
all its members share, and a single board can be shared outside its vault with a view or edit link
(`apps/server/src/accounts.ts`; Settings → Account, and *Share* on a board). A vault's owners also
create accounts in it (the new person picks their own password at first login), choose who else
owns it, and remove people. The server's admin manages every account and vault from Settings →
Server (`apps/server/src/adminApi.ts`). People on the same
board see each other's cursors and selections, a shape's … menu says who added and last changed it,
and anyone who can open a board can comment on it: threads pinned to a shape or a spot, with
replies and resolving (C to start one, ⇧C to list them; `canvas/comments/`). With
a server every board is on it. What you do to the list of boards (make, rename, star, recolour, delete)
is kept on the device first and sent when the server answers (`boards/serverBoards.ts`), so all of it
works offline, and a board made offline is a server board waiting to be uploaded. Boards only this
browser has, from before it had a server or from a backup, go up by themselves through a queue
(`boards/moveQueue.ts`) that survives a reload and shows its progress on each
card and in the sidebar. Server boards work offline once opened on a device: each is kept in the
browser (`@lifeboard/canvas-sync`'s `indexedDbSyncCache`), opens from there without the server, and
sends the edits made meanwhile when it's back, however many reloads later, whether or not the board is
open by then (`server/boardUploads.ts`); a pill in the board's
corner says where it stands. `pnpm exec playwright test -c playwright.server.config.ts` runs the
tests that need a real server. `deploy/darkroomlab/README.md` covers running it.

Not started (Phase 2+): chart nodes, live API nodes,
the org-mode note extension, and the *runtime-loaded* plugin path (the compile-time extension system
is in — and now covers nodes, commands, query-driven commands, operations, queries, hooks, file and
content imports, shape actions, canvas overlays, kinds of board and an extension's own settings panel; sandboxing and
a placeholder shape util for uninstalled plugins are what remain).

No licence key is needed to deploy: the canvas is the Apache-2.0 fork, and no package under the
tldraw licence is installed. `pnpm check:licences` fails if one ever comes back.
