# Notes for agents working in this repo

- **Deploying** to https://lifeboard.darkroomlab.net: follow `docs/deploying.md`. Every push to `main`
  deploys itself, so merge or push to `main` only when the user asks, and ask them for a server backup
  first when a change touches stored data. Day-to-day work goes on `develop`.
- **What the app is, and what to know before changing it:** `README.md`, especially *Things worth
  knowing before you change something*.
- **Adding something the user can do** (a node type, a command, an import): `.claude/skills/extension-surfaces/SKILL.md`
  lists every place it has to reach (⌘K, Help, README).
- **Titles:** every title in the app starts each word with a capital: "Muscular Strength", "What Feeds It",
  "Markdown Notes". It covers names (attributes, skills, measures, groups, views, extensions, node types) and
  the headings of pages, sections, windows and Help. Small words (a, of, the, in) stay small. Buttons, commands,
  field labels and whole sentences keep sentence case. Use `titleCase` from node-kit for a name someone types;
  `apps/web/src/titles.test.ts` checks the rest. This goes before any general advice on sentence case.
- **Package manager:** pnpm. After changing `packages/canvas-editor` or `packages/canvas`, rebuild their
  type declarations (`pnpm types:canvas`) before typechecking the apps.
