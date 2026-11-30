# Music production syllabus: plan

Agreed 2026-11-28 in three rounds of questions. Status: **phases 1 and 2 are built** (the skeleton, and the app changes it needed), and phase 3 has seven of its eight branches. **Only piano remains**, and it waits for the user's Piano With Jonny subscription. The
file is `syllabi/music_production.yaml`.

## What it is

The other syllabi (/mu/core, film) are about wide completion: tick many works, light many genres.
This one is a skill tree in the strict sense. A node means "I can do this", and it unlocks on a test.

It covers composing, arranging, producing, mixing and mastering music, playing the piano, working
the MPC, and making audio for games.

## Decisions

**Shape**

- One file, goal id `production`, one tree "Music production" with the root "Make music". No mount:
  the tree is hung under a pillar in Settings. Nothing in it requires /mu/core.
- Eight branches, each a `pillar` under the root: theory and ear, piano, MPC, composition and
  arrangement, sound design and sampling, mixing, mastering, game audio.
- No Reaper branch. Mixing and mastering name no tool, and neither do their tests. The MPC is the
  only tool with a branch, because it has to be learned in depth.
- One list for the whole syllabus, with an entry per branch (since 2026-11-29; see "One list" at the
  end). It began as a track per branch, which put nine lists on the board.
- As many nodes as the material needs. Every branch starts from zero. What is already known gets ticked.

**Unlocking**

- A skill node unlocks on one test ticked by hand (`manual`). Tests are measurable where they can
  be: a tempo, a score, a time limit. A branch's lessons fill the node's ring and gate nothing.
- One item is one sitting: a chapter, a video lesson or a drill.
- The goals are keystones. Each asks for nodes from several branches and one shipped piece, ticked
  (`count: { min: 1, kind: ship }`). The ladders:
  - a loop, a beat, a full track mixed and mastered, an EP, an album
  - a 12-bar blues solo, a solo over a standard
  - a piano song written, played and produced
  - an adaptive cue running in the game, the game's full audio
- A new goal later is one more keystone. Branches are skills and do not move.
- A ladder, "Deconstruct a track", at 1, 5 and 15 analyses: items of medium `analysis`, counted
  across the whole tree.
- A tick is evidence. Nothing asks for a write-up: the app stopped filing them (DARK-14) before this
  plan, which the first rounds of questions got wrong. So Bronze, Silver and Gold on a node count
  every lesson and drill ticked under it, each tier still needing one more shipped piece.
- Style nodes (boom bap, house, hip hop, electronic, jazz and soul, neo-soul piano) and other side
  nodes (orchestration, mixing vocals) hang off the core. Nothing requires them.
- Locks across branches are few (15 between skills) and exist only where the later skill cannot be
  done without the earlier one.
- Every node grows from one node (`node:`), so the tree view draws a tree. Every other lock is a
  `needs:`, which locks the same way and draws no line.

**Scope**

- Theory goes up to jazz harmony: extensions, substitutions, modes, reharmonisation. Reading goes up
  to lead sheets and simple two-hand scores. No orchestral writing beyond one side node.
- Out: performing live, recording through microphones. Releasing music may become a branch later.
- Game audio is taught on FMOD Studio, with Godot as one integration node
  (`utopia-rise/fmod-gdextension`), so the skills carry to another engine.
- No nodes for the MPC XL, which runs the same firmware family as the Live 2. A small MPC Sample
  branch is added when the device is bought.
- Practice tracking (sessions, streaks) is a separate extension, designed after this syllabus. Nothing
  for it here. Drills are plain items ticked once.

## Resources

| Branch | Spine | Supporting |
|---|---|---|
| Theory and ear | Open Music Theory | musictheory.net, Hooktheory I and II |
| Piano | Piano With Jonny, Levels 1 to 6 | Then its Levels 7 to 9 or Open Studio, decided at Level 6 |
| MPC | MPC Bible 3, revision 7 | Akai's user guide |
| Composition and arrangement | Perricone, *Melody in Songwriting*; Belkin, *Musical Composition* | DeSantis, *Making Music* |
| Sound design and sampling | Syntorial | Ableton's Learning Synths |
| Mixing | Mike Senior, *Mixing Secrets for the Small Studio*, with its multitracks | Izhaki, *Mixing Audio* |
| Mastering | Bob Katz, *Mastering Audio* | (Owsinski's handbook was planned and left out: no contents list could be read) |
| Game audio | Phillips, *A Composer's Guide to Game Music*; Sweet, *Writing Interactive Music for Video Games* | FMOD's own courses |

RSL's Music Production grades 1 to 8 decide what sits at which depth. One subscription at a time,
plus one-time purchases and books. Every lesson list is checked against its source when a branch is
filled. No titles or links are made up.

## Phases

Stop and report after each.

1. **Skeleton** (built, b6b1c73). The tree only: 207 nodes with their locks and tests, and content
   tests in `packages/syllabus/src/content.test.ts`.
2. **App** (built). `needs:`, a lock that draws no line (`packages/skill-tree/src/requirements.ts`),
   and four media with icons: `course`, `video`, `track`, `analysis`. The two write-up templates
   first planned here were dropped, because nothing files a write-up any more.
3. **Lessons, one branch per phase.** Each fills a track with items tagged to nodes, and adds the
   shipped pieces the keystones count.
   - Theory and ear (built): 33 entries, 117 lessons and drills.
   - MPC (built): 22 entries, 39 chapters of The MPC Bible 3.
   - Composition and arrangement (built): 19 entries, 87 lessons, analyses and weekly tracks, and
     the five shipped pieces of the production ladder.
   - Sound design and sampling (built): 15 entries, 52 lessons.
   - Mixing (built): 25 entries, 51 chapters, drills and practice mixes.
   - Mastering (built): 10 entries, 24 chapters and practice masters.
   - Game audio (built): 16 entries, 46 lessons, and the two shipped pieces of the game goals.
   - Piano: last, when the user has subscribed and pasted the track lists.

## Waiting on

- Piano: the Piano With Jonny track lists after subscribing (a couple of months out), and what
  instrument the user plays on.
- Sound design: Syntorial's lesson list, once the user owns it, to split its one work into groups.
- Composition: the contents pages of Perricone's *Melody in Songwriting* and Belkin's *Musical
  Composition*, once the user has the books, to split each into chapters.

## Phases 1 and 2 as built

- 207 nodes at first, 210 since the MPC branch was reshaped: the root, 8 branch pillars, 186 skills,
  3 "Deconstruct a track" nodes and 10 keystones. Skills per branch: theory and ear 35, mixing 28,
  MPC 27, composition 25, piano 24, sound 22, game audio 17, mastering 10.
- One line into every node, and about 100 `needs` locks, 15 of them between skills of different
  branches. The content tests hold both: one `node` each, no more than 16 such locks, and no lock
  that could never open.
- A keystone's `count` cannot be met yet. The shipped pieces it counts arrive with the branch tracks.
- Why `needs` exists: imported into a built app, the first draft's 323 arrows drew as a tangle, and
  256 still crossed the board. With one line per node the maze draws it cleanly. See
  `docs/skill-tree-plan.md`, "Locks that draw no line".

## Phase 3 as built: how a branch's lessons are written

- **One track, named as the tree is.** A tree made from a file with one track takes that track's
  name (`treeNames.ts`), so the track is "Music production" too. Each branch is an entry of it that
  holds the entries below. (Until 2026-11-29 each branch was a track.)
- **One entry per skill, named for it** (as /mu/core's entries are named for their genres), tagged
  to that one node, `childRule: all`. Its works are the skill's lessons and drills in the order to
  work through them. Entry ids are `learn-<node>`.
- **A work is one sitting, titled as its source titles it**, with the source's name in front and a
  link. Chapters are `book`, web lessons `course`, drills `exercise` and kind Practice.
- **Sources for theory and ear**, each list read from the source's own contents page on 2026-11-28:
  Open Music Theory (viva.pressbooks.pub/openmusictheory), musictheory.net's lessons and exercises,
  ToneDear, teoria and Functional Ear Trainer. All 115 links answered that day.
- **Thin spots.** "Transcribing a whole song" and "Hearing extended harmony" have no lesson, only
  their test. Eight skills have a single lesson, reharmonisation among them. Hooktheory was left for
  the composition branch, where its chapters fit.
- Importing the file puts one list card on the board.

### The MPC branch

- The contents came from the EPUB's `OPS/epb.ncx` in the user's copy (the machine has no PDF tools):
  42 chapters, 000, A01 to A05, B01 to B13, C01 to C10, D01 to D05, E01 to E04 and four appendices.
- **The nodes were reshaped to follow the book**, since it is the branch's spine. "Sequences and
  variations" became "Sequences and Song mode" (C10) under "Building a song in the Arranger" (B11,
  B12), automation joined "Effects, sends and automation" (B10), and four nodes are new: drum kit
  sound design (B04, C09), autosampling (C04), synths from single-cycle waves (C06) and the Clip
  Matrix (D01, D02).
- A work is a chapter, titled as the book titles it with "MPC Bible" in front. No links: the book is
  a file the user owns. A chapter is longer than one sitting, but its sections would be 470 items.
- B13, the one chapter on mixing and exporting, is filed under the mixer and also tagged to the
  export and the rough mix.
- Left out: D03 (the MPC2 migration guide) and appendices C and D. Stem separation, capturing a
  keyboard performance and the quick master have no chapter, only their test.

### The composition and arrangement branch

- **Sources**, each list read from the source's own pages on 2026-11-28: Ableton's Learning Music
  (one work per chapter) and Making Music (the 25 chapters it publishes online, of the book's 74),
  Open Music Theory's pop, form and orchestration chapters, Hooktheory I and II (chapter titles
  from hooktheory.com/books), and the orchestration text on Alan Belkin's site. All 58 new links
  answered.
- **Perricone and Belkin are one work each.** Neither publisher's page gave a chapter list that could
  be read, so their chapters are not split.
- **Shipped pieces** stand alone in the track, kind Ship and medium `track`: a loop, a beat, a full
  track, an EP, an album. Each is tagged to its keystone first and then to the skills it shows, which
  is also how a skill gets the Ship its Bronze tier needs. "Finishing tracks" has five weekly tracks.
- **Analyses** are 15 numbered slots of medium `analysis` under the three "Deconstruct a track"
  nodes (1, 4 and 10), to be renamed as they are filled. A content test evaluates the tree: the five
  production goals open once their skills are ticked and their piece shipped, and the ladder climbs.
- **No lesson, only a test**: the two drum styles, the three writing styles, hooks, writing around a
  sample, themes and variations, and planning a record.

### The sound design and sampling branch

- **The drills are done on the MPC's own synths** (the user's call, 2026-11-28): Jura and Mini D for
  subtractive work, OPx-4 for FM, the keygroup engine for wavetables. No synth in Reaper.
- **Sources**, each list read from the source's own pages: Gordon Reid's Synth Secrets on Sound On
  Sound (38 of its 63 parts), Ableton's Learning Synths, Syntorial, Schloss's *Making Beats* (six
  chapters, from Wesleyan's page) and McLeod and DiCola's *Creative License* (seven chapters, from
  Duke's page). All 41 new links answered.
- **Syntorial is one work.** It has 190 lessons and no public list of them. Learning Synths is one
  work too: it is a single page.
- **Five MPC Bible chapters count here as well**, by a tag of their own on the chapter in the MPC
  track: B02 for layering drums, B06 for editing samples, C01 for key and tempo, C02 for flipping,
  C06 for wavetables. One tick fills both rings.
- **No lesson, only a test**: bass sounds, texture, resampling and the sound library.

### The mixing and mastering branches

- **Chapter lists** came from the publishers' own listings on 2026-11-28: Taylor & Francis for
  Senior's *Mixing Secrets* (second edition, 2018, 20 chapters) and Izhaki's *Mixing Audio* (third
  edition), Routledge for Katz's *Mastering Audio* (third edition, 23 chapters). Senior's own site,
  cambridge-mt.com, refuses automated requests.
- **Senior's third edition (2025) exists and its contents could not be read.** The titles here are
  the second edition's. If the user buys the third, its contents page replaces them.
- Senior is the spine of mixing, one chapter per skill where it has one. Izhaki fills the tools Senior
  has no chapter for: meters, faders, buses, groups, gates, limiters, the three sample mixes closest
  to the user's genres.
- **Practice mixes and masters** are three slots each, kind Ship, under "A full mix" and "A master,
  start to finish". The mixes link to Senior's free multitrack library (cambridge-mt.com/ms/mtk, an
  address taken from a search result, since the site answers 403 to a script).
- Katz's chapters on recording, surround and his appendices are left out. Owsinski's handbook is
  not in the track.
- **No lesson, only a test**: hearing compression, mixing keys, synths and samples, mixing vocals.

### The game audio branch

- **GDScript** (the user's answer, 2026-11-29), so `utopia-rise/fmod-gdextension` is used as it is,
  with no C# wrapper. "FMOD in Godot" works through its user guide in the guide's own order.
- **Chapter lists**: Michael Sweet's *Writing Interactive Music for Video Games* from InformIT's page
  (16 of its 30 chapters: the scoring techniques and the implementation ones, not the business
  part), Zdanowicz and Bambrick's *The Game Audio Strategy Guide* from Taylor & Francis (9 of 12).
- **FMOD's own site is a single-page app**: every address answers 200, so a link there proves
  nothing. The manual pages used are the ones a search listed by title and address for version
  2.03. "Learn FMOD" is one work, its video series.
- **Phillips's *A Composer's Guide to Game Music* is one work.** MIT Press refuses automated requests
  and no other page lists its 14 chapters. It links to its Wikipedia article.
- The two game goals have their shipped pieces. With the production ladder's five, a content test
  opens all seven once their skills are ticked.
- Ambiences have no lesson of their own: FMOD's instrument reference, filed under variation, is
  tagged to them too.

## What is left

- **Piano**: 24 nodes with tests and no lessons, and its two goals without their shipped pieces.
- **Whole books to split** when the user pastes their contents: Perricone, Belkin, Phillips, and
  Syntorial's lesson list. Senior's third edition if the user buys it.
- **Skills with only a test**: 2 in theory, 3 on the MPC, 9 in composition, 4 in sound design, 3 in
  mixing. Most are styles or practised by doing the test.
- **Practice tracking**: its own extension, to be designed with the user.

### The finger drumming path (2026-11-29)

Asked for after the first import: "a path for finger drumming".

- **A path, not a ninth branch.** Eleven nodes (`fd-…`) under the MPC, growing from "Building drum
  kits". Nothing outside the path requires any of it. The tree has 221 nodes.
- **Its own entry in the list**, "Finger drumming", beside the MPC's, so its next lesson shows apart
  from the MPC Bible's chapters.
- **The source is The Quest for Groove** (questforgroove.com, Robert Mathijs), the one course found
  that is built for pads. Its core curriculum is twelve courses. Each course is a node, and each
  section of a course is a work, 59 in all, titled as the course pages title them. "Real drum parts
  by hand" takes two courses: ten songs and the playalong library.
- **Cost.** The Beginner Course is free and three others start free. The rest needs a subscription,
  which counts against "one subscription at a time" until Piano With Jonny starts.
- **MPC caveat.** The course's device guides cover an Akai MPD and not a standalone MPC, and it
  teaches on Addictive Drums 2. The kit is laid out on the MPC by hand from its "Pad layout" lesson.
- One shipped piece, a beat with its drums played by hand and unquantised, tagged to three of the
  path's skills.
- **Importing over an earlier import** was checked in a built app: the released file imported, its
  tree made and shown, then this file imported over it. The tree went from 210 to 221 nodes in
  place and the ninth list arrived. Items keep their ticks (`syllabusMerge.ts`).

### One list (2026-11-29)

The user wanted one list and one tree with branches from the start. The grilling's "a track per
branch" answer was a misreading on both sides, and nine list cards on the board showed it.

- **One track**, "Music production", named as the tree is. Its eight entries are the branches that
  have lessons, in the tree's order, with finger drumming last. Each holds what its track held: one
  entry per skill, and that skill's lessons under it. Piano gets its entry when its lessons are
  written, since an entry with nothing in it would be a box to tick.
- **A folded branch shows its next lesson** ("next: …"), so the one list still says where each
  branch stands. Up Next has one step, the first unticked lesson in list order.
- **Item ids changed**: a lesson's id now runs through its branch
  (`production/theory/learn-notes-keyboard/…`). Ticks made on the nine-track file do not carry over.
  The user had ticked nothing.
- **The tree view needed a change** to draw entries that sit inside a section of a list
  (`docs/skill-tree-plan.md`, "Entries inside a list's sections"). Without it the tree showed 221
  nodes and no lessons.
- **Moving from the nine lists** is by hand: Settings › Syllabus, remove each of the nine (the old
  tree goes with the last), delete their nine cards from the board, then import this file and make
  the tree from "Music production". Checked in a built app, both that way and on a clean vault:
  one list card, 221 nodes, 634 entries and works drawn.
