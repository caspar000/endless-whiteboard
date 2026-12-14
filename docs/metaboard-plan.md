# Boards inside boards

A board can hold other boards as embeds. An embed is a resizable box that shows another board; double-click it
to work inside that board without leaving the one you are on. The user keeps a board per activity (music,
film, literature, balisong) and wants one board that shows them all, with sticky notes and the rest of the
tools around them. "Metaboard" is the user's word for such a board, not a product term.

Agreed with the user on 2026-12-13, after a grilling session. Built in four phases, stopping after each for
the user to try it.

## Decisions

- **Built in, not an extension.** The embed is a core node type (`node.boardEmbed`), registered by node-kit
  with no owning extension, like the retired item and rollup types: always on, never in Settings →
  Extensions, and in the server's schema with no extra wiring. Its drawing comes from the app, which
  knows the boards (`setBoardEmbedView`).
- **Any board can embed boards.** No board kind, no badge.
- **What it shows: the inner board, editable in place.** One editor per board, as the tabs already run
  them; the inner board's editor is drawn inside the embed, and the dock, keys and wheel go to whichever
  board has focus. A single editor holding both boards would mean splitting one store across sync rooms,
  so it is not on the table.
- **Focus moves by entering.** Double-click an embed to enter it; Esc or a click outside leaves. While
  inside, its border takes the accent colour and grows thicker, a pill reads "Editing *name* · Esc to
  leave", and the board around it dims a little. Until entered, an embed is a shape like any other.
- **New shapes land where focus is.** Inside an entered embed, a sticky goes on the inner board; outside,
  on the board you are on. Shapes laid over an embed from outside are not attached to it.
- **Dragging a shape across the edge is not in the first version.** Copy and paste between the two works.
- **Undo follows focus**, one history per board.
- **The window is saved on the embed.** It starts fit to the inner board's content, and what you pan or
  zoom to while inside stays with that embed (`camera` in its props), so two embeds of one board can
  show different parts. The board's own camera is never moved by it.
- **Resize, as every node does.** A plain drag grows the window at the same zoom; Shift-drag scales it,
  the inner zoom growing with the box (`lifeboard:scale`).
- **Its own paper.** The inner board is drawn on its own dotted paper and colour, so the edge between
  the two boards is plain, and so is where a new sticky will land.
- **The label** sits above the top-left corner, as a frame's does: the board's icon and name, and an
  Open button on hover that opens the board in its tab.
- **Nesting.** Embeds in an embedded board show its preview picture, never a live board, counted from the
  board you opened; entering an embed does not change that. So a loop can't happen; an embed of the board
  it is on shows a placeholder.
- **Live budget.** An embed is live while on screen and over about 200 px across; otherwise it shows the
  board's preview picture and its editor unmounts. At most 6 live at once, the largest first; the entered
  one always. The number is a starting point.
- **Same vault only.** The picker lists the boards in the vault of the board you are on, so an embed
  works on every device that opens it. An embed whose board is gone shows "Board deleted" with Remove.
- **Access.** Someone who can see the board you are on but not the embedded one (a share link) sees
  "Private board", nothing more. Entering needs edit rights on the inner board; a view-only one can be
  entered to pan and zoom.
- **Phone.** Embeds show, read-only. Tapping the label opens the board. No entering below 768 px.
- **Search and the agent** see the embed as a shape named after its board, not what is inside it.
- **Names.** "Board" in the dock, "Embed board…" in ⌘K.

## How it fits what is there

- Each board is its own store: its own IndexedDB database (local boards, kept in step between copies by
  `TLLocalSyncClient`'s BroadcastChannel) or its own socket (server boards). An editor is tied to one
  store. The app already runs up to 8 editors at once for the tabs, and `focusOnly` in `App.tsx` hands
  the keyboard to one of them; entering an embed is the same handover.
- The board you are on is drawn under a CSS transform (its camera). An editor drawn inside that transform
  measures its viewport with `getBoundingClientRect` and would be off by the outer zoom. So the live
  editor sits inside the embed's element under the inverse of the board's zoom and the box's
  Shift-scale: its element is as big on screen as its size says, and the zoom goes to its camera. It
  stays in the board's order of shapes, so a sticky laid over an embed is drawn over it. tldraw measures
  its element only once a second, so the embed tells it whenever the box moves or resizes.
- An embed's editor runs on an in-memory copy of its board's store, kept in step with it
  (`mirrorStore.ts`), because sharing the store would share its camera. The copy is taken from the
  board's tab when it has one open. Otherwise the embed loads the board itself: a local one from this
  device's database under a session of its own, a server one over its own socket.

## Phases

1. **The embed, showing the preview picture.** The core node type and its props (`boardId`, `camera`), the
   board picker shown in an empty embed (same vault, the current board left out), "Embed board…" in ⌘K
   and the Board tile in the dock, dragging a tab onto the board, the label with Open, placeholders for a
   deleted board, a private one and the board itself, resize and scale. Double-click (tldraw's editing
   state) shows the picker to swap the board until phase 3 makes it enter; Open opens it.
2. **Live, read-only.** The inner editor drawn and clipped over the embed, its paper, the saved camera,
   the live budget, the preview picture past depth 1, the store shared with an open tab. Built: an
   embed fits its board's content until it is resized, which saves the window it had. A board in a
   tab behind the one in front has no live embeds. An embed waits 150 ms before going live and 1.5 s
   before going back to the picture, so zooming past one doesn't load its board. An imported board
   that hasn't been opened yet shows its picture.
3. **Entering.** Double-click to enter, Esc or a click outside to leave (entering is the embed's editing
   state, so the select tool already does both); tools, keys and the wheel follow
   focus; undo per board; the accent border, the pill, the dimming; edit rights checked. Built:
   - Swapping the board moved from double-click to a Change button beside Open. Both sit above the box's
     right corner, clear of the selection toolbar.
   - Esc lets go of a selection inside first, then leaves. Switching tabs leaves too.
   - The embed's editor mounts its tldraw UI only while entered: its keyboard shortcuts, clipboard and
     text toolbar. Its dock is drawn in the place the board's own dock leaves for it (a portal).
   - The board around an entered embed keeps its focus flag. An editor that loses it completes what it
     is doing, and that would end the editing that entering is. The embed's editor takes the page's
     focus, and the first editor to handle a key marks it, so the outer one skips it.
   - Pans and zooms inside are saved on the embed, outside the board's undo history.
   - Edits made from an embed of a local board that isn't open in a tab update its "last edited" time
     when you leave, so its preview is redrawn the next time it opens.
4. **Surfaces and polish.** Help, README, the phone rules, the dark theme, e2e specs, the board's own
   preview drawing its embeds as their pictures. Built:
   - Help has a page of its own (Core ideas → Boards in boards), rows in Shortcuts, a Board tile in the
     Overview's node grid and a section on the Phone page. The README has a paragraph under Board, a
     line under Nodes & extensions and one under Things worth knowing.
   - On a phone the board's name above an embed is a link that opens the board. Open is left out, Change
     stays, and there is nothing to enter.
   - The veil around an entered embed is a theme token, darker in dark.
   - The exporter leaves out any element marked `data-export-skip`. The live board is marked, so a
     board's preview shows its embeds' pictures.
   - Fixed after release: a live embed of a big board drew only its first 80 to 110 shapes. The paced
     mount lost a request to carry on that came while its run was ending, and the embed's camera is
     set in that moment. Embeds also turned their GPU off with `shown` false, which the paced mount
     reads as a hidden board; they use `GpuScene.disabled` now. `scripts/check-server.mjs` embeds a
     server board of 310 shapes and checks every one is drawn.
   - Still open: server boards have no e2e spec. A local board edited through an embed, not open in a
     tab, gets a new preview only once it is opened. Two embeds of the same closed server board open
     two connections. A board's preview drawn in the other theme shows its embeds' pictures in the
     theme they were drawn in.
