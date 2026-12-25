import type { Editor } from '@lifeboard/canvas'
import { ALL_GAMES, GAMES_SOURCE_ID } from '@lifeboard/games'
import { boardIdOf, createNodeShape, getNodeDefinitions, isExtensionEnabled, registerCommand, sourceKey, type NodeDefinition } from '@lifeboard/node-kit'
import { NOTE_NODE_TYPE } from '@lifeboard/note-markdown'
import { RANDOMIZER_TYPE, likedSourceKey, type RandomizerProps } from '@lifeboard/randomizer'
import { RANKING_TYPE, newRanking, randomId, rankings, type RankingProps, type TierStart } from '@lifeboard/ranking-tiers'
import { Gamepad2 } from 'lucide-react'
import { INSERT_GROUP } from './paletteItems'

/**
 * "Add a game picker": a randomizer drawing from every game, a tier list of what you stamped on it, and
 * a note saying how to judge one. Here rather than in the games extension because it is three
 * extensions' cards at once, and none of them may count on another being there.
 */

const TIERS: readonly TierStart[] = [
	{ name: 'Steal from this', weight: 4, color: 'ember', icon: 'zap' },
	{ name: 'Finish it', weight: 3, color: 'teal', icon: 'game' },
	{ name: 'Glad I saw it', weight: 2, color: 'amber', icon: 'star' },
	{ name: 'Not for me', weight: 1, color: 'slate', icon: 'moon' },
]

const NOTE = `# How to judge a game

Play for 20 minutes, then score each from 0 to 3.

- **Look.** Would I screenshot this?
- **Sound.** Would I listen to it outside the game?
- **Idea.** Is there a mechanic I haven't seen before?
- **Pull.** Do I want to keep playing?

A 3 in Look, Sound or Idea goes in **Steal from this**, even if the rest is bad. A 3 in Pull goes in **Finish it**.

Stamp the game on the randomizer, then drag it from the queue into a tier.

| Game | Look | Sound | Idea | Pull | What to steal |
|---|---|---|---|---|---|
|  |  |  |  |  |  |
`

const GAP = 40
const PARTS = ['lifeboard.games', 'lifeboard.randomizer', 'lifeboard.ranking-tiers']

export function addGamePicker(editor: Editor): void {
	const find = (type: string): NodeDefinition<never> | undefined => getNodeDefinitions().find((d) => d.type === type)
	const [randomizer, ranking, note] = [find(RANDOMIZER_TYPE), find(RANKING_TYPE), find(NOTE_NODE_TYPE)]
	if (!randomizer || !ranking || !note) return
	const boardId = boardIdOf(editor)
	const games = sourceKey(GAMES_SOURCE_ID, ALL_GAMES)
	const rankingId = randomId()
	rankings.put(rankingId, {
		...newRanking(rankingId, TIERS, boardId),
		name: 'Games I played',
		source: likedSourceKey(boardId, games),
		// Everything stamped waits to be ranked: a disliked game has a tier of its own.
		stampFilter: { liked: true, unsure: true, disliked: true },
		aspect: '4:3',
	})
	const { x, y } = editor.getViewportPageBounds().center
	const noteWidth = 460
	const width = randomizer.defaultSize.w + ranking.defaultSize.w + noteWidth + GAP * 2
	const top = y - randomizer.defaultSize.h / 2
	const left = x - width / 2
	const at = (from: number, def: NodeDefinition<never>, w: number = def.defaultSize.w) => ({ x: from + w / 2, y: top + def.defaultSize.h / 2 })
	editor.run(() => {
		editor.markHistoryStoppingPoint('add game picker')
		const rankingLeft = left + randomizer.defaultSize.w + GAP
		const noteLeft = rankingLeft + ranking.defaultSize.w + GAP
		const ids = [
			createNodeShape(editor, randomizer, at(left, randomizer), { source: games, aspect: '4:3' } satisfies Partial<RandomizerProps>),
			createNodeShape(editor, ranking, at(rankingLeft, ranking), { rankingId } satisfies Partial<RankingProps>),
			createNodeShape(editor, note, at(noteLeft, note), { md: NOTE, w: noteWidth }),
		]
		editor.updateShape({ id: ids[2]!, type: NOTE_NODE_TYPE, x: noteLeft, y: top } as never)
		editor.select(...ids)
	})
	// Three cards are wider than most screens, and the sidebar covers the first.
	editor.zoomToSelection({ animation: { duration: 320 } })
}

export function registerGamePicker(): void {
	registerCommand({
		id: 'games.addPicker',
		title: 'Add a game picker',
		group: INSERT_GROUP,
		icon: Gamepad2,
		when: (ctx) => ctx.editor !== null && PARTS.every(isExtensionEnabled),
		run: (ctx) => {
			if (ctx.editor) addGamePicker(ctx.editor)
		},
	})
}
