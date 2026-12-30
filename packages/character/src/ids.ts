import { openWindow, type WindowParams } from '@lifeboard/node-kit'

export const CHARACTER_EXTENSION_ID = 'lifeboard.character'
export const CHARACTER_PAGE_ID = 'character'

export const RESULT_WINDOW = 'lifeboard.character.result'
/** To add a result, or with `result` to correct one. */
export const openResult = (params: WindowParams = {}): void => openWindow(RESULT_WINDOW, params)
