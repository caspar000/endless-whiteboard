/**
 * `@lifeboard/library`: what you learn from, as an extension with a page and a window of its own. It
 * reaches the host only through node-kit's barrel, and the trees, syllabi and reader through theirs.
 */
import { registerSkillPart } from '@lifeboard/skill-tree'
import { LIBRARY_EXTENSION_ID } from './extension'
import { SkillSources } from './SkillSources'

registerSkillPart({ id: 'library', extension: LIBRARY_EXTENSION_ID, order: 10, Component: SkillSources })

export { libraryExtension } from './extension'
export { placesOf, sayWhere, type Place } from './places'
export { KIND_ICONS, KIND_NAMES } from './parts'
export { addAddress, addFile, addPaper } from './add'
export { citeLink, linkSkill, linkTo, readLink, type Spot } from './links'
export { openPlace } from './open'
export { SourcePeek } from './SourcePeek'
export { librarySources, sourcesByTitle, type Source } from './store'
