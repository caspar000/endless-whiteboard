/**
 * `@lifeboard/lists`: long lists to choose from, the server's or your own, searched and filtered on a
 * card and offered to every card that takes a source.
 *
 * Reaches the host only through `@lifeboard/node-kit`'s barrel, like every extension package, and no
 * other extension at all: a backlog collects a list, and a randomizer draws from one, through the kit's
 * registry. The server reads `@lifeboard/lists/format` alone.
 */
// Registers `node.list` with tldraw's *type* system (see shape-types.ts). Imported for its side effect
// on the module graph; must stay above the value exports.
import './shape-types'
import { registerItemSource } from '@lifeboard/node-kit'
import { listsSource } from './source'

registerItemSource(listsSource)

export { listsExtension } from './extension'
export { LIST_TYPE, type ListProps } from './props'
/** The vault's lists, which the app saves. */
export { savedLists } from './store'
