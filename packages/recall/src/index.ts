/**
 * `@lifeboard/recall`: flashcards and quizzes for the skills you practise, called Flashcards in the app. It
 * reaches the host only through node-kit's barrel, and Practice, the Library and the trees through theirs.
 */
import { registerTheory } from '@lifeboard/practice'
import { registerSkillPart } from '@lifeboard/skill-tree'
import { lazy } from 'react'
import { RECALL_EXTENSION_ID } from './extension'
import { SkillCards, TheorySteps } from './SkillSteps'
import { cardsOf } from './store'

const Cards = lazy(() => import('./SessionCards'))

registerTheory({ extension: RECALL_EXTENSION_ID, Steps: TheorySteps, Cards, has: (nodeId) => cardsOf(nodeId).length > 0 })
registerSkillPart({ id: 'recall', extension: RECALL_EXTENSION_ID, order: 20, Component: SkillCards })

export { recallExtension } from './extension'
