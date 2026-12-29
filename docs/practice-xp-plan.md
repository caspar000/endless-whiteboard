# Practice with XP and ranks

Replaces passes (9 of 10 clean, then 3, 5 and 10 passes) with XP, ranks and written routines. Agreed with the user on 2026-12-29, in three rounds of questions. Tested first on five balisong modules. All seven phases were built on the same day.

The look is `docs/practice-xp-mockup.html`, which the user approved. The earlier points build on `t3/learning-points` was rejected. Nothing is taken from it.

## How a skill earns XP

You do a set, then press one of four buttons. Each exercise says what they mean for it.

| XP for a set | Missed | Got it | Clean | Effortless |
|---|---|---|---|---|
| Iron | 2 | 6 | 10 | 14 |
| Bronze | 1 | 6 | 10 | 14 |
| Silver | 0 | 6 | 10 | 14 |
| Gold | 0 | 0 | 10 | 14 |
| Platinum | 0 | 0 | 0 | 14 |
| Diamond | 0 | 0 | 0 | 14 |

"Got it" alone reaches Gold, and "Clean" alone reaches Platinum. Diamond takes "Effortless".

| Rank | Iron | Bronze | Silver | Gold | Platinum | Diamond | Full |
|---|---|---|---|---|---|---|---|
| Starts at | 0 | 50 | 150 | 400 | 900 | 1,800 | 3,000 |

The XP in Diamond, up to 3,000, is a reserve against fading.

A set's XP is multiplied by:

- **Repeats.** The first set of a skill that day counts in full, then 0.75, 0.5, 0.25, and 0.1 for the rest. While a skill is Iron every set counts in full, so Bronze is possible in a day.
- **Rest.** 1 + 0.25 × log2(days since the skill was last practised), up to 2. That is 1.25 after two days, 1.7 after a week and 2 after sixteen days.
- **Momentum.** 5% for each step, up to 25%. A day with five minutes of practice on anything adds a step. The first missed day costs nothing, and each one after it takes a step off.
- **Length.** The square root of (minutes ÷ 1.5). The table above is for a set of about 90 seconds. A 20-minute drawing done Clean pays about 37, close to what 20 minutes of repeated sets pay.
- **Recovery.** 3, until the skill is back at its best XP.

Reaching Bronze opens the skills that grow from it. A locked skill can be practised too, and reaching Bronze opens it.

### Why these numbers

No study gives XP values or thresholds. They are tuned so that a simulated learner, doing three sets every second day, reaches Bronze in 1 week, Silver in 2, Gold in 4, Platinum in 8 and Diamond in 13. That is about 45 visits for Diamond. In [one lab study](https://www.biorxiv.org/content/10.1101/201095v2.full.pdf) a simple response was not a habit after 4 days of practice and was after 20, so doing a harder movement without thinking should take longer than 20 days.

## Fading

- Nothing for 30 days after a skill was last practised.
- Then its XP drains evenly, to the floor of its rank at 6.5 months.
- It then drops into the rank below and drains through that in the next 6.5 months, and so on. It stops at the floor of Bronze, so nothing it opened locks again.
- The bar, the tree and the skill list show the drained XP, not the XP it had.
- A holiday stops it.

The 6.5 months are the time in which [a review of 457 reports](https://pubmed.ncbi.nlm.nih.gov/40455501/) found half of the gains in accuracy were lost. The user chose to drain a whole rank in that time.

## Areas

Each branch is an area, and the whole tree has a rank from the average of its branches. An area's bar is the average of its skills: Iron 0, Bronze 20, Silver 40, Gold 60, Platinum 80, Diamond 100.

| Novice | Apprentice | Journeyman | Adept | Expert | Master |
|---|---|---|---|---|---|
| 0 | 20 | 40 | 60 | 70 | 80% of skills at Platinum or above, 30% at Diamond |

In the art tree the difficulty groups now called Novice to Master get other names when that tree is built.

## Exercises, modules and routines

All of these are written in the syllabus file, and none of them knows about knives. An exercise has:

- the skill it trains,
- other skills it uses, if any,
- what to do, for how long, and how many sets,
- what each of the four results means,
- what to show: a video with a start and end, a book page, or a picture.

An exercise that uses other skills gives its XP to its own skill. The skills it uses count as visited, which starts their fading over. A song uses chords, a figure drawing uses gesture and proportion, and a balisong combo uses its tricks. After free practice you pick the skills you used, and the same applies.

A module is a group of five to eight skills with a suggested routine. A skill with no written exercise uses the test from its tree and general wording for the four results.

```yaml
exercises:
  - id: aerial-tens
    skill: basic-aerial
    uses: []
    do: "Ten in a row. Throw from the safe handle, one full turn, and catch the same handle."
    minutes: 1.5
    show: { url: "https://www.youtube.com/watch?v=...", from: "0:42", to: "1:15" }
    results:
      missed: "Dropped more than five, or caught the bite handle"
      got: "Caught most, with some grabs"
      clean: "Nine or ten, no grabbing"
      effortless: "Ten, and you could talk while doing it"
modules:
  - id: first-aerials
    title: "First aerials"
    skills: [basic-aerial, icepick-aerial, wrist-bump, helix, fan-transfer]
    routine:
      - { revise: 2, minutes: 3 }
      - { exercise: aerial-tens, sets: 3, minutes: 5 }
```

A routine is a suggestion. You can start it, save it to your routines, change your copy, or build your own. `revise` is the one step the app fills in: the skills left longest, with the days since, and you can swap them. The automatic session planner goes.

## Assessment

For after a long time away. It works through one area at a time.

1. It starts with your highest rank in the area, on the skills left longest. No warm-up.
2. Clean or better on one of two skills means that rank holds, and it becomes the baseline.
3. Otherwise it goes one rank down and repeats.
4. It suggests moving tested skills that failed, and untested ones above the baseline, down to the baseline. You accept or refuse each one.

A skill moved down earns triple XP until it is back.

**Monthly check-up.** Practice shows a card once a month: one set each of the five skills left longest. "Not now" hides it for a month. There is no notification. A skill that holds its rank after 30 days or more gets its drained XP back and fades 25% slower from then on. One that doesn't fades 20% faster. A rank never takes less than 3 or more than 18 months to drain.

## Settings

Every number here is under Practice settings › Advanced. The log is scored again when one changes, and you see which skills would move before you save.

## The old log

Every skill that was unlocked, solid, mastered, ticked or had a pass becomes Bronze. Old entries stay in the log and stay readable. Nothing stored is rewritten.

## The test modules

| Module | Skills |
|---|---|
| First openings | Basic opening, Reverse openings, Quickdraw, Latch drop, Icepick opening, Horizontal opening |
| Rolls and fans | Thumb rollover, Wrist pass, Index rollover, Basic fan, Backhand twirl, Whip |
| Chaplins and hand changes | Chaplin, Reverse chaplin, Handy switch, Transpose, Transfer loop, Icepick transfer |
| First aerials | Basic aerial, Icepick aerial, Wrist bump, Helix, Fan transfer |
| First flow | First combos, Fan combos, Beginner flow |

## Phases

1. **Rules.** XP, ranks, fading, momentum, areas and the old log, worked out from the log with tests. Trees read ranks instead of passes. Tier tests go: a keystone is a skill with its own exercise.
2. **Syllabus.** `exercises` and `modules` in the file format, saved in the vault, exported again, and handed to Practice through the skill tree's sources, so neither extension imports the other.
3. **Practice screen.** The mock-up: the runner, the bar, flying XP, sound with a mute button, the rank-up, the summary, free practice, and suggested, saved and own routines. Works on a phone and respects reduced motion.
4. **Tree and list.** Metal colours and badges on both tree looks, fading shown on them, counts per rank on a branch, area ranks, and skills sorted by rank. Gold now marks a finished branch, so that mark changes.
5. **Assessment.** The assessment, the check-up and recovery.
6. **Balisong.** The unified tree goes into the repo, with exercises, criteria, clip times and routines for the five modules.
7. **Finish.** Advanced settings, the agent's tools, commands, Help, README, and browser tests that practise a routine from start to rank-up.

Work goes on this branch and becomes one pull request into `develop`. Before a release, the user makes a server backup.

## Out of scope

- An assessment that places a beginner in a new tree.
- Exercises for the rest of balisong, for cardistry and for art. They wait for the test.
- Film, book and other syllabus skills keep Bronze, Silver and Gold as they are.
- Theory keeps its quizzes, and skills performed for people keep their manual tick.
- Daily streaks that break, reminders, and a speed bonus.
