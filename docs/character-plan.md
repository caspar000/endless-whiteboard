# New sets and the character page

Agreed with the user in five rounds of questions on 2026-12-30. Both parts were built the same day. Two parts: sets that are logged rep by rep, then a page that shows how the user stands in every area of life they want to track.

Pictures: `docs/practice-sets-mockup.html` for the sets, `docs/character-mockup/prototype.html` for the page.

# Part 1. Sets

## What a routine is

A routine is a list of blocks. A block has as many sets as wanted, and works on one exercise or on several done in turn (a circuit, a superset, a combo). The recall and revise steps of today stay as they are.

- A set is a normal set, a warm-up, or a max set (as many good reps as you can).
- Each set has its own target: reps, seconds or metres.
- An exercise can have extra values to fill in, such as weight. The exercise says which. Each set starts with the values of the last time.
- Rest between sets is optional and counts down.
- An exercise with nothing to count (a drawing, a piece of music, 20 minutes of meditation) is a whole piece. It keeps the four buttons Missed, Got it, Clean and Effortless.

Exercises that exist today have no count, so they keep working as whole pieces until a count is added to them. Saved routines are read as blocks of one exercise.

## Logging

Three ways, chosen in the routine and changeable during practice:

- **Each set.** Type or step the number of good reps, then tick the set.
- **Each rep.** The four buttons Missed, Got it, Clean and Effortless for every rep. (It was two, landed and missed, until 2 January 2027.)
- **Freely.** Pick a skill, count what you do, switch whenever you like.

The session shows one set at a time or the whole list, with last time's numbers beside each set.

The count decides the result. 90% or more landed is Clean, at least half is Got it, less is Missed. After a Clean set there is one more button, Effortless, for when the form held without thinking about it. When each rep was judged, the set is Effortless or Clean when 90% of its reps were at least that, Got it when half were at least Got it, and Missed below that.

## XP

XP measures how well a skill is done, never how strong you are.

| In a normal set of ten | XP |
|---|---|
| Each landed rep | 0.8 |
| Clean, once for the set | 2 more |
| Effortless, once for the set | 4 more on top of Clean |
| Each missed rep | 0.2 at Iron, 0.1 at Bronze, nothing after |

A perfect set still pays 10, or 14 when Effortless, as today. A normal set of five pays 1.6 a rep, so heavy sets of few reps aren't worth less. Seconds and metres pay by the share of the target reached.

- **From Gold up,** reps pay in full only when the set was Clean, and from Platinum up only when it was Effortless. Otherwise they pay a quarter. The bar shows XP that waits for the end of the set as stripes.
- **Later reps of the day** pay less, counted in blocks of a normal set: 1, 0.75, 0.5, 0.25, then 0.1. At Iron everything pays in full. This is today's rule, by rep.
- Warm-ups earn nothing. Max sets pay for their good reps like any other.
- Rest, momentum, length and recovery work as they do now.
- Sets already logged keep their XP.

- **When each rep is judged,** it earns its share of a whole set that went that way, whatever the rest of the set did. In ten reps at Silver that is 0.6 for Got it, 1 for Clean and 1.4 for Effortless. Where the rank pays nothing for that answer, it earns a quarter of what it does at Iron. Nothing waits for the end of the set.

Example, a Silver skill, first set of the day, 7 of 10 landed: 7 x 0.8 = 5.6 XP, before the rest and momentum bonuses. With 10 of 10 it is 8 + 2 = 10.

## Agent tools

- `practice.routine.read` and `practice.routine.change`: read, make, change and delete saved routines, with every change shown before it is saved.
- `practice.log` takes reps, values and circuits.
- The syllabus format and `skill.syllabus.change` take an exercise's count and its extra values, and the skill tree guide explains both.

# Part 2. The character page

An extension of its own with a page called Character.

## Attributes

| Pillar | Attributes |
|---|---|
| Physical | Muscular strength, Muscular endurance, Cardio, Power, Speed, Flexibility, Agility, Balance, Coordination, Reaction time, Body composition |
| Mental | Focus, Visualization, Knowledge, Reasoning, Strategy, Languages, Creativity |
| Practical | Empty. The user fills it in. |

Attributes can be added, renamed, moved, starred and removed. A view groups the same attributes in another way. My pillars and D&D come with the app, and own views can be saved.

## Letters

| E | D | C | B | A | S | SS | SSS |
|---|---|---|---|---|---|---|---|
| start | better than 20% | 50% | 80% | 95% | 99% | 99.9% | near the world's best |
| 0 | 20 | 35 | 50 | 65 | 80 | 90 | 97 |

The percentages are of people who do the thing, by age and sex where the data has them. The last row is where each letter starts on the 0 to 100 score. Averages use that score, so they don't bunch up at the top.

## Where a score comes from

**From results,** for strength, muscular endurance, cardio, power, speed, reaction time, body composition and Strategy. A result is a number with a day: a lift, a 5 km time, a jump, a chess rating. It is compared with a published table for that measure. Every table names its source on the page. The best measure counts, so one sport is enough for Cardio and a missing sport never costs anything.

**From a tree,** for the rest, and for anything that has no result yet. It is marked as an estimate. The rank of an area gives the letter:

| Novice | Apprentice | Journeyman | Adept | Expert | Master |
|---|---|---|---|---|---|
| E | D | C | B | A | S |

SS and SSS need a measured result, because a tree can't show how you compare with other people.

An attribute can have several trees or areas as its main source, and others as a small one. The best main source sets the score. Every other main source adds 10% of its own score, and every small one adds 5%, up to the start of S. Example: balisong at 50 and cardistry at 40 give Coordination 50 + 4 = 54.

Some attributes are made of parts and show their average:

- **Muscular strength:** chest, back, shoulders, arms, core, legs. An exercise says which it trains. Weighted sets give an estimated one-rep max, which is compared at the user's body weight. Calisthenics without a weight counts through its tree.
- **Body composition:** body fat % and muscle for height. The user types in weight, body fat and muscle mass from the scale. The top grade for body fat is a healthy athletic range, and going below it earns nothing more.

Languages use A1 to C2 as D, C, B, A, S, SS. This is an estimate too.

## Rules

- Nothing feeds the character until the user or the agent connects it. No culture tree is connected.
- Chess counts towards Strategy. Its board vision and blindfold exercises can count towards Visualization.
- Focus is fed by a 20-minute meditation exercise in a tree.
- A pillar is the plain average of its attributes. Stars mark what the user focuses on and don't change the maths.
- Empty attributes are skipped, or count as 0 with a setting.
- Results fade like skills: nothing for 30 days, then down to the start of their letter by 6.5 months, then a letter for each 6.5 months after that, never below D. Body composition and chess rating fade the same way.
- "Best ever" is a setting that shows scores without fading. Targets are optional and off.
- There is no overall level.
- Scores are always worked out from the log, the results and the trees. Neither the user nor the agent can type one in.

## The page

- Space for the 3D figure, a realistic one of normal proportions, to be designed later.
- One chart, opening on every attribute, with a switch to the groups of the view.
- A card for each pillar with its letter. It opens the pillar's own chart and list.
- An attribute opens a page with its score, what feeds it, its parts, its results and their history. Measured ones show a bell curve with "You" on it, and everyone else as a second curve where a source for that exists. Estimated ones show how many skills are at each rank.
- On a phone everything stacks in one column.

## Agent tools

Read the character, add and correct results, connect trees, and change attributes and views. Every change is shown before it is saved.

# Build order

1. **Reps in the log and in XP.** The set format, the XP rules, tests for old logs coming out unchanged.
2. **Practising with them.** One at a time, the list, each rep, circuits, warm-ups, rest, free logging.
3. **Making routines.** The block editor, the agent's routine tools, counts in syllabi, the guide.
4. **Attributes, views and results.** What is saved, how scores are worked out, connections, agent tools.
5. **The page.** Charts, pillars, attribute pages, entering results, settings.
6. **The tables.** Published norms for the first measures: main lifts, push-ups and pull-ups, running, jump, reaction time, body fat, muscle for height, chess. A measure with no trustworthy table falls back to the tree or shows only its history.

Parts 1 to 3 are one pull request into `develop`, 4 to 6 another. Each new thing reaches the command palette, Help and the README. A release waits for the user's word and a server backup, since practice data gets new fields.

# As built

Where the build had to choose something the plan left open:

- A languages result doesn't fade. It says what level you have, not what you did on a day.
- A tree connected to the whole of an attribute made of parts stands in for each part that has nothing of its own.
- Attributes made of parts show the curve of one part at a time. An average of six parts has no place on a curve of real people.
- No source gives numbers for people who don't do a thing, so there is one curve and it names who is in it. For body fat, reaction time and jumps those are ordinary adults.
- Chess on a site and Human Benchmark take the percentile the site shows you, because neither publishes a table that can be checked.
- Someone who hasn't given a date of birth is compared with people of 30, and the page says so.
- Core strength and the attributes without a table (flexibility, agility, balance, coordination and most of the mental ones) go by trees alone.

# Later

The 3D figure, Practical, automatic imports from a scale or watch, a reaction test inside the app, a record of predictions for Reasoning.
