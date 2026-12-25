/** Keys whose name for a shortcut isn't the end of their code. */
const NAMED: Record<string, string> = {
	Space: 'space',
	Enter: 'enter',
	Tab: 'tab',
	ArrowUp: 'up',
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right',
	Minus: '-',
	Equal: '=',
	Comma: ',',
	Period: '.',
	Slash: '/',
	Semicolon: ';',
	Quote: "'",
	BracketLeft: '[',
	BracketRight: ']',
	Backslash: '\\',
	Backquote: '`',
}

/**
 * The keys pressed, as a shortcut for the whole Mac (`ctrl+alt+n`), or `null` if they can't be one. Read
 * off the key's place rather than its letter, since ⌥N types a dead key and a Russian layout has no N.
 * Without ⌘, ⌃ or ⌥ it would take a key everybody types with.
 */
export function globalShortcut(event: { code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
	const key = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(event.code)?.slice(1).find(Boolean)?.toLowerCase() ?? NAMED[event.code]
	if (!key || !(event.metaKey || event.ctrlKey || event.altKey)) return null
	const modifiers = [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.metaKey && 'cmd']
	return [...modifiers.filter(Boolean), key].join('+')
}
