/**
 * `@lifeboard/journal`: the journal, as an extension with a page of its own (`Extension.pages`). It reaches
 * the host only through node-kit's barrel; the app saves its stores to the vault (`app/journal.ts`).
 */
export { journalExtension } from './extension'
export { defaultSetup } from './model'
export { dailyMonths, dailyPages, dailySetup, dailyWeeks, journalLayouts } from './store'
export { journalErrands, journalQuests } from './quests'
export { journalSheets } from './sheets'
