import { clipboard, Menu, shell, type ContextMenuParams, type MenuItemConstructorOptions, type WebContents } from 'electron'
import { isExternalLink } from './server.ts'

/**
 * The right-click menu a browser would give text, links and pictures, which Electron leaves out. Where the
 * page has a menu of its own (the canvas, a tab), it takes the click and this never hears of it.
 */
export function contextMenuFor(params: ContextMenuParams, contents: WebContents): MenuItemConstructorOptions[] {
	const { editFlags, isEditable, linkURL, mediaType, misspelledWord, dictionarySuggestions, selectionText } = params
	const groups: MenuItemConstructorOptions[][] = []

	if (isEditable && misspelledWord) {
		groups.push([
			...(dictionarySuggestions.length
				? dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) }))
				: [{ label: 'No Guesses Found', enabled: false }]),
			{ label: 'Learn Spelling', click: () => contents.session.addWordToSpellCheckerDictionary(misspelledWord) },
		])
	}
	if (linkURL && isExternalLink(linkURL)) {
		groups.push([
			{ label: 'Open Link', click: () => void shell.openExternal(linkURL) },
			{ label: 'Copy Link', click: () => clipboard.writeText(linkURL) },
		])
	}
	if (mediaType === 'image') {
		groups.push([{ label: 'Copy Image', click: () => contents.copyImageAt(params.x, params.y) }])
	}
	if (selectionText.trim()) {
		groups.push([{ label: 'Look Up', click: () => contents.showDefinitionForSelection() }])
	}
	if (isEditable) {
		groups.push([
			{ role: 'cut', enabled: editFlags.canCut },
			{ role: 'copy', enabled: editFlags.canCopy },
			{ role: 'paste', enabled: editFlags.canPaste },
			{ role: 'pasteAndMatchStyle', enabled: editFlags.canPaste },
			{ role: 'selectAll', enabled: editFlags.canSelectAll },
		])
	} else if (selectionText.trim()) {
		groups.push([{ role: 'copy' }])
	}

	return groups.flatMap((group, index): MenuItemConstructorOptions[] => (index ? [{ type: 'separator' }, ...group] : group))
}

export function addContextMenu(contents: WebContents): void {
	contents.on('context-menu', (_event, params) => {
		const items = contextMenuFor(params, contents)
		if (items.length) Menu.buildFromTemplate(items).popup()
	})
}
