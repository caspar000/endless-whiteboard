# The Journal as a notebook, with quests

The Journal becomes an open traveler's notebook with two facing pages. Cloth bookmarks switch between
Quests, Day, Week, Month and Life. Quests are new: things to keep track of that don't fit a syllabus or a
skill tree.

All five steps were built on 2026-12-19. Decisions agreed with the user the same day. The mockup is `prototypes/journal-notebook/index.html`.

**Redesigned the same day.** The leather cover, the cloth bookmarks and the loose ribbon described below are
gone. The notebook is two white sheets lying flat, as the PDF reader lays a spread, and it keeps one size in
every section. The sections are tabs on its left edge. The week's days, the month's weeks, the year's months
or the quests are tabs on its right edge, where a tracked quest comes first with a red ribbon on its tab. The
title, the arrows and the tools are beside the pages, and over them in a narrow window.

## What was decided

**The notebook**
- A page is 110 × 210 mm, a regular traveler's notebook, so a spread is 220 × 210 mm. A phone shows one
  page at a time.
- It keeps the dotted paper. New to the app are the leather edge, the cloth bookmarks, the rust ink and
  serif type for what you write. Morrowind's journal is the visual reference and nothing more.
- Turning a page uses the book reader's curl.
- A day has one spread. A weekly or monthly review has two.
- Pages already filled in are converted to the new size. What was written in them doesn't change.
- Printing goes: the Print button, the print rules and the Library's print order and preview.

**Writing and widgets**
- Widgets stay on the grid, with the Library and the Inspector, and layouts stay dated.
- Any empty paper can be written on. Writing lines up with the dots and belongs to its own page only.
- Photos can be dropped, pasted or taken, then moved and resized. You can also draw on the page with a
  pen, a finger or a mouse.

**Quests are separate from the rest of the Journal**
- Nothing from Quests appears on a day or in a review, and nothing from those appears in Quests. They
  share only the notebook and the extension's switch.
- The bookmark opens a contents spread: active main and side quests on the left, errands and finished
  quests on the right.
- A main or side quest has its own spread, starting with its title, description, objectives and reward on
  the left and open paper on the right. It can be rearranged like any other page. Turning the page goes to
  the next quest.
- Objectives are added as you learn them, can be optional, and stay crossed out once ticked. Ticking the
  last one doesn't finish the quest.
- A quest ends as done, failed or abandoned, and keeps its spread with that stamp.
- One quest can be tracked. A ribbon, shown only in Quests, goes to it.
- An errand is one line. Once ticked it goes to an archive with the date it was done.

**Extensions**
- Extensions can contribute pages (`Extension.pages`): a route, a sidebar row and a tab.
- The Journal moves from `apps/web/src/daily` to `packages/journal` and uses it.

**Not in this version:** quest chains, leads, the agent reading or adding quests, XP, levels and streaks.

## Details I chose

- A ticked errand stays crossed out until you leave the page, so a wrong tick is easy to undo. Unticking
  it in the archive brings it back. The archive is a spread after the contents.
- The Week and Month bookmarks open the current review. The lists of reviews stay, one click away.
- Links to `#/journal…` and `#/daily…` keep working. Quests are at `#/journal/quests` and
  `#/journal/quest/<id>`.
- Deleting a quest asks first, and takes its pictures with it.
- ⌘K gets New quest, New errand, Open quests and Open the tracked quest.

## Things that could go wrong

- **An old tab must not erase new data.** `readPage` and `readSetup` keep only the fields they know, so an
  installed app still on the old version would drop new ones when it saves. Writing, pictures and the
  converted layouts therefore get their own vault records. `dailyPages`, `dailyWeeks`, `dailyMonths` and
  `dailySetup` are left as they are, so the conversion can also be undone.
- **The server refuses settings it doesn't know.** Each new record needs an entry in
  `apps/server/src/api.ts` and `serverVault.ts`.
- **Pictures could be deleted as unused.** `boards/deleteBoard.ts` and the server's `gc.ts` only read the
  food photos on daily pages. Both must also read the pictures and drawings of the new records.
- **Drawings are too big for the vault cache.** It is kept in `localStorage`, so strokes are saved as
  files in the asset store, with only the hash in the record.
- **The curl needs a picture of the page**, and Journal pages are live elements. If one can't be drawn
  well enough, or takes too long, the book reader's view-transition turn is the fallback.
- **Narrower columns could cut widgets off.** A daily page's two columns go from 148 mm to 110 mm, and a
  review's three columns go to four pages of two. A test converts the default layouts and the odd ones
  (overlaps, missing widgets, one-page layouts) and checks that every widget is still there.

## Steps

All five are built without stopping between them, then go into `develop` as one pull request.

1. **Pages from extensions.** Add `Extension.pages` to node-kit and have the router, sidebar, tabs, phone
   pill and Help read it. Move the Journal to `packages/journal`. What it takes from the app today (the
   vault cache, asset store, boards list, lightbox, icons, platform) comes through node-kit. Nothing looks
   different after this step.
2. **The notebook.** Move the curl from `packages/book-reader` to node-kit and try it on a Journal page
   first. Then the spread, the bookmarks, the phone's single page, the conversion, and printing removed.
3. **Writing on the paper**, on days, reviews and quests.
4. **Quests**: the records, the contents, quest spreads, errands and their archive, the tracked quest and
   the ⌘K commands.
5. **Pictures**: photos first, then drawing.

Help, the README and the Journal's Settings page are updated with the step that changes them. Each step
ends with typecheck, unit tests and the Journal's e2e specs, run on a board page as well.

**Before it goes live:** the user makes a server backup.
