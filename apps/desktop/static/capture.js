// The quick capture box. `lifeboardCapture` comes from src/preload.ts.
const form = document.querySelector('form')
const { text, board } = form.elements
const button = document.querySelector('button')
const alert = document.querySelector('[role="alert"]')
let busy = false

function update() {
	button.disabled = busy || !board.value || !text.value.trim()
	board.disabled = !board.options.length
}

/** Told each time the box opens, and when the boards change while it is open. */
window.lifeboardCapture.onState(({ boards, board: last }) => {
	const chosen = board.value || last
	board.replaceChildren(...boards.map(({ id, name }) => new Option(name, id)))
	if (boards.some(({ id }) => id === chosen)) board.value = chosen
	if (!busy) alert.textContent = boards.length ? '' : 'Open Lifeboard and log in first.'
	update()
	text.focus()
})

text.addEventListener('input', update)
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') window.lifeboardCapture.close()
	// While a word is being composed, Enter belongs to the input method.
	if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.target === text) {
		event.preventDefault()
		if (!button.disabled) form.requestSubmit()
	}
})

form.addEventListener('submit', async (event) => {
	event.preventDefault()
	busy = true
	text.readOnly = true
	alert.textContent = ''
	update()
	const problem = await window.lifeboardCapture.add(board.value, text.value.trim())
	busy = false
	text.readOnly = false
	alert.textContent = problem ?? ''
	if (!problem) {
		text.value = ''
		window.lifeboardCapture.close()
	}
	update()
})
