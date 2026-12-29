# Learning in Lifeboard

The plan for bringing the 40 features of ArsPeritia, a separate learning app that was designed and then
parked, into Lifeboard as extensions. Approved on 2026-12-25.

**Since 2026-12-29 passes, cold tests and tier tests are gone.** `docs/practice-xp-plan.md` replaced them with XP, ranks and written routines. It overrides features 2, 4, 6 to 8, 11, 12 and 39 below, and the parts of this plan that mention passes, solid, mastered or testing out.

## Decisions

- Lifeboard replaces the separate app.
- XP and ranks from Iron to Diamond replace Bronze, Silver and Gold on the skills you practise. Skills fed by syllabus items keep the medals.
- Claude's changes to a tree always wait for approval. One click accepts a whole import.
- Nothing reminds or counts what is due. Skills have XP, and momentum pays a little more for regular practice, with no streak to break.
- Practice, the Library and Flashcards open beside a board, for the trees on it (2026-12-26). They began as pages for everything at once, which had nothing to do with the board you were on. The records still belong to skills and not to boards: a tree on two boards has one history, and deleting a board deletes none of it. A source also keeps which boards it was put on.

## Status

| Phase | State |
|---|---|
| 1. Groundwork | Built |
| 2. Practice | Built |
| 3. Fading and reviews | Built |
| 4. Library | Built |
| 5. Claude | Built |
| 6. Recall | Built |
| 7. New fields, slides and mind maps | Built |
| 8. Learning beside a board | Built |

## How extensions work today

An extension is one manifest in `packages/node-kit/src/extensions.ts`. It can add cards, commands, pages, overlays on a board, kinds of board, settings and operations. An operation automatically becomes a tool Claude can use, both in the app's agent panel and from a terminal. That covers feature 34 without extra work.

Pages are the best fit for practice. The Journal is already an extension with a page, its own data and no cards on boards.

Skill trees also have the right opening. The Syllabus plugs into them as a "tree source", and Practice can plug in the same way.

Five things get in the way:

| Problem | Where it shows |
|---|---|
| Every new kind of saved data is registered by hand in the web app and again on the server, and files also need code in the server's clean-up. | `serverVault.ts`, `vaultSettings.ts`, `api.ts`, `gc.ts` |
| Nothing can float over the whole app. Overlays exist only on boards, so a practice timer would vanish when you open a page. | `CanvasOverlay` |
| The book reader opens only from a book card on a board. | `BookReaderOverlay` takes a shape id |
| Whether a skill is unlocked can only be asked with a board open. | `treeStatus(editor, treeId)` |
| Claude's changes are either allowed or refused. Only syllabus and tree drafts can wait for your approval. | `operations.ts`, `skill.draft.confirm` |

## Changes to the extension system

**1. `stores`.** An extension lists its saved records, and the app handles saving, syncing and the offline copy. The server accepts any store named `ext.<extension>.<store>` whose records have an `id`, so later extensions need no server change. Changes are sent record by record. Today some stores resend everything after being offline, which could overwrite practice you logged on another device. The server's file clean-up keeps any file whose hash appears in any store.

**2. `windows`.** An extension can open a window over boards and pages alike, and shrink it to a small bar. The practice session, the reader and the skill window all use this.

**3. `approval: 'propose'` on an operation.** When Claude calls such an operation, the app saves the request instead of running it. You see what would change, then accept or reject it. Accepting runs the original operation.

**4. `agentContext` on pages and windows.** It tells Claude which skill, page or session you are looking at. Today it is told about boards.

**5. `panels`, and a `group` for pages.** An extension can open a panel beside the board in front, about that board. Practice, the Library and Flashcards share one round button and one frame, and their pages share one row in the sidebar, called Learning.

Existing extensions keep working as they are. Their data stays where it is.

## The extensions

### Practice, new

A page at `#/practice`, laid out like the Journal, with the list on the left, the content in the middle and details on the right. It has no cards on boards, so the board format doesn't change.

It holds the practice log, passes, routines, notes, your photos and videos, the working-on list, the queue and the rules.

Your trees already mark a skill as done with a tick, and most tests are written as `manual:` lines. Practice uses that text as the test, so the existing trees work without being rewritten. It works out each skill from its log and sets no ticks. If you turn Practice off, a skill shows only the ticks you made by hand. Tests such as "Perform it for 3 people" are still ticked by hand.

Since 2026-12-27 a tree can start in the middle. The log has a line for what you could do before it began: a skill unlocked, solid, mastered or some passes in, theory known, a tier test passed, a performance done. It has a day, which the skill fades from. You set it in the Skills list or a skill's window, and Claude proposes it for many skills at once (`practice.before`). It is a line in the log and not a state of its own, so deleting it takes it back, and tests taken since go on counting from it.

### Library, new

A page at `#/library` for books, videos, saved articles and paper books. It also stores which pages or seconds of a source teach which skill.

The syllabus already writes citations as text, for example "Card College 1, ch. 1, p. 28". Library reads those into real links, and lists the ones it can't read for you to fix.

It opens books in the existing reader, in a window, at the cited pages. A new operation gives Claude the text of those pages, or a picture of the page for scanned books.

Since 2026-12-26 Claude can also propose a source's title, author, other names and page numbering (`library.edit`), and `library.find` lists the cited books no source goes by the name of. Before that it could see that a book didn't match its citations, and had no way to put it right.

### Recall, new

Flashcards and quizzes, each linked to a skill and a source page. It decides when a theory skill is passed. Claude checks an answer idea by idea when it is connected. Without Claude you compare with the source and grade yourself.

### Skill trees, changed

- A tree source can report how a skill stands: passes, solid, mastered, faded, or tested out. The node draws it.
- A tested-out skill counts as unlocked even when the skills before it are not.
- A `theory` kind of node with its own shape.
- Tree status works without a board.
- A tier ends in a keystone node, which exists today. Practice adds the tier test to it.
- A hexagon look for trees, as an option. The layout already grows on a hexagon grid from the middle. Since 2026-12-27 it is a map with a territory for each branch (docs/skill-tree-layout-plan.md, "The hexagon map").
- Clicking a skill offers "Open skill", which opens the skill window. Since 2026-12-26 a double-click opens it too, for every node: a pillar or the middle of a tree has nothing to tick by hand, so its window shows how much of what grows from it is unlocked, what is in reach and what teaches it. The node's own editor is under right-click › Edit, or Enter.

### Syllabus and Book reader, changed

Syllabus stays the suggested route. Its draft flow grows into the stops for a new field: the areas, then the skills of one area after another. Until 2026-12-29 areas had tiers, each ending in a test on the tree. Those are gone, by the guide in `packages/skill-tree/guide/SKILL.md`.

Book reader accepts a file and a page range as well as a book card, and gets a "Whole book" button.

### Slides and mind maps

A mind map is a board of cards and arrows. A slide deck is a board of frames, plus a present mode that has to be added. Claude can already make cards, frames and arrows, and you can edit the result like any board.

## All 40 features

| # | Feature | Today | Where it goes |
|---|---|---|---|
| 1 | One tree from the middle | Exists | Skill trees |
| 2 | Areas, tiers, small skills, tier test | Change | Skill trees keystones, test in Practice |
| 3 | Syllabus as a route | Exists | Syllabus |
| 4 | Strict locks, test out | Change | Locks exist, test out in Practice |
| 5 | Theory looks different from physical skills | Change | Skill trees `theory` kind |
| 6 | Pass is nine of the first ten, cold, once a day | New | Practice |
| 7 | 3, 5 and 10 passes, shaky, lost, no relocking | New | Practice, drawn by Skill trees |
| 8 | Growing gaps between passes | New | Practice |
| 9 | Theory: read, quiz on a later day, then cards | New | Recall |
| 10 | Quiet fading | New | Practice, drawn by Skill trees |
| 11 | Mastered skills refresh what they build on | New | Practice |
| 12 | Guided session and saved routines | New | Practice window |
| 13 | Free practice | New | Practice window |
| 14 | One log, add later, edit | New | Practice page |
| 15 | Reviews only when asked | New | Practice, with cards from Recall |
| 16 | "Show me this more often" | New | Practice |
| 17 | Working on, and queue | New | Practice page |
| 18 | Practice card with a description, drill and results | New | Skill window |
| 19 | Your own photos and videos | New | Skill window, files up to 200 MB each |
| 20 | Notes per skill | New | Skill window |
| 21 | Books at the cited pages | Change | Library and Book reader |
| 22 | Videos from start to end time | New | Library |
| 23 | Saved articles | New | Library, fetched by your server |
| 24 | Paper books | New | Library |
| 25 | Ask panel with page links | Change | Agent panel, with links into Library |
| 26 | Flashcards checked idea by idea | New | Recall |
| 27 | Quizzes | New | Recall |
| 28 | Slides | New | A board of frames, plus present mode |
| 29 | Mind maps | New | A board of cards and arrows |
| 30 | New field with three stops | Change | Syllabus drafts and Library |
| 31 | Made-up things marked | New | A mark on tests, drills and cards with no source |
| 32 | Claude logs practice from a sentence | Change | Practice operations |
| 33 | Changes to trees, tests and cards are proposals | Change | Extension system |
| 34 | Same tools from a terminal | Exists | MCP server |
| 35 | Library folder, daily backup, readable tree file | Change | See below |
| 36 | Holiday pause | New | Practice settings |
| 37 | Sources light up their skills, choose what Claude reads | Change | Library and Skill trees |
| 38 | Several fields | Exists | Skill trees |
| 39 | Editable tests, gaps and pass counts | New | Practice settings and skill window |
| 40 | No reminders, due counts, streaks, scores or praise | Rule | Practice, Library and Recall |

Feature 35 changes the most. The server replaces the library folder. Trees can already be exported as readable YAML. The server also keeps a daily copy of its database. That protects against mistakes, but not against losing the server, so the manual download still matters.

## Order of work

Each phase is its own pull request into `develop`, and is usable by itself.

1. **Groundwork.** Stores, windows, tree status without a board, and the daily database copy.
2. **Practice.** The skill window, log, cold tens, passes, test out, guided and free practice, routines and notes. You can use it for cardistry from here. Features 4, 6 to 8, 12 to 14, 16 to 20 and 39.
3. **Fading and reviews.** Also the holiday pause and tier tests. Features 2, 10, 11, 15 and 36.
4. **Library.** Books, videos, articles, paper books and citations. Features 21 to 24 and 37.
5. **Claude.** Page reading, Ask, logging by chat, proposals and marks. Features 25 and 31 to 34.
6. **Recall.** Flashcards, quizzes and theory. Features 5, 9, 26 and 27.
7. **New fields, slides and mind maps.** Features 28 to 30. The hexagon look goes here too.

Every phase also updates the command menu, the Help page and the README, and adds a test that opens the app and uses the feature.

## Known limits

- The reader downloads a whole book before it shows a page, which is slow for a large scan on a phone.
- Claude runs through a local Claude Code with a Lifeboard tab open, so asking it from a phone needs that computer on.
- The unified cardistry tree has 810 tests written as "10 times in a row". Practice shows them as what to do until the tree has exercises of its own.
