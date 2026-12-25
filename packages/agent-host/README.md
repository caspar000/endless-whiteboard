# @lifeboard/agent-host

Runs Claude Code, Codex or OpenCode against your boards, so the agent lives in a panel inside Lifeboard instead of in a
terminal somewhere else.

## How it fits together

```
  you  ──▶  agent panel  ──WebSocket──▶  agent-host  ──▶  claude, codex
            (in the app)     127.0.0.1    (this pkg)       or opencode
                  ▲                            │             │ board tools
                  └────── turn events ─────────┘◀────────────┘
                                               │
                                          the live editor
```

This is the sibling of `@lifeboard/mcp-server`, and the difference between them is the whole point:

| | `mcp-server` | `agent-host` (this) |
|---|---|---|
| Launched by | an agent, over stdio | the desktop app or the dev server |
| Runs a model | no, it relays | yes |
| The app is | driven from outside | driven from its own panel |

Both answer the same handshake. The app holds a connection to each at once, and learns from the `chat`
flag in the welcome which one the panel can talk to.

## Setup

None. Two things start it, each on a free port with a token that is new every time:

- The desktop app bundles this package and runs it as a process of its own (`apps/desktop/src/agentHost.ts`).
- `pnpm dev` builds it and the dev server runs it (`apps/web/vite/agentHost.ts`). `LIFEBOARD_NO_AGENT=1`
  stops that.

It runs the agents installed on the machine, with the logins they have. `install.ts` finds each: the `PATH`,
the usual install folders, then your login shell. It asks each whether it is signed in and which models it
has, and sends the answers to the panel, which shows what to do when something is missing. Sign in there
runs `claude auth login` or `codex login`. OpenCode's login needs a terminal.

## The agents

`agent.ts` says what one is. `index.ts` has one of each and gives the panel's messages to the one whose chat
is open.

- **Claude Code** (`claude.ts`) runs through its SDK: `claudeCli.ts` is the install and `session.ts` the
  conversation. It keeps its own transcripts.
- **Codex** (`codex.ts`) runs as `codex app-server`.
- **OpenCode** (`opencode.ts`) runs as `opencode acp`, and gets the board's tools from `boardServer.ts`.

The last two share `hostedAgent.ts`, which runs a process per conversation and writes the chat down in
`~/.lifeboard/agent/chats` (`chatStore.ts`). `LIFEBOARD_AGENT_DIR` puts all of this somewhere else.

To run it by hand, `pnpm agent` starts it on 8787. Paste the token it prints into **Settings → Agents** and
switch the bridge on.

| Option | Env var | Default |
|---|---|---|
| `--port` (`0` binds an ephemeral one and reports it) | `LIFEBOARD_AGENT_PORT` | `8787` |
| `--token` | `LIFEBOARD_AGENT_TOKEN` | generated per start |
| `--model` (Claude's *fallback* — the panel sends a model per turn) | `LIFEBOARD_AGENT_MODEL` | whatever Claude Code would pick |
| `--origin` (repeatable) | — | any loopback origin |
| which command to run | `LIFEBOARD_CLAUDE_PATH`, `LIFEBOARD_CODEX_PATH`, `LIFEBOARD_OPENCODE_PATH` | the one it finds |

## What the agent can and cannot do

It gets the operations the connected tab offers, plus the web so it can research something and put the
answer on the board. It gets **nothing else** — no shell, no filesystem, no subagents. Codex has no web
either.

An agent belongs here only with a test that runs the real program against a model asking for a shell and for
files, and shows them refused. `codex.test.ts` and `opencode.test.ts` are those tests. They are skipped where
the program isn't installed, except in CI. Before using either, the host also asks the installed version
whether it can still be limited (`canBeLimited` in `codex.ts`, `isLimited` in `opencode.ts`), since you
update them and not Lifeboard. A version that can't isn't run.

### Claude Code

That boundary is one pure function, `decidePermission` in `session.ts`, and it is asserted directly
in `session.test.ts` rather than inferred from how the model behaves. A model declining to read a
file proves it was well behaved, not that it was prevented, and those are very different properties.

These hold the boundary up:

- **`tools` lists only the two web tools.** Claude Code's own shell and file tools are not in the
  conversation at all, so there is nothing for the gate to refuse.
- **`strictMcpConfig`** leaves out the MCP servers you set up for your own projects.
- **`allowedTools` is deliberately empty.** A bare name there auto-approves a tool *before*
  `canUseTool` is consulted, which would leave two places deciding what may run and only one of them
  auditable. Everything reaches the gate instead.
- **`settingSources: []`.** Your own `CLAUDE.md` and Claude Code settings are not loaded. They
  describe whatever repository you last worked in, and their permission rules could re-enable the
  very tools the gate exists to withhold.

Everything the agent does lands in the board's undo history, one step per operation — the same as
the MCP path, because it is the same operations.

## Notes for anyone changing this

- **A conversation is one long-lived streaming-input `query()`**, not a fresh query per turn. That
  is what gives it an open input channel — so a follow-up can be queued mid-turn and steer work
  already running — and it is what makes the SDK's control requests available at all. The two things
  the per-turn shape used to buy are recovered rather than given up: the tool list follows the live
  manifest through `setMcpServers`, and the *gate* re-reads the manifest per call, so a withdrawn
  operation is refused from that instant; and "stop" is `Query.interrupt()`, which halts at a safe
  boundary and leaves the conversation able to carry on.
- **Model and reasoning effort arrive with every prompt**, chosen in the panel's composer. A change
  is applied to the *running* conversation with `setModel` and `applyFlagSettings` rather than by
  starting a new one, because the context somebody is halfway through is precisely what they do not
  want to lose when they reach for a stronger model. `session.ts` compares the request against what
  the conversation is already running, so an unchanged selection costs nothing;
  `selection.test.ts` pins all of that against a mocked SDK.
- **The SDK wants a Zod shape; the manifest carries JSON Schema.** `tools.ts` translates between
  them, and refuses anything outside node-kit's closed parameter space rather than approximating it.
  A parameter shown inaccurately produces a call that validates in the host and fails in the app.
- **The board tools are `alwaysLoad`, not deferred behind tool search.** The SDK's default is to tell
  the model a server exists and make it call `ToolSearch` to learn what that server offers — the right
  trade for a machine with twenty servers attached, the wrong one for the single server this panel
  exists to drive. Every conversation was opening with a search for tools it was always going to use.
  `tools.ts` sets `_meta['anthropic/alwaysLoad']` on each tool, which is what
  `createSdkMcpServer({ alwaysLoad: true })` does; this server is a raw `McpServer`, so it sets it
  directly.
- **Each turn is prefixed with a `<lifeboard-context>` block** naming the open board and the user's
  selection (`formatTurnContext`). The panel knows both, so making the agent call `board.list` and
  `view.selection` to find out was spending a model turn on what was already on screen. Those
  operations still exist, for the cases the block cannot cover — a background board, or a selection
  the user changed mid-turn.
- **The context-window figure comes from two different fields, and mixing them up is the hazard.**
  `result.usage` is *per-turn* in a streaming-input session, which is what "how full is the window"
  means; `result.modelUsage` is *cumulative*, so it is read only for `contextWindow`. Cache reads
  count toward the window — a cached prefix is still in front of the model. `contextUsageFrom` in
  `session.ts` is the one place that does this, and `context.test.ts` pins it.
- **Text arrives twice** — as `delta` while the model writes, then as one authoritative `text` when
  the block closes. Deltas can be shed under load, so the transcript is built from `text` and
  `delta` is only ever a preview. See `ChatEvent` in `mcp-server/src/protocol.ts`.
- The app and this host update separately: the app with every deploy, the host when a new desktop app is
  installed. So the handshake takes a range. The host lets in any app from `MIN_APP_VERSION` up, and the app
  refuses a host older than its `MIN_HOST_VERSION`, asking for a newer desktop app. The wire types live in two
  copies, `mcp-server/src/protocol.ts` and `apps/web/src/agent/protocol.ts`. Change both and bump
  `AGENT_PROTOCOL_VERSION`; raise a minimum only when the older side can't work any more.
