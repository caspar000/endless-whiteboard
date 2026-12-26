import { Menu, type MenuItemConstructorOptions } from 'electron'

export interface MenuActions {
	/** Runs one of the page's own commands. */
	command(id: string): void
	chooseServer(): void
	showWindow(): void
	quickCapture(): void
	checkForUpdates(): void
}

/**
 * The menu bar. A key pressed in the window reaches the page first, and the menu only if the page leaves
 * it, so the app's own keymap (Settings → Keymap) wins over every key here.
 */
export function menuTemplate(actions: MenuActions): MenuItemConstructorOptions[] {
	const command = (label: string, id: string, accelerator?: string): MenuItemConstructorOptions => ({
		label,
		...(accelerator ? { accelerator } : {}),
		click: () => actions.command(id),
	})
	return [
		{
			label: 'Lifeboard',
			submenu: [
				{ role: 'about' },
				{ label: 'Check for Updates…', click: actions.checkForUpdates },
				{ type: 'separator' },
				command('Settings…', 'view.settings', 'Cmd+,'),
				{ label: 'Server Address…', click: actions.chooseServer },
				{ type: 'separator' },
				{ role: 'services' },
				{ type: 'separator' },
				{ role: 'hide' },
				{ role: 'hideOthers' },
				{ role: 'unhide' },
				{ type: 'separator' },
				{ role: 'quit' },
			],
		},
		{
			label: 'File',
			submenu: [
				command('New Board', 'board.new', 'Cmd+N'),
				command('New Tab', 'tab.new', 'Cmd+T'),
				{ label: 'Quick Capture…', click: actions.quickCapture },
				{ type: 'separator' },
				command('Close Tab', 'tab.close', 'Cmd+W'),
			],
		},
		{
			label: 'Edit',
			submenu: [
				{ role: 'undo' },
				{ role: 'redo' },
				{ type: 'separator' },
				{ role: 'cut' },
				{ role: 'copy' },
				{ role: 'paste' },
				{ role: 'pasteAndMatchStyle' },
				{ role: 'delete' },
				{ role: 'selectAll' },
				{ type: 'separator' },
				{ label: 'Speech', submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }] },
			],
		},
		{
			label: 'View',
			submenu: [
				command('All Boards', 'view.home'),
				command('Command Palette', 'view.palette', 'Cmd+K'),
				command('Toggle Sidebar', 'view.sidebar', 'Cmd+\\'),
				command('Toggle Agent Panel', 'view.agent', 'Cmd+Shift+A'),
				{ type: 'separator' },
				{ role: 'resetZoom' },
				{ role: 'zoomIn' },
				{ role: 'zoomOut' },
				{ type: 'separator' },
				{ role: 'reload' },
				{ role: 'toggleDevTools' },
				{ role: 'togglefullscreen' },
			],
		},
		{
			label: 'Window',
			role: 'windowMenu',
			submenu: [
				{ role: 'minimize' },
				{ role: 'zoom' },
				{ type: 'separator' },
				command('Next Tab', 'tab.next', 'Ctrl+Tab'),
				command('Previous Tab', 'tab.previous', 'Ctrl+Shift+Tab'),
				{ type: 'separator' },
				{ label: 'Lifeboard', accelerator: 'Cmd+Alt+0', click: actions.showWindow },
				{ role: 'front' },
			],
		},
		{ role: 'help', submenu: [command('Lifeboard Help', 'view.help')] },
	]
}

export function installMenu(actions: MenuActions): void {
	Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(actions)))
}
