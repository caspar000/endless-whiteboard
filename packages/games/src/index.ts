/**
 * `@lifeboard/games`: every game LaunchBox knows, as something a randomizer can draw from.
 *
 * Reaches the host only through `@lifeboard/node-kit`'s barrel, like every extension, and knows nothing
 * of the randomizer: they meet in the kit's registry.
 */
import { registerItemSource } from '@lifeboard/node-kit'
import { gamesSource } from './source'

registerItemSource(gamesSource)

export { gamesExtension } from './extension'
export { GAMES_SOURCE_ID } from './source'
export { ALL_GAMES } from './filter'
