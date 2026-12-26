/**
 * `@lifeboard/study-boards`: slides and mind maps, as an extension. It reaches the host only through
 * node-kit's barrel, and the Library and the trees through theirs.
 */
import './shape-types'
import { registerSkillPart } from '@lifeboard/skill-tree'
import { STUDY_BOARDS_EXTENSION_ID } from './extension'
import { SkillBoards } from './SkillBoards'

registerSkillPart({ id: 'study-boards', extension: STUDY_BOARDS_EXTENSION_ID, order: 30, Component: SkillBoards })

export { studyBoardsExtension } from './extension'
