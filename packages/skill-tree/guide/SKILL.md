---
name: skill-tree
description: How to make a skill tree for Lifeboard from books, courses or videos, or to rebuild one. Use when asked to generate, draft, extend, re-generate or review a skill tree, its areas, skills, exercises or modules, in the app or as a syllabus YAML file.
---

# Making a skill tree

A skill tree shows everything there is to get good at in a field. Someone looks at it to find what they are weak in, picks a skill and practises it for months. It is not a course, a reading list or a checklist.

The model for this guide is the art tree: 31 areas such as Line, Gesture and Anatomy, each with 49 to 136 skills that run from the first exercise a beginner can do to work of your own. Three rules matter more than the rest:

1. **An area is a part of the ability**, never a chapter, a book, a course or a stage.
2. **A node is one skill that keeps getting better with practice, with one exercise of its own**, never a test, a lesson or a piece of advice.
3. **Inside an area the skills get harder**, from the simplest to the hardest there are.

## Two scales, and what they ask of a tree

**Iron, Bronze, Silver, Gold, Platinum, Diamond** is how good someone is at one skill. After each set they press Missed, Got it, Clean or Effortless, and that earns XP. Got it alone goes as far as Gold, Clean as far as Platinum, and only Effortless reaches Diamond. Bronze opens the skills that grow from it.

**Novice, Apprentice, Journeyman, Adept, Expert, Master** is how good someone is at an area. It is worked out from the average rank of the area's skills. Master takes 80% of them at Platinum or above and 30% at Diamond.

Nobody writes either into a tree. They are earned. They do decide what a tree must look like:

- **Every skill must make sense at every rank.** Someone at Iron and someone at Diamond both do it, and you could tell them apart by watching.
- **Difficulty is a property of the skill, and rank is a property of the person.** A simple skill can be taken to Diamond and a hard one can stay at Iron for a year. Never call a skill, a step or a node "Novice" or "Gold", and never make "Chaplin 1, 2, 3" where one skill getting better is meant.
- **An area without hard skills makes Master cheap.** Five easy skills can be mastered in a few weeks. Give an area its whole range. If the sources stop before the hard skills, say which books or people would cover them.
- **Every skill weighs the same in its area. That is never a reason to fold skills together or to invent one.** How many skills an area has and how fast its rank moves are not your concern. The user wants every separate thing there is to practise, each under its own name.

## What counts as a skill

A node has to pass all of these:

- You can say "I am getting better at this" for months, and mean something you can see or measure.
- Missed, Got it, Clean and Effortless each describe a different result of one set.
- It comes back, in harder skills or in real work. Nobody finishes it once and moves on.
- It has one exercise. A second way to practise it is a second skill.
- It is one thing. If two halves of it improve apart, it is two skills.

| Not a node | Why | Where it goes |
|---|---|---|
| Ten Boxes a Day, Slow Changes With a Metronome | The name of a drill | The exercise of a node named for the ability: Freehand Boxes, Chord Changes |
| Beginner Test, Thirty Seconds of Flow, First Gig | A test or a milestone | An entry in the list (`tracks`), tagged with the skills it shows |
| Week One, Module 3, Chapter 5, Level 2 | Part of a course | A module, or the order of the list |
| The Balisong Manual, Lessons From Bridgman | A source | The source line of each skill it teaches |
| Practise Every Day, Mistakes Are Normal | Advice | One line of a description or an exercise |
| Buy a Trainer, Set Up the Desk | Done once | The description of the first skill that needs it |
| The Same, Faster. The Same, With Fewer Mistakes | A higher standard of the same skill | What Clean and Effortless mean |
| History of the Knife, Names of the Pieces | Something to know | A `theory` node if skills depend on it, otherwise leave it out |

Good nodes, from different fields: Contrapposto, Cross Contour, Lost Edges, Barre Chords, Muting Unused Strings, Wrist Pass, Catching Blind, Knight Outposts, Rook Endings a Pawn Up, Reading a Room.

A named technique is a skill when it has a mechanic of its own. So is a combination that people name and practise as one thing.

### Don't fold

**Anything that can be practised by itself, and is a different approach to the skill it grows from, is a node of its own.** Blind Contour, Quick Contour and The Long Contour are three skills under Contour Drawing, not three exercises of it. So are a trick in the other hand, a chord in another position and a drawing made from memory instead of from life, when people practise them apart.

- One skill with one exercise is easy to find and easy to practise, and its rank means one thing. Three ways of practising behind one name hide which of them is weak.
- Fold two into one only when they are a very close pair: the same act with the same method, under two names or in two books. Be careful even then. If you are unsure, keep both.
- A smaller tree, a faster rank, a share of a step and a rule in this guide are never reasons to fold. If a check can only be passed by folding or by inventing a skill, the check is wrong. Say so and leave the skills alone.
- What has no practice of its own does go into another node: advice into a description, and a fact into a `theory` node or a card.

**Theory** is for knowledge that a skill can't be done well without. It is known or not, by a quiz, and has no rank, so it never counts towards an area's. Keep it to a few nodes in an area.

## Areas

Do the areas before any skill.

- Ask what a very good person can do, not what the book covers. Then ask which of those abilities can be strong while another is weak. Each of those is an area. A painter can be strong in Gesture and weak in Perspective.
- Compare all the sources before you settle the list. An area every book has a chapter on is probably real. An area only one book has may be that author's course.
- Write one sentence for each on **what it holds**, and name what a neighbour holds instead. "The balance and movement of the whole figure. Muscles are in Anatomy."
- A topic has one home. If it belongs to two areas, put the skill in the one where it is practised and let the other lock on it.
- Look for what the sources leave out. If a very good person can do it and no source teaches it, say so and let the user decide.
- Choose the size by the field, not by a number. The whole of drawing and painting has 31 areas. One instrument, game or tool usually has 5 to 12. An area that comes out under about 12 skills is probably part of another. One over about 140 is probably two.
- Areas hang straight from the middle of the tree. If they fall into groups, such as fundamentals and subjects, show that by their order. A node between the middle and the areas would take over their rank.
- No area is called Basics, Advanced, Miscellaneous, Drills or Theory. The first two are steps, and the others are where nobody will look.

## Steps of difficulty

Inside an area, sort the skills by the kind of task they ask for. The same five steps work in every field:

| Step | What it asks | Drawing | Guitar | Share |
|---|---|---|---|---|
| Basics | One problem at a time, in its simplest form | A straight line between two points | One clean chord | about 20% |
| Whole Tasks | An ordinary whole thing, done correctly, then again from memory | A standing figure from life | A song at its own tempo | about 25% |
| Without Help | You decide or invent it yourself, then check it | A figure from imagination, checked against a photograph | Your own accompaniment to a tune | about 30% |
| Hard Cases | Speed, awkward positions, movement, several things at once | A foreshortened figure in motion | Changing key in the middle of a song | about 20% |
| Your Own | It serves an idea of yours and still holds when the task changes | One pose drawn for three feelings | An arrangement people know is yours | about 5% |

- The steps are for you, to spread the difficulty and to find gaps. They are not nodes, and nobody passes a test to go from one to the next.
- A step is a kind of task, not a level that matches across areas. Hard Cases in one area may be easier than Whole Tasks in another.
- The shares are what trees tend to look like, not a target. Never invent, fold or move a skill to reach one. An empty step means you haven't found those skills yet, or the area is too narrow.
- Beginners' books stop after Whole Tasks. If the last two steps are thin, the sources are missing something. Say which books or people would cover it.

## Working from sources

- **Read each source in full before you write the area it teaches.** Contents pages are enough to draft the list of areas and never enough to write skills. If you could only read part, say which part.
- Work on two or three books at a time. Keep notes for each: the skills it teaches, the exercises, the printed page, and where it disagrees with another.
- Pages with little or no text are usually pictures. In a book about movement or drawing they hold the lesson, so look at them.
- Give every skill the source and the printed page that teach it. Check each quotation and page number against the text once more before you hand over.
- When sources disagree, keep both sides in the description. Don't pick a winner in silence.
- Mark what is yours. If the principle is from the book and the exercise is not, say so. Never put a page number on something that isn't on that page.
- Two books often have different names for one skill. Make one node, use the commonest name and mention the other.
- Use sources by people who do the thing well or teach it well. Ask before you use a manual, a forum or an unknown channel. Never drop a source the user gave you without telling them.
- Say at the end what no source covered.

## Working from videos

A few hundred videos don't fit in one conversation, and their notes do. So read them in batches and keep notes, then build from the notes.

1. **Get them ready.** `video.fetch` with the syllabus. It runs in the background at about four a minute, and YouTube sometimes makes it wait. Start on what is ready.
2. **Read a batch.** `video.read` with about eight, all from one area, so the same terms come up together. Captions are often made by a machine, so work out what a misheard name should be.
3. **Look only where words leave something open**, such as which finger the handle turns on. `video.look` with the two or three seconds the move lasts, at the time the captions say "like this" or a slow replay starts. Two sheets answer most questions.
4. **Write the note before the next batch**, with `skill.video.note`. Settle the fields first and use the same ones for every video, or the notes can't be compared. For a balisong they are start, handle, finger, direction and end. Put in `needs` what the teacher says to learn first, and in `from` and `to` the clearest full repetition.
5. **Go on until `skill.video.notes` says no video is without one.** It names the next ones, so a new chat can carry on where the last one stopped.
6. **Then compare all the notes.** Skills with the same start, handle, finger, direction and end are one skill under two names. What several teachers want first is a lock, and what only one wants is an opinion. A test comes from what the teachers call right and the mistakes they warn about.

Say which video and which second a claim comes from. What you saw in stills and what was said are different things, so note which it was when they disagree. If `video.fetch` isn't among your tools, the user runs you from a browser or from an older Mac app: ask them to update it.

## Writing a skill

**Name.** One to six words, in title case, with small words such as "of" and "the" in lower case. Name the ability in the field's own words. No numbers of repetitions, no author, no "Introduction to", no "Advanced". No name twice in the tree, not even in two areas.

**What it is.** One to three sentences: what you do, how you can tell it is working, and what it is for.

**What it asks for** (the node's `manual` line). What one set is, in words that can be judged when it is over. Say how many or how long. It stands in for an exercise until there is one. Two things to watch:
- Start with what to do. A line that starts with Read, Watch, Study, Know, Explain or Learn about makes the node theory.
- "In front of people" or "for a friend" makes it something performed, which is ticked once and has no rank.

**Exercise.** One for each skill. If a second one would be another way to practise, make it a skill of its own (see Don't fold). One set takes one to five minutes for a movement or a short task, longer for a piece of work. Write what each answer means so that two people would press the same button:

- *Missed*: it didn't come off.
- *Got it*: it worked, with faults you can name.
- *Clean*: right all the way through.
- *Effortless*: right, and with attention to spare. Give a sign that can be checked, such as talking while doing it, not looking, or keeping it at a higher speed.

Don't use time alone as the difference. "Clean" is a better result, not a longer set.

**Count it** when a set is made of things that each come off or don't: reps, throws, catches, seconds held, metres run. Give the exercise `count: 10 reps` (or `45 seconds`, `400 metres`), which is a normal set of it, and each good one earns XP. Nine of ten good is Clean and half is Got it, and each rep can also get one of the four answers by itself. So write each result for a single rep: what a missed one is, and how a clean one differs from one that only worked. Leave `count` out when the set is judged as one piece, such as a drawing, a song or a routine.

- `values: [weight kg]` is what else to fill in with each set. Give it only when the number matters for the skill.
- `measure` says which exercise it is for comparing results, whatever its name in this tree. The Character page can then count its sets as results. Use `back-squat`, `bench-press`, `deadlift`, `overhead-press`, `barbell-row`, `barbell-curl`, `pull-up`, `dip`, `push-up` or `sit-up` with a count in reps (and a `weight kg` value for the lifts), `run-mile`, `run-5k`, `run-10k`, `run-half`, `run-marathon` or `sprint-100m` with a `time min` or `time s` value, and `vertical-jump` with a `height cm` value. Only when it is exactly that exercise.

Show a clip only from a video you checked, with times you know from its chapters or captions. Never guess them.

**Example**

```yaml
- id: contrapposto
  name: Contrapposto
  about: "The weight on one leg tips the hips one way and the shoulders the other. It makes a standing figure look alive instead of stiff."
  requires: [{ node: [balance-line] }, { manual: "Draw five standing figures, two minutes each. The tilt of hips and shoulders and the weight-bearing leg can be read in all of them." }]
  source: "Vilppu, Drawing Manual, pp. 89-90; Hampton, Figure Drawing, p. 37"
```

```yaml
- id: contrapposto-five
  name: Five standing figures
  skill: contrapposto
  uses: [balance-line]
  do: "Five photographs of people standing on one leg, two minutes each. Hips first, then shoulders, then the leg that carries."
  minutes: 10
  results:
    missed: "In two or more you can't tell which leg carries"
    got: "The leg reads in at least four, but some tilts are wrong when you check"
    clean: "All five read, and every tilt matches the photograph"
    effortless: "All five read and match, and you never stopped to work out the tilt"
```

A counted one, in a tree of strength:

```yaml
- id: pull-up-weighted
  name: Weighted pull-up
  skill: weighted-pull-up
  do: "From a dead hang until the chin is over the bar, down under control."
  minutes: 3
  count: 6 reps
  values: [weight kg]
  measure: pull-up
  results: { clean: "Every rep from a dead hang to the chin over the bar" }
```

## Locks

- `node` is what a skill grows from. It draws the line. Give one, or two where paths really meet.
- `needs` is another skill it waits for, with no line. Use it across areas.
- Ask of every lock: can someone at Iron in the first one still try the second? If they can, take the lock out. A line may still show the usual order, because a locked skill can be practised anyway.
- Bronze opens the next skill, and that can take a day. So lock on the skill itself and not on how good someone must be at it.
- Let several paths run side by side. A chain of ten in a row is a course. Two to five skills in each area are open from the first day, and most skills in Basics hang near the area itself.
- A skill hangs from one in its own step or an earlier one.
- No circles, and nothing that waits for a whole area.

## Modules

A module is five to eight skills that are good to learn together, with a routine of 15 to 30 minutes. It is where the order of a course belongs. Modules are optional and come after the skills.

- Take the skills from two or three areas, so a session has some variety.
- Start with a `revise` step for old skills, then three to five exercises, hardest in the middle, and end with something whole that uses them.
- A step can plan each set of a counted exercise with `plan`, a line for each: `"warmup 5"`, `"6 weight=10"`, `"max"`. `with: [other-exercise]` does others in turn in every set, as a circuit, and a line then has a part for each: `"6 weight=10 + 12"`. `rest: 90` is the seconds between sets. Never write a weight the user has to grow into: they start from what they did last time.
- Make the first module only from skills that are open on the first day, and let each one after it build on those before.
- A few for the start of the tree are enough. The user makes their own later.

## The order of work

1. **Sources.** List what you have, what each is good for and what is missing.
2. **Areas.** The names, what each holds and its borders. Show the user and wait.
3. **One area at a time.** Read its sources, write its skills step by step, then its locks. Start with an area others depend on.
4. **Check** by the list below, and fix what fails.
5. **Exercises**, then modules.
6. **Report** in a few lines: how many areas and skills, what is yours, where sources disagree, what no source covers.

Rebuilding a tree that exists: start from the areas again rather than sorting old nodes into new places. Then go through every old node and decide whether it stays or goes. Anything that is practised by itself stays a skill. Merge two only when they are a very close pair. Keep the id of each skill that stays, because its XP is stored under it. An import adds and changes nodes and never takes one out, so list the ids that go, and remove them with `skill.tree.change` or give the new tree a goal of its own. What pointed at them stays behind, so clear up afterwards (see below).

## Check before you hand over

- [ ] No area is a book, a chapter, a stage or a course.
- [ ] Every area says what it holds, and no skill is in two of them.
- [ ] Read only the names, area by area. Each one completes "I am getting better at …".
- [ ] No name holds a count, a time, a level, an author, or the word test, drill, exercise, module or lesson, unless the field itself uses it.
- [ ] Pick five skills at random and describe Iron and Diamond for each. If you can't, it isn't a skill.
- [ ] Each area has skills in every step. Where the last two are thin, the report names the sources that would fill them. No skill was invented, folded or moved to fill a step.
- [ ] Every skill has one exercise. No node holds two ways of practising behind one name, and nothing that is practised by itself was made an exercise of another skill.
- [ ] Someone who knows nothing can start in every area, or the reason they can't is a real one.
- [ ] No long single chains, no circles, no locks that only keep an order.
- [ ] Every skill has a description, what it asks for and a source, or is marked as yours.
- [ ] The four results of each exercise are different things you can see.

## In the app, with Lifeboard's tools

You have no files there. The user approves each stop.

- **A new tree.** `library.find` and `library.read` to read the sources, `field.start` to begin, then `field.read` for what the stop wants and `field.write` for it: first the areas with what they hold, then the skills of one area. Write one step of difficulty in each call, so a long area doesn't have to fit in one.
- **A tree or syllabus from videos.** See Working from videos. `skill.syllabus.read` with `videos: true` lists every video with the skills it is there for.
- **A tree that exists.** `skill.tree.read` one area at a time with `under`, then `skill.tree.change` with everything that belongs together in one call. `practice.teach` writes a description, a test or a drill for one skill.
- **Exercises and modules.** `skill.import` with a `goal` that is the tree's id, `exercises` and `modules`, and no `tree`, once the skills are in the tree. It replaces the exercises that goal had, so send all of them each time. For one or a few, use `skill.syllabus.change`, which leaves the rest alone. Sets already logged keep the minutes their exercise had. When those were a mistake, `practice.recount` gives them the new ones.
- **After a rebuild, clear up.** Wait until the user has accepted the new tree, then:
  1. `skill.syllabus.read` with nothing. Its `leftovers` are entries no syllabus lists, and entries, exercises and modules for skills that are gone. Read a syllabus by name to see the entries of the old one.
  2. `skill.syllabus.change` in one call: tag what still teaches something with the new skills, and delete the rest. Deleting a whole syllabus also deletes the tree made from it, its exercises and its modules, unless you add `keep: true`. Entries can hold ticks, and the user sees how many would go, so say which books you mean to delete and why.
  3. `practice.read` with nothing. `inNoTree` is practice of skills that are gone. `practice.move` puts it under the new skill where that is the same ability. Leave the rest: it stays in the log and does no harm. `practice.unlog` deletes it, by day or skill, and only when the user asks for that.
  4. Read the leftovers again, and tell the user what is left and why.
- If a book has no file in the Library, ask for it. Don't write skills from what you remember of a book and put its name on them.

## In the repository, as a file

A tree is a YAML file in `syllabi/`, dropped on a board to import it. The format is in the description of `skill.import` (`packages/syllabus/src/syllabusCommands.ts`), and `syllabi/balisong_unified.yaml` shows exercises and modules in use. Take the format from it, not the shape: some of its branches are books and some of its nodes are goals.

```yaml
goal: guitar                # short id, never changed later
name: Guitar
tracks: []                  # optional: the books and videos in the order to use them, each tagged with its skills
tree:
  id: guitar
  name: Guitar
  nodes:
    - { id: root, name: Guitar, kind: root, icon: guitar-pick }
    - { id: chords, name: Chords, kind: pillar, icon: music, about: "Fretting and changing chords. Strumming is in Rhythm.", requires: [{ node: [root] }] }
    - { id: open-chords, name: Open Chords, about: "…", requires: [{ node: [chords] }, { manual: "…" }], source: "…" }
exercises: []
modules: []
```

- An area is a `pillar` that requires only the root and has no `manual`. A skill has no kind. `theory` is for knowledge. Don't use `keystone` or `method`.
- Icons are Tabler names. Give one to each area and leave skills without.
- Mark the steps with comments: `# Basics`, `# Whole Tasks` and so on.
- A course's own order goes in `tracks`, with each lesson tagged with the skills it teaches.
- Add the file to `packages/syllabus/src/content.test.ts`, which checks that every id, lock and exercise resolves.
